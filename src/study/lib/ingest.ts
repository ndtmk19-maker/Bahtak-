// استيراد المصادر متعددة الوسائط: كل مُحلل يُحمَّل عند الحاجة فقط (Lazy) للحفاظ على خفة التطبيق
import type { Lang, Source, SourceKind, SourcePage } from '../types';
import { hashOf, uid } from './db';
import { aiMultimodal, aiText, canUseMultimodal, fileToBase64, groundingRules, LANG_NAME, type AiConfig } from './ai';

export type Progress = (label: string, pct?: number) => void;

export const UNCERTAIN_RE = /⟦؟([^⟧]*?)؟⟧/g;
export const countUncertain = (pages: SourcePage[]) => pages.reduce((n, p) => n + (p.text.match(UNCERTAIN_RE)?.length || 0), 0);

const MAX_FILE_MB = 40;
const MAX_AUDIO_MB = 18; // حد البيانات المضمنة في طلب Gemini الواحد
const MAX_OCR_PAGES = 40; // حماية من الاستهلاك المفرط في ملفات PDF الممسوحة الطويلة

export const ACCEPT =
  '.pdf,.docx,.pptx,.txt,.md,.markdown,.srt,.vtt,.csv,image/*,audio/*,.m4a,.mp3,.wav,.ogg,.webm';

export function detectKind(file: File): SourceKind | null {
  const n = file.name.toLowerCase();
  if (n.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (n.endsWith('.docx')) return 'docx';
  if (n.endsWith('.pptx')) return 'pptx';
  if (n.endsWith('.srt') || n.endsWith('.vtt')) return 'transcript';
  if (/\.(txt|md|markdown|csv)$/.test(n) || file.type.startsWith('text/')) return 'text';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|heic|gif|bmp)$/.test(n)) return 'image';
  if (file.type.startsWith('audio/') || /\.(m4a|mp3|wav|ogg|webm|aac)$/.test(n)) return 'audio';
  return null;
}

function splitPages(text: string, size = 3500): SourcePage[] {
  const out: SourcePage[] = [];
  let buf = '';
  for (const para of text.split(/\n{2,}/)) {
    if (buf.length + para.length > size && buf) {
      out.push({ n: out.length + 1, text: buf.trim() });
      buf = '';
    }
    buf += `${para}\n\n`;
  }
  if (buf.trim()) out.push({ n: out.length + 1, text: buf.trim() });
  return out.length ? out : [{ n: 1, text: text.trim() }];
}

const OCR_PROMPT = (lang: Lang) =>
  [
    'انسخ كل النص الظاهر في هذه الصورة (درس مطبوع، مخطوط بخط اليد، أو لقطة شاشة) بأمانة تامة وبلغته الأصلية (عربية/فرنسية/إنجليزية).',
    '- حافظ على العناوين بصيغة Markdown (#، ##)، والقوائم بشرطة، والجداول بصيغة جدول Markdown.',
    '- اكتب الصيغ الرياضية بنص واضح (مثال: f(x) = 3x² − 2، ∑، √، Δ).',
    '- صف المخططات والأشكال باختصار بين قوسين مربعين: [مخطط: ...].',
    '- أي كلمة أو مقطع غير واضح أو تخمّنه ضعه بين ⟦؟ و ؟⟧ هكذا: ⟦؟الكلمة المحتملة؟⟧.',
    '- لا تضف أي شرح أو تعليق أو معلومات من عندك. لا تترجم. النص فقط.',
    `- لغة الواجهة المفضلة للطالب: ${LANG_NAME[lang]}.`,
  ].join('\n');

async function ocrImage(blob: Blob, cfg: AiConfig, lang: Lang, onProgress: Progress): Promise<{ text: string; method: string }> {
  if (canUseMultimodal(cfg)) {
    try {
      onProgress('قراءة الصورة بالذكاء الاصطناعي (OCR)…');
      const mime = blob.type && blob.type !== 'image/heic' ? blob.type : 'image/jpeg';
      const text = await aiMultimodal(cfg, OCR_PROMPT(lang), { mime, base64: await fileToBase64(blob) });
      return { text: text.trim(), method: 'ocr-ai' };
    } catch (e) {
      onProgress(`تعذر OCR السحابي (${e instanceof Error ? e.message.slice(0, 60) : ''})، التحويل إلى القارئ المحلي…`);
    }
  }
  return { text: await ocrLocal(blob, onProgress), method: 'ocr-local' };
}

