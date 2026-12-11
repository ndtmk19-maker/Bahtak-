import { useMemo, useState } from 'react';
import { ClipboardCheck, Play, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Switch } from '../../../components/ui/Controls';
import { useUI } from '../../../state/UIContext';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { useWs } from '../WorkspaceView';
import { DIFF_LABEL, generateQuestions, QTYPE_LABEL } from '../../lib/generators';
import { conceptMastery } from '../../lib/mastery';
import { uid } from '../../lib/db';
import type { Difficulty, Question, QuestionType, QuizMode, QuizSet } from '../../types';
import { QuizPlayer } from '../../components/QuizPlayer';
import { card, cx, Empty, input, label, Notice, Pill, relTime, Working } from '../../components/ui';

const MODES: Record<QuizMode, { label: string; hint: string; ai: boolean }> = {
  practice: { label: 'تدريب', hint: 'تصحيح وشرح فوري بعد كل سؤال', ai: true },
  exam: { label: 'وضع الامتحان', hint: 'تجيب على الكل ثم التصحيح', ai: true },
  speed: { label: 'تحدي السرعة', hint: '25 ثانية لكل سؤال', ai: true },
  weak: { label: 'نقاط ضعفي', hint: 'أسئلة جديدة على مفاهيمك الضعيفة', ai: true },
  mistakes: { label: 'أخطائي فقط', hint: 'إعادة الأسئلة التي أخطأت فيها', ai: false },
  mixed: { label: 'مراجعة مختلطة', hint: 'من بنك أسئلتك السابقة', ai: false },
};

const ALL_TYPES = Object.keys(QTYPE_LABEL) as QuestionType[];

