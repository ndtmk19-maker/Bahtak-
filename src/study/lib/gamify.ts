// التحفيز: كل النقاط والسلاسل محسوبة من النشاط الحقيقي فقط، بلا ترتيب تنافسي ولا إشعارات ملحة
import type { Activity, StudyStore } from '../types';
import { todayISO } from './db';

const XP: Record<Activity['kind'], number> = { answer: 4, review: 2, teach: 15, exam: 40, study: 1, summary: 5, import: 5 };

export function xpOf(activity: Activity[]) {
  return activity.reduce((s, a) => s + XP[a.kind] + (a.correct === 1 && a.kind === 'answer' ? 2 : 0), 0);
}

export function levelOf(xp: number) {
  // مستويات تتطلب جهداً متزايداً تدريجياً
  let lvl = 1;
  let need = 120;
  let rest = xp;
  while (rest >= need) {
    rest -= need;
    lvl++;
    need = Math.round(need * 1.25);
  }
  return { level: lvl, into: rest, need };
}

export function activeDays(activity: Activity[]): Set<string> {
  return new Set(activity.filter((a) => a.kind !== 'import').map((a) => todayISO(new Date(a.at))));
}

export function streak(activity: Activity[]) {
  const days = activeDays(activity);
  let n = 0;
  const d = new Date();
  if (!days.has(todayISO(d))) d.setDate(d.getDate() - 1); // السلسلة لا تنكسر قبل نهاية اليوم
  while (days.has(todayISO(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  let best = 0;
  let run = 0;
  const sorted = Array.from(days).sort();
  sorted.forEach((iso, i) => {
    const prev = sorted[i - 1];
    run = prev && (new Date(`${iso}T12:00:00`).getTime() - new Date(`${prev}T12:00:00`).getTime()) / 86_400_000 === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return { current: n, best };
}

/** دقائق الدراسة المقدرة ليوم معين: مجموع أزمنة الإجابات والمراجعات + جلسات الدراسة المسجلة */
export function minutesOn(activity: Activity[], iso: string) {
  const ms = activity.filter((a) => todayISO(new Date(a.at)) === iso).reduce((s, a) => s + Math.min(a.ms || 0, 10 * 60_000), 0);
  return Math.round(ms / 60_000);
}

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  done: boolean;
  progress: number; // 0..1
}

export function achievements(store: StudyStore): Achievement[] {
  const a = store.activity;
  const answers = a.filter((x) => x.kind === 'answer');
  const correct = answers.filter((x) => x.correct === 1).length;
  const reviews = a.filter((x) => x.kind === 'review').length;
  const teach = a.filter((x) => x.kind === 'teach').length;
  const exams = store.examAttempts.length;
  const best20 = store.examAttempts.reduce((m, e) => Math.max(m, (e.score / e.total) * 20), 0);
  const s = streak(a);
  const resolved = store.mistakes.filter((m) => m.resolved).length;
  const mk = (id: string, title: string, desc: string, value: number, goal: number): Achievement => ({
    id,
    title,
    desc,
    done: value >= goal,
    progress: Math.min(1, value / goal),
  });
  return [
    mk('first-source', 'أول درس', 'استورد أول مصدر دراسي', store.sources.length, 1),
    mk('answers-50', '50 إجابة صحيحة', 'أجب بشكل صحيح على 50 سؤالاً', correct, 50),
    mk('answers-300', 'متمرّس', 'أجب بشكل صحيح على 300 سؤال', correct, 300),
    mk('reviews-100', 'ذاكرة طويلة', 'راجع 100 بطاقة', reviews, 100),
    mk('teach-5', 'المعلّم الصغير', 'اشرح 5 مفاهيم بأسلوب فاينمان', teach, 5),
    mk('exam-1', 'قاعة الامتحان', 'أكمل امتحاناً تجريبياً كاملاً', exams, 1),
    mk('exam-14', 'فوق 14 من 20', 'احصل على 14/20 أو أكثر في امتحان تجريبي', best20, 14),
    mk('streak-7', 'أسبوع منتظم', 'ادرس 7 أيام متتالية', s.best, 7),
    mk('mistakes-10', 'تحويل الأخطاء', 'عالج 10 أخطاء من دفتر الأخطاء', resolved, 10),
  ];
}
