import type { IncomingMessage, ServerResponse } from "node:http";

export const maxDuration = 60;

const ALLOWED_MODEL_RE = /^[a-zA-Z0-9._-]+$/;
const MAX_BODY_BYTES = 22 * 1024 * 1024; // يدعم صور الدروس والتسجيلات الصوتية في فضاء المراجعة

function getServerGeminiKeys(): string[] {
  const rawList = process.env.GEMINI_API_KEYS || "";
  const single = process.env.GEMINI_API_KEY || "";
  const combined = `${rawList}\n${single}`;
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const part of combined.split(/[\s,;]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      keys.push(trimmed);
    }
  }
  return keys;
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, any>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, any>;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error("Payload too large");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function setCorsHeaders(res: ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 200;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: { message: "Method not allowed" } });
    return;
  }

  const keys = getServerGeminiKeys();
  if (keys.length === 0) {
    sendJson(res, 503, {
      error: {
        message: "لم يتم إعداد مفاتيح Gemini على الخادم (GEMINI_API_KEYS).",
      },
    });
    return;
  }

  let body: Record<string, any>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: { message: "Invalid JSON body" } });
    return;
  }

  const model = typeof body.model === "string" ? body.model.trim() : "gemini-2.5-flash";
  if (!ALLOWED_MODEL_RE.test(model)) {
    sendJson(res, 400, { error: { message: "Invalid model name" } });
    return;
  }

  const stream = Boolean(body.stream);
  const contents = body.contents;
  if (!Array.isArray(contents) || contents.length === 0) {
    sendJson(res, 400, { error: { message: "Missing contents array" } });
    return;
  }

  const upstreamPayload: Record<string, unknown> = { contents };
  if (body.generationConfig && typeof body.generationConfig === "object") {
    upstreamPayload.generationConfig = body.generationConfig;
  }

  const startOffset =
    typeof body.keyOffset === "number" && Number.isFinite(body.keyOffset)
      ? Math.abs(Math.floor(body.keyOffset)) % keys.length
      : Math.floor(Math.random() * keys.length);

  const endpointAction = stream ? "streamGenerateContent?alt=sse&" : "generateContent?";
  let lastStatus = 502;
  let lastErrorPayload: unknown = { error: { message: "تعذر الاتصال بخدمة Gemini." } };

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const key = keys[(startOffset + attempt) % keys.length];
    const upstreamUrl =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${endpointAction}` +
      `key=${encodeURIComponent(key)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), stream ? 10000 : 20000);

    try {
      const upstream = await fetch(upstreamUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(upstreamPayload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!upstream.ok) {
        lastStatus = upstream.status;
        const errText = await upstream.text().catch(() => "");
        try {
          lastErrorPayload = JSON.parse(errText);
        } catch {
          lastErrorPayload = { error: { message: errText || upstream.statusText } };
        }

        // Rotate on key-specific errors (429/403/401/invalid-key 400) or 500/502/504,
        // but fail fast on 503 (model-wide overload) so client switches to next model immediately.
        const isKeyError400 =
          upstream.status === 400 && /api[_\s-]?key|API_KEY_INVALID/i.test(errText);
        if (
          upstream.status === 429 ||
          upstream.status === 403 ||
          upstream.status === 401 ||
          isKeyError400 ||
          (upstream.status >= 500 && upstream.status !== 503)
        ) {
          continue;
        }
        sendJson(res, upstream.status, lastErrorPayload);
        return;
      }

      if (stream) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");

        if (!upstream.body) {
          const text = await upstream.text();
          res.end(text);
          return;
        }

        const reader = upstream.body.getReader();
        const STREAM_IDLE_MS = 4000;
        try {
          while (true) {
            let idleTimer: ReturnType<typeof setTimeout> | null = null;
            let chunkRes: ReadableStreamReadResult<Uint8Array>;
            try {
              chunkRes = await Promise.race([
                reader.read(),
                new Promise<never>((_, reject) => {
                  idleTimer = setTimeout(() => reject(new Error("STREAM_IDLE_TIMEOUT")), STREAM_IDLE_MS);
                }),
              ]);
            } catch (idleErr: any) {
              if (idleErr?.message === "STREAM_IDLE_TIMEOUT") {
                reader.cancel().catch(() => {});
                controller.abort();
                break;
              }
              throw idleErr;
            } finally {
              if (idleTimer) clearTimeout(idleTimer);
            }
            const { done, value } = chunkRes;
            if (done) break;
            if (value) {
              res.write(Buffer.from(value));
            }
          }
        } finally {
          reader.releaseLock();
          res.end();
        }
        return;
      }

      const dataText = await upstream.text();
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(dataText);
      return;
    } catch (err: any) {
      clearTimeout(timeoutId);
      lastStatus = 504;
      lastErrorPayload = {
        error: { message: err?.name === "AbortError" ? "انتهت مهلة الاتصال بـ Gemini." : err?.message || "Network error" },
      };
    }
  }

  sendJson(res, lastStatus, lastErrorPayload);
}
