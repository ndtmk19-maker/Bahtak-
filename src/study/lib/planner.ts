// مخطط المراجعة: خوارزمية حتمية شفافة (بدون ذكاء اصطناعي) توزع الوقت المتاح على المواد
// حسب المعامل، الصعوبة، قرب الامتحان، ومستوى التحضير الفعلي المحسوب من النشاط.
import type { PlanSession, StudyPlan, Subject } from '../types';
import { todayISO, uid } from './db';

export interface PlannerSubject {
  subject: Subject;
  /** مستوى التحضير 0..1 (من مؤشر الجاهزية إن توفر، وإلا من تقدير الطالب) */
  preparation: number;
  dueCards: number;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return todayISO(d);
};
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000);

const BLOCK = 50; // جلسة تركيز 50 دقيقة + استراحة 10 دقائق

export function generatePlan(input: PlannerSubject[], dailyMinutes: Record<number, number>, keep: PlanSession[] = [], goals = ''): StudyPlan {
  const today = todayISO();
  const withExam = input.filter((p) => p.subject.examDate && p.subject.examDate >= today);
  // الجلسات المنجزة سابقاً تُحفظ كما هي؛ يعاد توزيع الباقي من اليوم فصاعداً
  const history = keep.filter((s) => s.date < today || s.status === 'done');
  const sessions: PlanSession[] = [...history];
  if (!withExam.length) return { id: 'current', dailyMinutes, goals, sessions, generatedAt: Date.now() };
  const lastExam = withExam.reduce((m, p) => (p.subject.examDate! > m ? p.subject.examDate! : m), today);
  const horizon = Math.min(60, daysBetween(today, lastExam));

  // الحاجة الكلية لكل مادة (بالكتل): المعامل × الصعوبة × (1 − التحضير)
  const need = new Map<string, number>();
  withExam.forEach((p) => {
    need.set(p.subject.id, Math.max(2, Math.round(p.subject.coefficient * (0.6 + p.subject.difficulty / 3) * (1.15 - p.preparation) * 3)));
  });
  const doneToday = new Map<string, number>();
  history.filter((s) => s.date === today && s.status === 'done').forEach((s) => doneToday.set(s.subjectId, (doneToday.get(s.subjectId) || 0) + 1));

  for (let i = 0; i <= horizon; i++) {
    const date = addDays(today, i);
    const dow = new Date(`${date}T12:00:00`).getDay();
    let budget = dailyMinutes[dow] ?? 120;
    if (i === 0) budget -= history.filter((s) => s.date === today && s.status === 'done').reduce((m, s) => m + s.minutes, 0);
    if (budget < 25) continue;
    const active = withExam.filter((p) => p.subject.examDate! >= date);
    if (!active.length) break;

    // يوم الامتحان نفسه: مراجعة خفيفة فقط لتلك المادة
    const examToday = active.filter((p) => p.subject.examDate === date);
    examToday.forEach((p) => {
      sessions.push(mk(date, p.subject.id, 'light', 30, `مراجعة خفيفة قبل امتحان ${p.subject.name}: التعاريف والصيغ`));
      budget -= 30;
    });
    // بطاقات مستحقة: 15–20 دقيقة يومياً إن وجدت
    const cardSubj = active.filter((p) => p.dueCards > 0 && p.subject.examDate !== date).sort((a, b) => b.dueCards - a.dueCards)[0];
    if (cardSubj && budget >= 40) {
      sessions.push(mk(date, cardSubj.subject.id, 'cards', 20, `مراجعة البطاقات المستحقة — ${cardSubj.subject.name}`));
      budget -= 20;
    }
    // امتحان تجريبي قبل الامتحان بيومين
    active
      .filter((p) => daysBetween(date, p.subject.examDate!) === 2)
      .forEach((p) => {
        if (budget >= 60) {
          const mins = Math.min(90, budget);
          sessions.push(mk(date, p.subject.id, 'mock', mins, `امتحان تجريبي كامل في ${p.subject.name} (على 20) ثم مراجعة الأخطاء`));
          budget -= mins;
        }
      });

    // توزيع الكتل المتبقية حسب الأولوية: الحاجة المتبقية مقسومة على الجذر التربيعي للأيام المتبقية
    let blocks = Math.floor(budget / (BLOCK + 10));
    let lastSubj = '';
    while (blocks > 0) {
      const cand = active
        .filter((p) => p.subject.examDate !== date)
        .map((p) => {
          const left = daysBetween(date, p.subject.examDate!);
          const pr = ((need.get(p.subject.id) || 0) + 0.3) * p.subject.coefficient / Math.sqrt(Math.max(1, left));
          return { p, pr: p.subject.id === lastSubj ? pr * 0.55 : pr }; // تنويع: تفادي نفس المادة متتالية
        })
        .sort((a, b) => b.pr - a.pr)[0];
      if (!cand) break;
      const id = cand.p.subject.id;
      const n = need.get(id) || 0;
      const kind = n > 0 ? 'learn' : 'review';
      sessions.push(
        mk(date, id, kind, BLOCK, kind === 'learn' ? `تعلّم وفهم: ${cand.p.subject.name} (درس جديد + اختبار قصير)` : `استرجاع نشط: ${cand.p.subject.name} (أسئلة + دفتر الأخطاء)`),
      );
      need.set(id, n - 1);
      lastSubj = id;
      blocks--;
    }
  }
  return { id: 'current', dailyMinutes, goals, sessions, generatedAt: Date.now() };
}

function mk(date: string, subjectId: string, kind: PlanSession['kind'], minutes: number, label: string): PlanSession {
  return { id: uid('ps'), date, subjectId, kind, minutes, label, status: 'todo' };
}

/** الجلسات الفائتة قبل اليوم تُعلَّم كفائتة لإعادة الجدولة */
export function markMissed(plan: StudyPlan): StudyPlan {
  const today = todayISO();
  return { ...plan, sessions: plan.sessions.map((s) => (s.date < today && s.status === 'todo' ? { ...s, status: 'missed' } : s)) };
}

export const KIND_LABEL: Record<PlanSession['kind'], string> = {
  learn: 'تعلّم',
  review: 'استرجاع',
  mock: 'امتحان تجريبي',
  cards: 'بطاقات',
  light: 'مراجعة خفيفة',
};