/** OCR محلي داخل المتصفح (Tesseract) — يعمل دون مفتاح، ويعلّم الكلمات منخفضة الثقة */
async function ocrLocal(blob: Blob, onProgress: Progress): Promise<string> {
  onProgress('تحميل القارئ المحلي (Tesseract) — المرة الأولى فقط…', 5);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['ara', 'fra', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress('التعرف المحلي على النص…', Math.round(m.progress * 100));
    },
  });
  try {
    const { data } = await worker.recognize(blob, {}, { text: true, blocks: true });
    type W = { text: string; confidence: number };
    type L = { words?: W[] };
    type P = { lines?: L[] };
    type B = { paragraphs?: P[] };
    const blocks = (data as unknown as { blocks?: B[] }).blocks;
    if (!blocks?.length) return data.text || '';
    return blocks
      .map((b) =>
        (b.paragraphs || [])
          .map((p) =>
            (p.lines || [])
              .map((l) => (l.words || []).map((w) => (w.confidence < 60 ? `⟦؟${w.text}؟⟧` : w.text)).join(' '))
              .join('\n'),
          )
          .join('\n\n'),
      )
      .join('\n\n')
      .replace(/؟⟧ ⟦؟/g, ' ');
  } finally {
    await worker.terminate();
  }
}

async function parsePdf(file: File, cfg: AiConfig, lang: Lang, onProgress: Progress): Promise<{ pages: SourcePage[]; method: string }> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: SourcePage[] = [];
  let ocrUsed = 0;
  let methods = new Set<string>(['pdf-text']);
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress(`استخراج الصفحة ${i} من ${doc.numPages}`, Math.round((i / doc.numPages) * 100));
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let text = '';
    for (const item of content.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof item.str !== 'string') continue;
      text += item.str + (item.hasEOL ? '\n' : ' ');
    }
    text = text.replace(/[ \t]+/g, ' ').replace(/\n /g, '\n').trim();
    // صفحة ممسوحة ضوئياً (صورة بلا طبقة نص): نمررها إلى OCR
    if (text.replace(/\s/g, '').length < 25 && ocrUsed < MAX_OCR_PAGES) {
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.85));
      const res = await ocrImage(blob, cfg, lang, (l, p) => onProgress(`ص ${i}: ${l}`, p));
      text = res.text;
      methods.add(res.method);
      ocrUsed++;
    }
    if (text) pages.push({ n: i, text });
  }
  if (doc.numPages > 0 && ocrUsed >= MAX_OCR_PAGES) methods.add(`ocr-limit-${MAX_OCR_PAGES}`);
  return { pages, method: Array.from(methods).join('+') };
}

function htmlToText(html: string): string {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];
  dom.body.childNodes.forEach(function walk(node) {
    if (!(node instanceof HTMLElement)) {
      const t = node.textContent?.trim();
      if (t) out.push(t);
      return;
    }
    const tag = node.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) out.push(`${'#'.repeat(Number(tag[1]))} ${node.textContent?.trim()}`);
    else if (tag === 'li') out.push(`- ${node.textContent?.trim()}`);
    else if (tag === 'table') {
      node.querySelectorAll('tr').forEach((tr) => out.push(`| ${Array.from(tr.children).map((c) => c.textContent?.trim()).join(' | ')} |`));
    } else if (tag === 'ul' || tag === 'ol') node.childNodes.forEach(walk);
    else if (tag === 'p') {
      const t = node.textContent?.trim();
      if (t) out.push(t);
    } else node.childNodes.forEach(walk);
  });
  return out.join('\n\n');
}

async function parseDocx(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const res = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  return htmlToText(res.value);
}

