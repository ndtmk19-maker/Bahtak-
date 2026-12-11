// محرك الإتقان: كل النسب محسوبة من نشاط الطالب الفعلي (إجابات، مراجعات بطاقات، شرح، امتحانات)
// وليس من تقديرات الذكاء الاصطناعي. لا بيانات = «لم يُقيَّم بعد» وليس صفراً وهمياً.
import type { Activity, Card, Mistake, StudyStore } from '../types';
import { retrievability } from './srs';
import { normalize } from './retrieval';

export type MasteryLevel = 'mastered' | 'partial' | 'practice' | 'unseen';

export interface ConceptMastery {
  concept: string;
  score: number; // 0..1
  evidence: number; // عدد المشاهدات التي بني عليها الحكم
  level: MasteryLevel;
  lastAt: number;
  avgMs?: number;
}

const HALF_LIFE_DAYS = 14;

export const conceptKey = (c: string) => normalize(c || '').replace(/\s+/g, ' ').trim();

/**
 * تقدير بايزي بسيط: تبدأ كل مفهوم بمسبق محايد (0.5 بوزن 2)، وتضاف المحاولات بأوزان
 * تتناقص مع الزمن (عمر نصفي 14 يوماً). البطاقات تساهم باحتمال تذكرها الحالي من FSRS.
 */
export function conceptMastery(activity: Activity[], cards: Card[], now = Date.now()): ConceptMastery[] {
  const acc = new Map<string, { label: string; w: number; s: number; n: number; last: number; ms: number; msN: number }>();
  const touch = (label: string) => {
    const k = conceptKey(label);
    if (!k) return null;
    if (!acc.has(k)) acc.set(k, { label, w: 2, s: 1, n: 0, last: 0, ms: 0, msN: 0 });
    return acc.get(k)!;
  };
  for (const a of activity) {
    if (a.correct == null || !a.concept) continue;
    const e = touch(a.concept);
    if (!e) continue;
    const age = (now - a.at) / 86_400_000;
    const decay = Math.pow(0.5, age / HALF_LIFE_DAYS);
    const weight = (a.kind === 'exam' ? 1.5 : a.kind === 'teach' ? 1.3 : 1) * decay;
    e.w += weight;
    e.s += weight * a.correct;
    e.n++;
    e.last = Math.max(e.last, a.at);
    if (a.ms) {
      e.ms += a.ms;
      e.msN++;
    }
  }
  for (const c of cards) {
    if (c.state === 'new' || !c.concept) continue;
    const e = touch(c.concept);
    if (!e) continue;
    const r = retrievability(c, now);
    e.w += 0.8;
    e.s += 0.8 * r;
    e.n++;
    e.last = Math.max(e.last, c.lastReview);
  }
  return Array.from(acc.values())
    .map((e) => {
      const score = e.s / e.w;
      const level: MasteryLevel = e.n === 0 ? 'unseen' : score >= 0.8 && e.n >= 3 ? 'mastered' : score >= 0.55 ? 'partial' : 'practice';
      return { concept: e.label, score, evidence: e.n, level, lastAt: e.last, avgMs: e.msN ? e.ms / e.msN : undefined };
    })
    .sort((a, b) => a.score - b.score);
}

export interface Readiness {
  /** null إذا لا توجد بيانات كافية */
  score: number | null;
  coverage: number; // نسبة المفاهيم التي تمت ممارستها من المعروفة
  mastered: number;
  partial: number;
  practice: number;
  unseen: number;
  retention: number | null; // متوسط احتمال تذكر البطاقات المراجعة
  basis: string;
}

export function readiness(store: StudyStore, workspaceIds: string[], now = Date.now()): Readiness {
  const ws = new Set(workspaceIds);
  const act = store.activity.filter((a) => ws.has(a.workspaceId));
  const cards = store.cards.filter((c) => ws.has(c.workspaceId));
  const known = new Set<string>();
  cards.forEach((c) => c.concept && known.add(conceptKey(c.concept)));
  store.quizzes.filter((q) => ws.has(q.workspaceId)).forEach((q) => q.questions.forEach((x) => x.concept && known.add(conceptKey(x.concept))));
  const cm = conceptMastery(act, cards, now);
  cm.forEach((c) => known.add(conceptKey(c.concept)));
  const reviewed = cards.filter((c) => c.state !== 'new');
  const retention = reviewed.length ? reviewed.reduce((s, c) => s + retrievability(c, now), 0) / reviewed.length : null;
  const practiced = cm.filter((c) => c.evidence > 0);
  const coverage = known.size ? practiced.length / known.size : 0;
  const avg = practiced.length ? practiced.reduce((s, c) => s + c.score, 0) / practiced.length : 0;
  const score = practiced.length >= 3 ? Math.round(100 * avg * (0.55 + 0.45 * coverage)) : null;
  return {
    score,
    coverage,
    mastered: cm.filter((c) => c.level === 'mastered').length,
    partial: cm.filter((c) => c.level === 'partial').length,
    practice: cm.filter((c) => c.level === 'practice').length,
    unseen: Math.max(0, known.size - practiced.length),
    retention,
    basis: `${act.filter((a) => a.correct != null).length} إجابة و${reviewed.length} بطاقة مراجعة`,
  };
}

/** أكثر المفاهيم تكراراً في دفتر الأخطاء (غير المحلولة) */
export function frequentMistakes(mistakes: Mistake[], limit = 6) {
  const m = new Map<string, { concept: string; count: number }>();
  mistakes
    .filter((x) => !x.resolved)
    .forEach((x) => {
      const k = conceptKey(x.concept);
      const e = m.get(k) || { concept: x.concept, count: 0 };
      e.count += x.count;
      m.set(k, e);
    });
  return Array.from(m.values()).sort((a, b) => b.count - a.count).slice(0, limit);
}

export const LEVEL_LABEL: Record<MasteryLevel, string> = {
  mastered: 'متقن',
  partial: 'فهم جزئي',
  practice: 'يحتاج تدريباً',
  unseen: 'لم يُقيَّم',
};
