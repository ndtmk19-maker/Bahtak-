// جدولة التكرار المتباعد وفق خوارزمية FSRS-4.5 (Free Spaced Repetition Scheduler)
// المعاملات الافتراضية المنشورة المدرّبة على ملايين المراجعات. الهدف: احتفاظ مطلوب 90%.
import type { Card, Rating } from '../types';

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const DESIRED_RETENTION = 0.9;
const DAY = 86_400_000;
const MIN = 60_000;

const clampD = (d: number) => Math.min(10, Math.max(1, d));
const initD = (g: Rating) => clampD(W[4] - (g - 3) * W[5]);
const initS = (g: Rating) => Math.max(0.1, W[g - 1]);

/** احتمال التذكر الآن (Retrievability) بعد t يوم منذ آخر مراجعة */
export function retrievability(card: Pick<Card, 'stability' | 'lastReview' | 'state'>, now = Date.now()): number {
  if (card.state === 'new' || !card.lastReview) return 0;
  const t = Math.max(0, (now - card.lastReview) / DAY);
  return Math.pow(1 + (FACTOR * t) / card.stability, DECAY);
}

function intervalDays(stability: number) {
  const i = (stability / FACTOR) * (Math.pow(DESIRED_RETENTION, 1 / DECAY) - 1);
  return Math.min(365, Math.max(1, Math.round(i)));
}

function nextRecallS(d: number, s: number, r: number, g: Rating) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}
function nextForgetS(d: number, s: number, r: number) {
  return W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
}
function nextD(d: number, g: Rating) {
  const d1 = d - W[6] * (g - 3);
  return clampD(W[7] * initD(3) + (1 - W[7]) * d1); // ارتداد نحو المتوسط
}

/** تطبيق تقييم الطالب وإرجاع البطاقة بجدولتها الجديدة */
export function review(card: Card, g: Rating, now = Date.now()): Card {
  const next = { ...card, reps: card.reps + 1, lastReview: now };
  if (card.state === 'new') {
    next.difficulty = initD(g);
    next.stability = initS(g);
    if (g === 1) {
      next.state = 'learning';
      next.due = now + 1 * MIN;
    } else if (g === 2) {
      next.state = 'learning';
      next.due = now + 6 * MIN;
    } else if (g === 3) {
      next.state = 'learning';
      next.due = now + 10 * MIN;
    } else {
      next.state = 'review';
      next.due = now + intervalDays(next.stability) * DAY;
    }
    return next;
  }
  const r = retrievability(card, now) || 1;
  if (card.state === 'learning' || card.state === 'relearning') {
    // خطوات التعلم قصيرة المدى: لا نغير الاستقرار طويل المدى كثيراً داخل الجلسة
    next.difficulty = nextD(card.difficulty, g);
    if (g === 1) {
      next.due = now + 5 * MIN;
    } else if (g === 2) {
      next.due = now + 10 * MIN;
    } else {
      next.state = 'review';
      next.stability = g === 4 ? card.stability * 1.6 + 1 : Math.max(card.stability, initS(3));
      next.due = now + intervalDays(next.stability) * DAY;
    }
    return next;
  }
  next.difficulty = nextD(card.difficulty, g);
  if (g === 1) {
    next.lapses = card.lapses + 1;
    next.state = 'relearning';
    next.stability = Math.max(0.1, nextForgetS(card.difficulty, card.stability, r));
    next.due = now + 10 * MIN;
  } else {
    next.stability = nextRecallS(card.difficulty, card.stability, r, g);
    next.due = now + intervalDays(next.stability) * DAY;
  }
  return next;
}

/** معاينة الفاصل الزمني لكل زر قبل الضغط عليه */
export function previewIntervals(card: Card, now = Date.now()): Record<Rating, string> {
  const fmt = (ms: number) => {
    const m = Math.round(ms / MIN);
    if (m < 60) return `${m} د`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} سا`;
    const d = Math.round(h / 24);
    return d < 30 ? `${d} ي` : `${Math.round(d / 30)} شهر`;
  };
  return ([1, 2, 3, 4] as Rating[]).reduce(
    (acc, g) => ({ ...acc, [g]: fmt(review(card, g, now).due - now) }),
    {} as Record<Rating, string>,
  );
}

export function newCardState(): Pick<Card, 'state' | 'stability' | 'difficulty' | 'due' | 'lastReview' | 'reps' | 'lapses'> {
  return { state: 'new', stability: 0, difficulty: 5, due: Date.now(), lastReview: 0, reps: 0, lapses: 0 };
}

/** ترتيب البطاقات المستحقة: الأقل احتمالاً للتذكر أولاً، ثم الجديدة */
export function dueQueue(cards: Card[], now = Date.now(), newLimit = 20): Card[] {
  const due = cards.filter((c) => c.state !== 'new' && c.due <= now).sort((a, b) => retrievability(a, now) - retrievability(b, now));
  const fresh = cards.filter((c) => c.state === 'new').slice(0, newLimit);
  return [...due, ...fresh];
}