export default function QuizzesTab() {
  const { workspace, store, upsert, remove, ai, aiFail } = useStudy();
  const { contentSources, pastExams, quizzes, attempts, mistakes, activity, cards } = useWorkspaceData(workspace!.id);
  const { openRef } = useWs();
  const ui = useUI();
  const [mode, setMode] = useState<QuizMode>('practice');
  const [count, setCount] = useState(10);
  const [types, setTypes] = useState<QuestionType[]>(['mcq', 'tf', 'fill', 'match', 'short']);
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediate');
  const [timeMin, setTimeMin] = useState(0);
  const [topics, setTopics] = useState('');
  const [verify, setVerify] = useState(true);
  const [usePast, setUsePast] = useState(true);
  const [busy, setBusy] = useState('');
  const [playing, setPlaying] = useState<QuizSet | null>(null);
  const weak = useMemo(() => conceptMastery(activity, cards).filter((c) => c.level === 'practice' || c.level === 'partial').map((c) => c.concept), [activity, cards]);
  const bank = useMemo(() => quizzes.flatMap((q) => q.questions), [quizzes]);

  const start = async () => {
    if (!types.length && MODES[mode].ai) return ui.toast('اختر نوع سؤال واحداً على الأقل', { tone: 'error' });
    if (mode === 'mistakes') {
      const qs = mistakes.filter((m) => !m.resolved).sort((a, b) => b.count - a.count).map((m) => ({ ...m.question, id: uid('q') }));
      if (!qs.length) return ui.toast('لا توجد أخطاء مفتوحة في هذا الدرس', { tone: 'info', description: 'أحسنت! جرّب «نقاط ضعفي» لاختبار أعمق.' });
      return launch(qs.slice(0, count), 'أخطائي فقط', 'mistakes', 'adaptive');
    }
    if (mode === 'mixed') {
      if (bank.length < 3) return ui.toast('بنك الأسئلة صغير', { tone: 'info', description: 'أنشئ اختبارين على الأقل أولاً.' });
      const shuffled = [...bank].sort(() => Math.random() - 0.5);
      // نصف من المفاهيم الضعيفة إن وجدت، والباقي عشوائي — مع إعادة المعرّفات
      const weakSet = new Set(weak);
      const pick = [...shuffled.filter((q) => weakSet.has(q.concept)).slice(0, Math.ceil(count / 2)), ...shuffled.filter((q) => !weakSet.has(q.concept))].slice(0, count).map((q) => ({ ...q, id: uid('q') }));
      return launch(pick, 'مراجعة مختلطة', 'mixed', 'adaptive');
    }
    setBusy('توليد الأسئلة من مصادرك…');
    try {
      const res = await generateQuestions(
        ai,
        contentSources,
        {
          count,
          types,
          difficulty: mode === 'weak' ? 'adaptive' : difficulty,
          topics: topics || undefined,
          lang: workspace!.lang,
          level: workspace!.level,
          weakConcepts: mode === 'weak' || difficulty === 'adaptive' ? weak : undefined,
          avoid: bank.map((q) => q.prompt),
          pastExamStyle: usePast && pastExams.length ? pastExams.map((p) => p.pages.map((x) => x.text).join('\n')).join('\n---\n') : undefined,
        },
        verify,
      );
      if (res.invalid || res.dropped)
        ui.toast('تم فحص جودة الأسئلة', { tone: 'info', description: `استُبعد ${res.invalid} سؤال غير صالح البنية و${res.dropped} سؤال اختلف مفتاحه عند التحقق المستقل.` });
      launch(res.questions, `${MODES[mode].label} — ${new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(Date.now())}`, mode, mode === 'weak' ? 'adaptive' : difficulty, true);
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy('');
    }
  };

  const launch = (questions: Question[], title: string, m: QuizMode, d: Difficulty, save = false) => {
    const q: QuizSet = { id: uid('quiz'), workspaceId: workspace!.id, title, mode: m, difficulty: d, timeLimitSec: m === 'speed' ? 0 : timeMin * 60, questions, createdAt: Date.now() };
    if (save) upsert('quizzes', q);
    setPlaying(q);
  };

  if (playing) return <QuizPlayer quiz={playing} onExit={() => setPlaying(null)} onRef={openRef} lang={workspace!.lang} />;
  if (busy) return <Working label={busy} detail={verify ? 'ثم التحقق المستقل من مفاتيح الإجابة واستبعاد المكرر والمعيب' : undefined} />;

  const needsAi = MODES[mode].ai;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className={cx(card, 'p-4 sm:p-5')}>
        <div className={label}>وضع الاختبار</div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label="وضع الاختبار">
          {(Object.keys(MODES) as QuizMode[]).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cx('rounded-xl border px-3 py-2.5 text-start transition cursor-pointer', mode === m ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-black/10 dark:border-white/10 hover:border-black/25')}>
              <span className="block text-[0.8rem] font-bold">{MODES[m].label}</span>
              <span className={cx('block text-[0.66rem] leading-tight', mode === m ? 'opacity-70' : 'text-zinc-500')}>{MODES[m].hint}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="qcount">عدد الأسئلة</label>
            <select id="qcount" className={input} value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          {needsAi && mode !== 'weak' && (
            <div>
              <label className={label} htmlFor="qdiff">الصعوبة</label>
              <select id="qdiff" className={input} value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
                {(Object.keys(DIFF_LABEL) as Difficulty[]).map((d) => <option key={d} value={d}>{DIFF_LABEL[d]}</option>)}
              </select>
            </div>
          )}
          {mode !== 'speed' && (
            <div>
              <label className={label} htmlFor="qtime">المدة</label>
              <select id="qtime" className={input} value={timeMin} onChange={(e) => setTimeMin(Number(e.target.value))}>
                <option value={0}>بدون حد</option>
                {[5, 10, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} دقيقة</option>)}
              </select>
            </div>
          )}
        </div>

        {needsAi && (
          <>
            <div className={cx(label, 'mt-4')}>أنواع الأسئلة</div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TYPES.map((t) => {
                const on = types.includes(t);
                return (
                  <button key={t} type="button" aria-pressed={on} onClick={() => setTypes(on ? types.filter((x) => x !== t) : [...types, t])} className={cx('rounded-full border px-3 py-1 text-[0.74rem] font-semibold transition cursor-pointer', on ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-black/10 dark:border-white/10 hover:border-black/25')}>
                    {QTYPE_LABEL[t]}
                  </button>
                );
              })}
            </div>
            <div className="mt-3">
              <label className={label} htmlFor="qtopics">مواضيع محددة (اختياري)</label>
              <input id="qtopics" className={input} value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="مثال: المرونة، الطلب الفردي" dir="auto" />
            </div>
            <div className="mt-3 flex flex-col gap-2.5">
              <label className="flex items-center justify-between gap-3 text-[0.8rem] font-semibold">
                <span className="flex items-center gap-1.5"><ShieldCheck className="size-4" /> تحقق مستقل من مفاتيح الإجابة</span>
                <Switch checked={verify} onChange={setVerify} label="تحقق مستقل من مفاتيح الإجابة" />
              </label>
              {pastExams.length > 0 && (
                <label className="flex items-center justify-between gap-3 text-[0.8rem] font-semibold">
                  <span>محاكاة أسلوب الامتحانات السابقة ({pastExams.length})</span>
                  <Switch checked={usePast} onChange={setUsePast} label="محاكاة أسلوب الامتحانات السابقة" />
                </label>
              )}
            </div>
            {mode === 'weak' && <div className="mt-3"><Notice>{weak.length ? `سيُركّز الاختبار على: ${weak.slice(0, 6).join('، ')}` : 'لا توجد بيانات كافية عن نقاط ضعفك بعد؛ سيكون الاختبار متدرج الصعوبة.'}</Notice></div>}
            {!contentSources.length && <div className="mt-3"><Notice tone="warn">لا مصادر في هذا الدرس؛ ستُبنى الأسئلة على المعرفة العامة للنموذج.</Notice></div>}
          </>
        )}
        {mode === 'mistakes' && <p className="mt-4 text-[0.8rem] text-zinc-500">{mistakes.filter((m) => !m.resolved).length} سؤالاً مفتوحاً في دفتر أخطاء هذا الدرس. لا يتطلب ذكاءً اصطناعياً.</p>}
        {mode === 'mixed' && <p className="mt-4 text-[0.8rem] text-zinc-500">بنك أسئلتك يضم {bank.length} سؤالاً. نصف المراجعة من مفاهيمك الضعيفة.</p>}

        <Button variant="primary" block className="mt-5" icon={needsAi ? <Sparkles className="size-4" /> : <Play className="size-4" />} onClick={start}>
          {needsAi ? 'توليد وبدء الاختبار' : 'بدء'}
        </Button>
      </section>

      <section>
        <h2 className="mb-3 text-[0.95rem] font-bold">اختبارات سابقة</h2>
        {quizzes.length ? (
          <div className="flex flex-col gap-2">
            {quizzes.map((q) => {
              const att = attempts.filter((a) => a.quizId === q.id);
              const best = att.reduce((m, a) => Math.max(m, a.score / a.max), -1);
              return (
                <div key={q.id} className={cx(card, 'flex items-center gap-3 px-4 py-3')}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[0.84rem] font-bold">{q.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Pill>{q.questions.length} سؤال</Pill>
                      <Pill>{DIFF_LABEL[q.difficulty]}</Pill>
                      {best >= 0 && <Pill tone={best >= 0.7 ? 'ok' : best >= 0.5 ? 'warn' : 'bad'}>أفضل: {Math.round(best * 100)}%</Pill>}
                      <span className="text-[0.66rem] text-zinc-400">{relTime(q.createdAt)}</span>
                    </div>
                  </div>
                  <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} onClick={() => setPlaying({ ...q, questions: q.questions.map((x) => ({ ...x })) })}>إعادة</Button>
                  <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} aria-label="حذف" onClick={async () => { if (await ui.confirm({ title: 'حذف الاختبار؟', confirmLabel: 'حذف', tone: 'danger' })) remove('quizzes', q.id); }} />
                </div>
              );
            })}
          </div>
        ) : (
          <Empty icon={<ClipboardCheck />} title="لا اختبارات بعد" desc="كل اختبار تولّده يُحفظ هنا ويُضاف إلى بنك أسئلتك للمراجعة المختلطة لاحقاً." />
        )}
        {store.attempts.length > 0 && <p className="mt-3 text-[0.72rem] text-zinc-500">نتائجك تُحدّث خريطة الإتقان ودفتر الأخطاء تلقائياً.</p>}
      </section>
    </div>
  );
}
