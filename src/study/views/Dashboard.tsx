import { useMemo } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, Flame, Layers, Moon, NotebookPen, Plus, Target, Zap } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useStudy } from '../StudyContext';
import { dueQueue } from '../lib/srs';
import { frequentMistakes, readiness } from '../lib/mastery';
import { levelOf, minutesOn, streak, xpOf } from '../lib/gamify';
import { todayISO } from '../lib/db';
import { KIND_LABEL } from '../lib/planner';
import { Bar, card, cx, Empty, PageHeader, Pill, relTime, Ring, SectionTitle } from '../components/ui';

const DAY_NAMES = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

export default function Dashboard() {
  const { store, go, plan, prefs } = useStudy();
  const today = todayISO();
  const due = useMemo(() => dueQueue(store.cards, Date.now(), 0), [store.cards]);
  const newCards = store.cards.filter((c) => c.state === 'new').length;
  const s = streak(store.activity);
  const xp = xpOf(store.activity);
  const lvl = levelOf(xp);
  const todayMin = minutesOn(store.activity, today);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const iso = todayISO(d);
    return { iso, day: DAY_NAMES[d.getDay()], min: minutesOn(store.activity, iso), n: store.activity.filter((a) => todayISO(new Date(a.at)) === iso && a.correct != null).length };
  });
  const weekMax = Math.max(30, ...week.map((w) => w.min));
  const recent = [...store.workspaces].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 4);
  const todayTasks = (plan?.sessions || []).filter((x) => x.date === today);
  const upcoming = store.subjects.filter((x) => x.examDate && x.examDate >= today).sort((a, b) => a.examDate!.localeCompare(b.examDate!));
  const subjStats = store.subjects.map((sub) => {
    const wsIds = store.workspaces.filter((w) => w.subjectId === sub.id).map((w) => w.id);
    return { sub, r: readiness(store, wsIds), lessons: wsIds.length };
  });
  const lastQuiz = [...store.attempts].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 5);
  const mistakes = frequentMistakes(store.mistakes, 5);

  // توصيات مبنية على قواعد شفافة من البيانات الفعلية
  const recs: { label: string; why: string; action: () => void }[] = [];
  if (due.length) recs.push({ label: `راجع ${due.length} بطاقة مستحقة`, why: 'تقترب من نقطة النسيان حسب خوارزمية FSRS', action: () => go('review') });
  const weakSubj = subjStats.filter((x) => x.r.score != null).sort((a, b) => a.r.score! - b.r.score!)[0];
  if (weakSubj && weakSubj.r.score! < 70) recs.push({ label: `قوِّ ${weakSubj.sub.name}`, why: `الجاهزية ${weakSubj.r.score}% — أقل مواد جاهزية`, action: () => go('library') });
  if (mistakes.length) recs.push({ label: `عالج «${mistakes[0].concept}»`, why: `أخطأت فيه ${mistakes[0].count} مرات`, action: () => go('mistakes') });
  const soon = upcoming[0];
  if (soon) {
    const days = Math.round((new Date(`${soon.examDate}T12:00:00`).getTime() - Date.now()) / 86_400_000);
    if (days <= 3) recs.push({ label: `وضع ليلة الامتحان: ${soon.name}`, why: `الامتحان بعد ${days <= 0 ? 'أقل من يوم' : `${days} يوم`}`, action: () => go('night') });
  }
  if (!store.workspaces.length) recs.push({ label: 'أنشئ أول درس', why: 'ارفع ملفاتك أو اكتب عنوان الدرس', action: () => go('library') });

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Bahtek Study — فضاء المراجعة الذكية"
        title="لوحة المراجعة"
        desc="كل الأرقام هنا محسوبة من نشاطك الفعلي: إجاباتك، مراجعاتك، وامتحاناتك التجريبية — لا تقديرات عشوائية."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => go('wizard')}>
            درس جديد
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Layers />} label="بطاقات مستحقة" value={due.length} sub={`${newCards} جديدة بانتظار التعلم`} onClick={() => go('review')} />
        <Stat icon={<Target />} label="دراسة اليوم" value={`${todayMin} د`} sub={<Bar value={todayMin / prefs.dailyGoalMin} className="mt-2" />} />
        <Stat icon={<Flame />} label="سلسلة المراجعة" value={`${s.current} يوم`} sub={`أفضل سلسلة: ${s.best} يوم`} />
        {prefs.gamification ? (
          <Stat icon={<Zap />} label={`المستوى ${lvl.level}`} value={`${xp} نقطة`} sub={<Bar value={lvl.into / lvl.need} className="mt-2" />} onClick={() => go('progress')} />
        ) : (
          <Stat icon={<NotebookPen />} label="أخطاء مفتوحة" value={store.mistakes.filter((m) => !m.resolved).length} sub="في دفتر الأخطاء" onClick={() => go('mistakes')} />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          <section>
            <SectionTitle>ماذا أفعل الآن؟</SectionTitle>
            {recs.length ? (
              <div className="flex flex-col gap-2">
                {recs.slice(0, 4).map((r, i) => (
                  <button key={i} type="button" onClick={r.action} className={cx(card, 'group flex items-center gap-3 px-4 py-3 text-start transition hover:border-black/25 dark:hover:border-white/25 cursor-pointer')}>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-900 text-[0.75rem] font-bold text-white dark:bg-white dark:text-zinc-950">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.88rem] font-bold text-zinc-900 dark:text-zinc-100">{r.label}</span>
                      <span className="block text-[0.74rem] text-zinc-500">{r.why}</span>
                    </span>
                    <ArrowLeft className="size-4 text-zinc-400 transition group-hover:-translate-x-0.5" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[0.84rem] text-zinc-500">لا توجد مهام عاجلة. واصل التعلم أو أنشئ اختباراً جديداً.</p>
            )}
          </section>

          <section>
            <SectionTitle extra={<button type="button" onClick={() => go('library')} className="text-[0.76rem] font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer">كل الدروس</button>}>متابعة آخر الدروس</SectionTitle>
            {recent.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {recent.map((w) => {
                  const sub = store.subjects.find((x) => x.id === w.subjectId);
                  const nSrc = store.sources.filter((x) => x.workspaceId === w.id).length;
                  return (
                    <button key={w.id} type="button" onClick={() => go('workspace', w.id)} className={cx(card, 'px-4 py-3 text-start transition hover:border-black/25 dark:hover:border-white/25 cursor-pointer')}>
                      <div className="truncate text-[0.72rem] font-semibold text-zinc-500">{sub?.name || 'مادة'}{w.chapter ? ` · ${w.chapter}` : ''}</div>
                      <div className="mt-0.5 truncate text-[0.92rem] font-bold text-zinc-900 dark:text-zinc-100">{w.title}</div>
                      <div className="mt-2 flex items-center gap-2 text-[0.7rem] text-zinc-500">
                        <Pill>{nSrc} مصدر</Pill>
                        <span>{relTime(w.lastOpenedAt)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <Empty icon={<BookOpen />} title="لا توجد دروس بعد" desc="أنشئ مادة ودرساً، ثم ارفع ملفات PDF أو Word أو صور دروسك." action={<Button variant="primary" onClick={() => go('library')}>ابدأ الآن</Button>} />
            )}
          </section>

          <section>
            <SectionTitle>الأسبوع الأخير</SectionTitle>
            <div className={cx(card, 'px-4 pt-4 pb-3')}>
              <div className="flex h-32 items-end gap-2" role="img" aria-label="دقائق الدراسة خلال 7 أيام">
                {week.map((w) => (
                  <div key={w.iso} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="text-[0.64rem] tabular-nums text-zinc-500">{w.min || ''}</span>
                    <div className={cx('w-full max-w-9 rounded-t-lg transition-[height] duration-500', w.iso === today ? 'bg-zinc-900 dark:bg-white' : 'bg-black/15 dark:bg-white/20')} style={{ height: `${Math.max(3, (w.min / weekMax) * 96)}px` }} />
                    <span className="text-[0.66rem] font-semibold text-zinc-500">{w.day}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[0.7rem] text-zinc-500">الدقائق محسوبة من زمن الإجابات والمراجعات المسجلة فعلياً.</p>
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <section>
            <SectionTitle extra={<button type="button" onClick={() => go('planner')} className="text-[0.76rem] font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer">المخطط</button>}>مهام اليوم</SectionTitle>
            {todayTasks.length ? (
              <div className={cx(card, 'divide-y divide-black/5 dark:divide-white/5')}>
                {todayTasks.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className={cx('size-2 shrink-0 rounded-full', t.status === 'done' ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-600')} />
                    <div className="min-w-0 flex-1">
                      <div className={cx('truncate text-[0.82rem] font-semibold', t.status === 'done' && 'text-zinc-400 line-through')}>{t.label}</div>
                      <div className="text-[0.7rem] text-zinc-500">{KIND_LABEL[t.kind]} · {t.minutes} د</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={cx(card, 'flex items-center gap-3 px-4 py-4')}>
                <CalendarDays className="size-5 text-zinc-400" />
                <p className="flex-1 text-[0.8rem] text-zinc-500">أدخل تواريخ امتحاناتك وساعاتك المتاحة ليُبنى لك مخطط مراجعة شخصي.</p>
                <Button size="sm" onClick={() => go('planner')}>إنشاء</Button>
              </div>
            )}
          </section>

          <section>
            <SectionTitle>الامتحانات القادمة</SectionTitle>
            {upcoming.length ? (
              <div className="flex flex-col gap-2">
                {upcoming.slice(0, 5).map((sub) => {
                  const days = Math.max(0, Math.round((new Date(`${sub.examDate}T12:00:00`).getTime() - Date.now()) / 86_400_000));
                  return (
                    <div key={sub.id} className={cx(card, 'flex items-center gap-3 px-4 py-2.5')}>
                      <div className="grid w-12 shrink-0 place-items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.06] py-1.5 leading-none">
                        <span className="text-[1.05rem] font-bold tabular-nums">{days}</span>
                        <span className="text-[0.6rem] text-zinc-500">يوم</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[0.86rem] font-bold">{sub.name}</div>
                        <div className="text-[0.7rem] text-zinc-500">المعامل {sub.coefficient} · {sub.examDate}</div>
                      </div>
                      {days <= 3 && (
                        <button type="button" onClick={() => go('night')} title="وضع ليلة الامتحان" className="grid size-8 place-items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
                          <Moon className="size-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[0.8rem] text-zinc-500">أضف تاريخ الامتحان عند إنشاء المادة أو تعديلها.</p>
            )}
          </section>

          <section>
            <SectionTitle>جاهزية المواد</SectionTitle>
            {subjStats.length ? (
              <div className="flex flex-col gap-2">
                {subjStats.map(({ sub, r, lessons }) => (
                  <div key={sub.id} className={cx(card, 'flex items-center gap-3 px-4 py-3')}>
                    <Ring value={r.score} size={48} stroke={5} label={`جاهزية ${sub.name}`} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[0.86rem] font-bold">{sub.name}</div>
                      <div className="text-[0.7rem] text-zinc-500">{r.score == null ? 'بيانات غير كافية بعد — أجب على بعض الأسئلة' : `${r.mastered} متقن · ${r.partial} جزئي · ${r.practice} يحتاج تدريباً`}</div>
                      <div className="text-[0.66rem] text-zinc-400">{lessons} درس · {r.basis}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[0.8rem] text-zinc-500">ستظهر هنا جاهزية كل مادة بمجرد بدء التدريب.</p>
            )}
          </section>

          {(lastQuiz.length > 0 || mistakes.length > 0) && (
            <section>
              <SectionTitle>آخر النتائج والأخطاء المتكررة</SectionTitle>
              <div className={cx(card, 'px-4 py-3')}>
                {lastQuiz.map((a) => {
                  const q = store.quizzes.find((x) => x.id === a.quizId);
                  return (
                    <div key={a.id} className="flex items-center justify-between gap-2 py-1 text-[0.8rem]">
                      <span className="truncate">{q?.title || 'اختبار'}</span>
                      <Pill tone={a.score / a.max >= 0.7 ? 'ok' : a.score / a.max >= 0.5 ? 'warn' : 'bad'}>{Math.round((a.score / Math.max(1, a.max)) * 100)}%</Pill>
                    </div>
                  );
                })}
                {mistakes.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-black/5 dark:border-white/5 pt-2">
                    {mistakes.map((m) => (
                      <Pill key={m.concept} tone="bad">{m.concept} ×{m.count}</Pill>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, sub, onClick }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: React.ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={cx(card, 'px-4 py-3.5 text-start', onClick && 'transition hover:border-black/25 dark:hover:border-white/25 cursor-pointer')}>
      <div className="flex items-center gap-2 text-[0.74rem] font-semibold text-zinc-500 [&>svg]:size-4">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-[1.5rem] font-bold tabular-nums text-zinc-950 dark:text-white">{value}</div>
      {sub && <div className="text-[0.7rem] text-zinc-500">{sub}</div>}
    </Tag>
  );
}
