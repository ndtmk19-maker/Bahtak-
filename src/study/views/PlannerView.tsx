import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, RefreshCw, Undo2, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useStudy } from '../StudyContext';
import { generatePlan, KIND_LABEL, markMissed } from '../lib/planner';
import { readiness } from '../lib/mastery';
import { dueQueue } from '../lib/srs';
import { todayISO } from '../lib/db';
import type { PlanSession } from '../types';
import { card, cx, Empty, input, label, Notice, PageHeader, Pill, Tabs } from '../components/ui';

const DOW = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export default function PlannerView() {
  const { store, plan, savePlan, upsert, go } = useStudy();
  const [minutes, setMinutes] = useState<Record<number, number>>(plan?.dailyMinutes || { 0: 180, 1: 180, 2: 180, 3: 180, 4: 120, 5: 90, 6: 180 });
  const [goals, setGoals] = useState(plan?.goals || '');
  const [view, setView] = useState<'day' | 'week' | 'exam'>('week');
  const today = todayISO();

  // الجلسات غير المنجزة في الأيام الماضية تُعلَّم كفائتة تلقائياً
  useEffect(() => {
    if (plan && plan.sessions.some((s) => s.date < today && s.status === 'todo')) savePlan(markMissed(plan));
  }, [plan, today, savePlan]);

  const inputs = useMemo(
    () =>
      store.subjects.map((subject) => {
        const ws = store.workspaces.filter((w) => w.subjectId === subject.id).map((w) => w.id);
        const r = readiness(store, ws);
        const cards = store.cards.filter((c) => ws.includes(c.workspaceId));
        return { subject, preparation: r.score != null ? r.score / 100 : Math.max(0.1, 0.45 - subject.difficulty * 0.06), dueCards: dueQueue(cards, Date.now(), 20).length, measured: r.score != null };
      }),
    [store],
  );

  const build = () => savePlan(generatePlan(inputs, minutes, plan?.sessions || [], goals));
  const setStatus = (s: PlanSession, status: PlanSession['status']) => plan && savePlan({ ...plan, sessions: plan.sessions.map((x) => (x.id === s.id ? { ...x, status } : x)) });
  const missed = plan?.sessions.filter((s) => s.status === 'missed').length || 0;
  const subj = (id: string) => store.subjects.find((s) => s.id === id);
  const withDates = store.subjects.filter((s) => s.examDate && s.examDate >= today);

  const byDate = useMemo(() => {
    const m = new Map<string, PlanSession[]>();
    (plan?.sessions || []).forEach((s) => m.set(s.date, [...(m.get(s.date) || []), s]));
    return m;
  }, [plan]);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return todayISO(d);
  });
  const examDays = Array.from(byDate.keys()).filter((d) => d >= today).sort();

  const Session = ({ s }: { s: PlanSession }) => (
    <div className={cx('rounded-xl border px-3 py-2', s.status === 'done' ? 'border-emerald-500/30 bg-emerald-500/[0.05]' : s.status === 'missed' ? 'border-red-500/30 bg-red-500/[0.04]' : 'border-black/10 dark:border-white/10')}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className={cx('text-[0.8rem] font-semibold leading-snug', s.status === 'done' && 'line-through text-zinc-400')}>{s.label}</div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            <Pill>{KIND_LABEL[s.kind]}</Pill>
            <Pill>{s.minutes} د</Pill>
            {s.status === 'missed' && <Pill tone="bad">فائتة</Pill>}
          </div>
        </div>
        {s.status === 'todo' ? (
          <div className="flex shrink-0 gap-0.5">
            <button type="button" title="أنجزت" aria-label="أنجزت" onClick={() => setStatus(s, 'done')} className="grid size-7 place-items-center rounded-lg hover:bg-emerald-500/10 cursor-pointer"><Check className="size-3.5" /></button>
            <button type="button" title="فاتتني" aria-label="فاتتني" onClick={() => setStatus(s, 'missed')} className="grid size-7 place-items-center rounded-lg hover:bg-red-500/10 cursor-pointer"><X className="size-3.5" /></button>
          </div>
        ) : (
          <button type="button" title="تراجع" aria-label="تراجع" onClick={() => setStatus(s, 'todo')} className="grid size-7 place-items-center rounded-lg text-zinc-400 hover:bg-black/5 cursor-pointer"><Undo2 className="size-3.5" /></button>
        )}
      </div>
    </div>
  );

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="خوارزمية شفافة: المعامل × الصعوبة × قرب الامتحان × جاهزيتك الفعلية" title="مخطط المراجعة" desc="جلسات تركيز 50 دقيقة مع استراحة، مراجعة بطاقات يومية، امتحان تجريبي قبل كل امتحان بيومين، ومراجعة خفيفة يوم الامتحان." />
      {!store.subjects.length ? (
        <Empty icon={<CalendarDays />} title="أضف موادك أولاً" desc="مع تاريخ الامتحان والمعامل لكل مادة." action={<Button onClick={() => go('library')}>دروسي</Button>} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-4">
            <div className={cx(card, 'p-4')}>
              <div className={label}>الوقت المتاح يومياً (دقائق)</div>
              <div className="grid grid-cols-2 gap-2">
                {DOW.map((d, i) => (
                  <label key={d} className="flex items-center justify-between gap-2 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] px-2.5 py-1.5 text-[0.76rem] font-semibold">
                    {d}
                    <input type="number" min={0} max={720} step={15} className="w-16 rounded-md border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-center tabular-nums" value={minutes[i] ?? 0} onChange={(e) => setMinutes({ ...minutes, [i]: Math.max(0, Number(e.target.value) || 0) })} />
                  </label>
                ))}
              </div>
              <label className={cx(label, 'mt-3')} htmlFor="pgoals">أهدافك الشخصية (اختياري)</label>
              <input id="pgoals" className={input} value={goals} onChange={(e) => setGoals(e.target.value)} placeholder="مثال: معدل 14 هذا السداسي" />
            </div>
            <div className={cx(card, 'p-4')}>
              <div className={label}>المواد</div>
              <div className="flex flex-col gap-2">
                {inputs.map(({ subject, preparation, measured }) => (
                  <div key={subject.id} className="rounded-xl border border-black/10 dark:border-white/10 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[0.82rem] font-bold">{subject.name}</span>
                      <Pill tone={measured ? 'neutral' : 'warn'}>{measured ? `جاهزية ${Math.round(preparation * 100)}%` : 'جاهزية مقدّرة'}</Pill>
                    </div>
                    <div className="mt-2 grid grid-cols-[1fr_70px] gap-2">
                      <input type="date" aria-label={`تاريخ امتحان ${subject.name}`} className={cx(input, 'py-1 text-[0.76rem]')} value={subject.examDate || ''} onChange={(e) => upsert('subjects', { ...subject, examDate: e.target.value || undefined })} />
                      <input type="number" min={1} max={10} aria-label="المعامل" title="المعامل" className={cx(input, 'py-1 text-center text-[0.76rem]')} value={subject.coefficient} onChange={(e) => upsert('subjects', { ...subject, coefficient: Math.max(1, Number(e.target.value) || 1) })} />
                    </div>
                    <label className="mt-1.5 flex items-center gap-2 text-[0.7rem] text-zinc-500">
                      الصعوبة
                      <input type="range" min={1} max={5} className="flex-1 accent-zinc-900 dark:accent-white" value={subject.difficulty} onChange={(e) => upsert('subjects', { ...subject, difficulty: Number(e.target.value) })} />
                      {subject.difficulty}/5
                    </label>
                  </div>
                ))}
              </div>
              {!withDates.length && <div className="mt-3"><Notice tone="warn">أضف تاريخ امتحان واحداً على الأقل.</Notice></div>}
              <Button variant="primary" block className="mt-4" icon={<RefreshCw className="size-4" />} disabled={!withDates.length} onClick={build}>
                {plan ? 'إعادة الجدولة من اليوم' : 'إنشاء المخطط'}
              </Button>
              <p className="mt-2 text-[0.68rem] leading-relaxed text-zinc-500">الجلسات المنجزة تبقى كما هي. الفائتة وغير المنجزة تُعاد جدولتها، وتتغير الأولويات حسب نتائج اختباراتك الأخيرة.</p>
            </div>
          </aside>

          <section className="min-w-0">
            {plan && plan.sessions.length ? (
              <>
                {missed > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-2.5 text-[0.8rem] text-amber-900 dark:text-amber-200">
                    <span className="flex-1">فاتتك {missed} جلسة. أعد الجدولة لتوزيع ما تبقى على الأيام القادمة دون إرهاق.</span>
                    <Button size="sm" onClick={build}>إعادة الجدولة</Button>
                  </div>
                )}
                <Tabs value={view} onChange={setView} label="العرض" items={[{ id: 'day', label: 'اليوم' }, { id: 'week', label: 'الأسبوع' }, { id: 'exam', label: 'فترة الامتحانات' }]} />
                <div className="mt-4">
                  {view === 'day' && (
                    <div className="flex flex-col gap-2">
                      {(byDate.get(today) || []).length ? byDate.get(today)!.map((s) => <Session key={s.id} s={s} />) : <p className="text-[0.84rem] text-zinc-500">لا جلسات اليوم.</p>}
                    </div>
                  )}
                  {view === 'week' && (
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {weekDays.map((d) => {
                        const list = byDate.get(d) || [];
                        const total = list.reduce((m, s) => m + s.minutes, 0);
                        return (
                          <div key={d} className={cx(card, 'p-3', d === today && 'border-zinc-900 dark:border-white')}>
                            <div className="mb-2 flex items-center justify-between">
                              <span className="text-[0.82rem] font-bold">{DOW[new Date(`${d}T12:00:00`).getDay()]} <span className="font-normal text-zinc-500">{d.slice(5)}</span></span>
                              <span className="text-[0.68rem] text-zinc-500">{Math.round(total / 6) / 10} سا</span>
                            </div>
                            {store.subjects.filter((s) => s.examDate === d).map((s) => <div key={s.id} className="mb-2 rounded-lg bg-zinc-900 px-2.5 py-1 text-[0.74rem] font-bold text-white dark:bg-white dark:text-zinc-950">امتحان: {s.name}</div>)}
                            <div className="flex flex-col gap-1.5">{list.length ? list.map((s) => <Session key={s.id} s={s} />) : <p className="text-[0.74rem] text-zinc-400">راحة</p>}</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {view === 'exam' && (
                    <div className="flex flex-col gap-3">
                      {examDays.map((d) => {
                        const list = byDate.get(d) || [];
                        return (
                          <div key={d} className="grid gap-2 sm:grid-cols-[110px_1fr]">
                            <div className="pt-2 text-[0.8rem] font-bold">{DOW[new Date(`${d}T12:00:00`).getDay()]}<div className="text-[0.7rem] font-normal text-zinc-500">{d}</div></div>
                            <div className="flex flex-wrap gap-1.5">
                              {store.subjects.filter((s) => s.examDate === d).map((s) => <Pill key={s.id} tone="solid">امتحان {s.name}</Pill>)}
                              {list.map((s) => (
                                <span key={s.id} className={cx('rounded-lg border px-2 py-1 text-[0.72rem]', s.status === 'done' ? 'border-emerald-500/30 text-zinc-400 line-through' : 'border-black/10 dark:border-white/10')}>
                                  {subj(s.subjectId)?.name} · {KIND_LABEL[s.kind]} · {s.minutes}د
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Empty icon={<CalendarDays />} title="لا مخطط بعد" desc="أدخل وقتك المتاح وتواريخ الامتحانات ثم اضغط «إنشاء المخطط»." />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