async function parsePptx(file: File): Promise<SourcePage[]> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const num = (p: string) => Number(p.match(/(\d+)\.xml$/)?.[1] || 0);
  const slides = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => num(a) - num(b));
  const readParas = (xml: string) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return Array.from(doc.getElementsByTagName('a:p'))
      .map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '').join(''))
      .map((t) => t.trim())
      .filter(Boolean);
  };
  const pages: SourcePage[] = [];
  for (const path of slides) {
    const n = num(path);
    const paras = readParas(await zip.file(path)!.async('string'));
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${n}.xml`);
    const notes = notesFile ? readParas(await notesFile.async('string')).filter((t) => !/^\d+$/.test(t)) : [];
    const [title, ...rest] = paras;
    const text = [title ? `## ${title}` : '', ...rest.map((t) => `- ${t}`), notes.length ? `\nملاحظات المحاضر: ${notes.join(' ')}` : ''].filter(Boolean).join('\n');
    if (text.trim()) pages.push({ n, text });
  }
  return pages;
}

function parseTranscript(raw: string): string {
  return raw
    .replace(/^WEBVTT.*$/m, '')
    .split(/\r?\n/)
    .filter((l) => !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^NOTE\b/.test(l))
    .join(' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/([.!?؟])\s/g, '$1\n\n');
}

async function transcribeAudio(file: File, cfg: AiConfig, lang: Lang, onProgress: Progress): Promise<string> {
  if (file.size > MAX_AUDIO_MB * 1024 * 1024)
    throw new Error(`التسجيل أكبر من ${MAX_AUDIO_MB} ميغابايت. قسّمه إلى أجزاء أقصر (حوالي 15–20 دقيقة لكل جزء) ثم ارفعها معاً.`);
  onProgress('تفريغ تسجيل المحاضرة إلى نص…');
  return aiMultimodal(
    cfg,
    [
      'فرّغ تسجيل هذه المحاضرة الجامعية إلى نص مكتوب بلغتها الأصلية (قد تمزج العربية والدارجة والفرنسية).',
      '- احذف التكرار والتلعثم وأصوات القاعة، وحافظ على كل المعلومات العلمية والأمثلة والتعاريف.',
      '- قسّم النص بعناوين Markdown (##) كلما انتقل الأستاذ إلى نقطة جديدة.',
      '- أي مقطع غير مسموع بوضوح ضعه بين ⟦؟ و ؟⟧.',
      '- لا تضف أي معلومة لم تُقل في التسجيل.',
      `- لغة الطالب المفضلة: ${LANG_NAME[lang]}.`,
    ].join('\n'),
    { mime: file.type || 'audio/mpeg', base64: await fileToBase64(file) },
    16000,
  );
}

export interface IngestResult {
  source: Source;
  duplicateOf?: string;
}

export async function ingestFile(
  file: File,
  ctx: { workspaceId: string; cfg: AiConfig; lang: Lang; existing: Source[]; asPastExam?: boolean },
  onProgress: Progress,
): Promise<IngestResult> {
  const kind = detectKind(file);
  if (!kind) throw new Error(`صيغة غير مدعومة: ${file.name}. الصيغ المدعومة: PDF، Word، PowerPoint، نص، صور، تسجيلات صوتية.`);
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`الملف ${file.name} أكبر من ${MAX_FILE_MB} ميغابايت.`);
  const buf = await file.arrayBuffer();
  const hash = await hashOf(buf);
  const dup = ctx.existing.find((s) => s.hash === hash && s.workspaceId === ctx.workspaceId);
  if (dup) return { source: dup, duplicateOf: dup.id };

  let pages: SourcePage[] = [];
  let method: string = kind;
  if (kind === 'pdf') ({ pages, method } = await parsePdf(file, ctx.cfg, ctx.lang, onProgress));
  else if (kind === 'docx') {
    onProgress('قراءة ملف Word…');
    pages = splitPages(await parseDocx(file));
  } else if (kind === 'pptx') {
    onProgress('قراءة الشرائح وملاحظات المحاضر…');
    pages = await parsePptx(file);
    method = 'pptx-xml';
  } else if (kind === 'text') pages = splitPages(await file.text());
  else if (kind === 'transcript') pages = splitPages(parseTranscript(await file.text()));
  else if (kind === 'image') {
    const r = await ocrImage(file, ctx.cfg, ctx.lang, onProgress);
    pages = [{ n: 1, text: r.text }];
    method = r.method;
  } else if (kind === 'audio') {
    pages = splitPages(await transcribeAudio(file, ctx.cfg, ctx.lang, onProgress));
    method = 'transcribe-ai';
  }
  pages = pages.filter((p) => p.text.trim());
  if (!pages.length) throw new Error(`لم يُعثر على نص قابل للقراءة في ${file.name}.`);
  return {
    source: {
      id: uid('src'),
      workspaceId: ctx.workspaceId,
      kind: ctx.asPastExam ? 'past-exam' : kind,
      name: file.name,
      origin: 'source',
      pages,
      hash,
      uncertain: countUncertain(pages),
      sizeBytes: file.size,
      method,
      createdAt: Date.now(),
    },
  };
}

