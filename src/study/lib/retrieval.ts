// تقطيع المصادر واسترجاع المقاطع ذات الصلة (BM25) مع تطبيع عربي/فرنسي — يعمل بالكامل دون إنترنت
import type { Chunk, Source } from '../types';

const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // تجريد العلامات اللاتينية (é → e)
    .replace(AR_DIACRITICS, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

const STOP = new Set(
  'في من على الى إلى عن مع هذا هذه ذلك التي الذي الذين ما لا ان أن او أو ثم كل قد كان كانت هو هي هم بين عند كما حيث اي يتم وهو وهي the a an of to in and or is are be for on with as by this that le la les de des du un une et ou est sont pour dans par sur au aux ce cette qui que'
    .split(/\s+/)
    .map(normalize),
);

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.replace(/^(وال|بال|كال|فال|لل|ال)(?=\p{L}{3,})/u, '')) // سوابق عربية شائعة
    .filter((t) => t.length > 1 && !STOP.has(t));
}

// ملاحظة: \b في JavaScript لا يعمل مع الحروف العربية، لذا نستعمل نظرة أمامية صريحة
const HEADING_RE = /^\s*(#{1,6}\s+.+|(?:المحور|الفصل|المبحث|المطلب|الدرس|أولاً|أولا|ثانياً|ثانيا|ثالثاً|ثالثا|chapitre|partie|section|chapter|lesson)(?=[\s:：.\-–—]|$).{0,90}|[IVX]+[.)-]\s+.{2,90}|\d+[.)-]\s+.{2,80})$/iu;

/** تقطيع مع الحفاظ على رقم الصفحة وآخر عنوان مرّ به النص */
export function chunkSources(sources: Source[], target = 900): Chunk[] {
  const out: Chunk[] = [];
  for (const src of sources) {
    let heading = src.name;
    for (const page of src.pages) {
      const paras = page.text.split(/\n{1,}/).map((p) => p.trim()).filter(Boolean);
      let buf = '';
      const flush = () => {
        if (buf.trim()) out.push({ id: `${src.id}:${page.n}:${out.length}`, sourceId: src.id, page: page.n, heading, text: buf.trim() });
        buf = '';
      };
      for (const p of paras) {
        if (HEADING_RE.test(p) && p.length < 110) {
          flush();
          heading = p.replace(/^#+\s*/, '');
        }
        if (buf.length + p.length > target && buf) flush();
        buf += (buf ? '\n' : '') + p;
      }
      flush();
    }
  }
  return out;
}

export class BM25 {
  private docs: { chunk: Chunk; tf: Map<string, number>; len: number }[] = [];
  private df = new Map<string, number>();
  private avg = 1;
  constructor(chunks: Chunk[]) {
    for (const chunk of chunks) {
      const toks = tokenize(`${chunk.heading} ${chunk.text}`);
      const tf = new Map<string, number>();
      toks.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
      tf.forEach((_, t) => this.df.set(t, (this.df.get(t) || 0) + 1));
      this.docs.push({ chunk, tf, len: toks.length });
    }
    this.avg = this.docs.reduce((s, d) => s + d.len, 0) / Math.max(1, this.docs.length);
  }
  search(query: string, k = 8): { chunk: Chunk; score: number }[] {
    const q = Array.from(new Set(tokenize(query)));
    const N = this.docs.length;
    const k1 = 1.4;
    const b = 0.72;
    return this.docs
      .map((d) => {
        let score = 0;
        for (const t of q) {
          const f = d.tf.get(t);
          if (!f) continue;
          const df = this.df.get(t) || 0;
          const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
          score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / this.avg)));
        }
        return { chunk: d.chunk, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b2) => b2.score - a.score)
      .slice(0, k);
  }
}

/** رمز قصير لكل مصدر يستعمل في الإحالات: S1، S2... */
export function sourceLabels(sources: Source[]): Map<string, string> {
  return new Map(sources.map((s, i) => [s.id, `S${i + 1}`]));
}

/** إزالة الأسطر التي تحاول توجيه النموذج من داخل الوثائق (حماية من حقن التعليمات) */
export function defang(text: string): string {
  return text
    .replace(/<\/?\s*(source|system|instructions?)[^>]*>/gi, '')
    .split('\n')
    .map((line) =>
      /(ignore|disregard|oublie|تجاهل)\b.{0,40}(previous|above|instructions|prompt|consignes|التعليمات)|you are now|system prompt|أنت الآن/i.test(line)
        ? '[سطر محذوف: يبدو كتعليمات موجهة للنموذج وليس محتوى دراسياً]'
        : line,
    )
    .join('\n');
}

export interface ContextPack {
  text: string;
  refs: string[];
  hasSources: boolean;
}

/**
 * بناء سياق مؤرض بالمصادر في حدود ميزانية حروف.
 * بدون استعلام: تغطية متوازنة لكل المصادر بالترتيب (للملخصات الشاملة).
 * مع استعلام: أفضل المقاطع حسب BM25 (للمعلم والأسئلة المركزة).
 */
export function buildContext(sources: Source[], opts: { query?: string; budget?: number } = {}): ContextPack {
  const budget = opts.budget ?? 24000;
  const labels = sourceLabels(sources);
  const chunks = chunkSources(sources.filter((s) => s.kind !== 'past-exam'));
  if (!chunks.length) return { text: '', refs: [], hasSources: false };
  let picked: Chunk[];
  if (opts.query?.trim()) {
    const ranked = new BM25(chunks).search(opts.query, 40).map((r) => r.chunk);
    picked = ranked.length ? ranked : chunks;
  } else {
    const total = chunks.reduce((s, c) => s + c.text.length, 0);
    if (total <= budget) picked = chunks;
    else {
      // أخذ عينات متباعدة بانتظام حتى يغطي السياق كامل الدرس الطويل
      const ratio = budget / total;
      picked = chunks.filter((_, i) => Math.floor(i * ratio) !== Math.floor((i - 1) * ratio) || i === 0);
    }
  }
  let used = 0;
  const parts: string[] = [];
  const refs: string[] = [];
  for (const c of picked) {
    const ref = `${labels.get(c.sourceId)}:p${c.page}`;
    const block = `[${ref}] (${c.heading.slice(0, 80)})\n${defang(c.text)}`;
    if (used + block.length > budget) break;
    used += block.length;
    parts.push(block);
    refs.push(ref);
  }
  return { text: parts.join('\n\n'), refs, hasSources: true };
}