export async function ingestText(text: string, name: string, workspaceId: string, asPastExam = false): Promise<Source> {
  const pages = splitPages(text);
  return {
    id: uid('src'),
    workspaceId,
    kind: asPastExam ? 'past-exam' : 'text',
    name: name || 'نص ملصق',
    origin: 'source',
    pages,
    hash: await hashOf(text),
    uncertain: countUncertain(pages),
    sizeBytes: text.length,
    method: 'paste',
    createdAt: Date.now(),
  };
}

/** استيراد صفحة ويب تعليمية عبر قارئ Jina العام (يحوّل الصفحة إلى Markdown ويتجاوز قيود CORS) */
export async function ingestUrl(url: string, workspaceId: string, onProgress: Progress): Promise<Source> {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error('الرابط غير صالح.');
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('يُقبل فقط رابط http أو https.');
  onProgress('جلب محتوى الصفحة…');
  const res = await fetch(`https://r.jina.ai/${parsed.href}`, { headers: { Accept: 'text/plain' } });
  if (!res.ok) throw new Error(`تعذر جلب الصفحة (${res.status}). بعض المواقع تمنع القراءة الآلية؛ انسخ النص والصقه بدلاً من ذلك.`);
  const raw = (await res.text()).replace(/^Title:.*\n|^URL Source:.*\n|^Markdown Content:\n/gm, '').trim();
  if (raw.length < 80) throw new Error('الصفحة لا تحتوي نصاً كافياً.');
  const pages = splitPages(raw.slice(0, 200_000));
  return {
    id: uid('src'),
    workspaceId,
    kind: 'url',
    name: parsed.hostname + parsed.pathname.slice(0, 40),
    origin: 'source',
    pages,
    hash: await hashOf(raw),
    uncertain: 0,
    sizeBytes: raw.length,
    method: 'web-reader',
    createdAt: Date.now(),
  };
}

/** درس من العنوان فقط: محتوى مولّد بالكامل ومعلّم بوضوح كأصل «ذكاء اصطناعي» */
export async function ingestTopic(topic: string, ctx: { workspaceId: string; cfg: AiConfig; lang: Lang; level: string }, onChunk?: (t: string) => void): Promise<Source> {
  const prompt = [
    `أنت أستاذ جامعي جزائري. اكتب مادة درس جامعي منظمة ودقيقة حول: «${topic}» لمستوى ${ctx.level || 'ليسانس'}.`,
    `اللغة: ${LANG_NAME[ctx.lang]}.`,
    groundingRules(false),
    'البنية المطلوبة بصيغة Markdown:',
    '# العنوان، ثم ## مقدمة قصيرة، ## المفاهيم والتعاريف الأساسية (تعريف واضح لكل مصطلح)، ## الشرح المفصل بعناوين فرعية،',
    '## أمثلة تطبيقية (ومثال محلول إن كانت المادة حسابية)، ## مقارنات أو جداول عند الحاجة، ## الأخطاء الشائعة، ## خلاصة.',
    'التزم بالمعارف المستقرة المتفق عليها أكاديمياً. إن كان جانب من الموضوع خلافياً أو يختلف حسب التشريع الجزائري أو المقرر، نبّه إلى ذلك صراحة.',
    'لا تذكر أسماء كتب أو مؤلفين أو أرقام صفحات.',
  ].join('\n');
  const text = await aiText(ctx.cfg, prompt, { onChunk, maxTokens: 7000, temperature: 0.3 });
  const pages = splitPages(text);
  return {
    id: uid('src'),
    workspaceId: ctx.workspaceId,
    kind: 'topic',
    name: `درس مولّد: ${topic}`,
    origin: 'ai',
    pages,
    hash: await hashOf(text),
    uncertain: 0,
    sizeBytes: text.length,
    method: 'ai-generated',
    createdAt: Date.now(),
  };
}
