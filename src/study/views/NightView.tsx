import { useMemo, useState } from 'react';
import { AlarmClock, ClipboardCheck, Layers, Moon, Printer, ScrollText, Sparkles } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useStudy } from '../StudyContext';
import { aiText } from '../lib/ai';
import { examNightPrompt, generateQuestions } from '../lib/generators';
import { conceptMastery, frequentMistakes, readiness } from '../lib/mastery';
import { dueQueue, retrievability } from '../lib/srs';
import { uid } from '../lib/db';
import type { Card, Question, QuizSet } from '../types';
import { CardReviewer } from '../components/CardReviewer';
import { QuizPlayer } from '../components/QuizPlayer';
import { card, cx, Empty, Markdown, Notice, PageHeader, printMarkdown, Ring, Tabs, Working } from '../components/ui';

const TIMES = [
  { m: 30, l: '30 دقيقة' },
  { m: 60, l: 'ساعة' },
  { m: 180, l: '3 ساعات' },
  { m: 360, l: '6 ساعات' },
  { m: 1440, l: 'يوم' },
  { m: 4320, l: '3 أيام' },
];

type Step = 'sheet' | 'cards' | 'quiz' | 'final';

export default function NightView() {
  const { store, ai, aiFail, go } = useStudy();
  const [subjectId, setSubjectId] = useState(() => [...store.subjects].sort((a, b) => (a.examDate || '9').localeCompare(b.examDate || '9'))[0]?.id || '');
  const [minutes, setMinutes] = useState(180);
  const [step, setStep] = useState<Step>('sheet');
  const [sheet, setSheet] = useState('');
  const [busy, setBusy] = useState('');
  const [cardsQ, setCardsQ] = useState<Card[] | null>(null);
  const [quiz, setQuiz] = useState<QuizSet | null>(null);
  const [finalDone, setFinalDone] = useState<number | null>(null);

  const subject = store.subjects.find((s) => s.id === subjectId);
  const wsIds = useMemo(() => store.workspaces.filter((w) => w.subjectId === subjectId).map((w) => w.id), [store.workspaces, subjectId]);
  const sources = useMemo(() => store.sources.filter((s) => wsIds.includes(s.workspaceId)), [store.sources, wsIds]);
  const content = sources.filter((s) => s.kind !== 'past-exam');
  const past = sources.filter((s) => s.kind === 'past-exam');
  const act = store.activity.filter((a) => wsIds.includes(a.workspaceId));
  const cards = store.cards.filter((c) => wsIds.includes(c.workspaceId));
  const weak = conceptMastery(act, cards).filter((c) => c.level !== 'mastered').map((c) => c.concept);
  const mist = frequentMistakes(store.mistakes.filter((m) => wsIds.includes(m.workspaceId)), 6).map((m) => `${m.concept} ×${m.count}`);
  const r = readiness(store, wsIds);
  const bank = store.quizzes.filter((q) => wsIds.includes(q.workspaceId)).flatMap((q) => q.questions);
  // عدد البطاقات والأسئلة يتناسب مع الوقت المتبقي
  const nCards = minutes <= 30 ? 15 : minutes <= 60 ? 25 : minutes <= 180 ? 40 : 60;
  const nQuiz = minutes <= 30 ? 5 : minutes <= 180 ? 8 : 12;
  const wsOf = (q: Question) => store.quizzes.find((x) => x.questions.some((y) => y.prompt === q.prompt))?.workspaceId || wsIds[0];

  const makeSheet = async () => {
    setBusy('إعداد ورقة الطوارئ…');
    setSheet('');
    try {
      const text = await aiText(ai, examNightPrompt(content, { minutes, lang: store.workspaces.find((w) => w.id === wsIds[0])?.lang || 'ar', weak: weak.slice(0, 10), mistakes: mist, pastExam: past.map((p) => p.pages.map((x) => x.text).join('\n')).join('\n---\n') || undefined, subject: subject?.name || '' }), {
        onChunk: setSheet,
        maxTokens: minutes <= 60 ? 4000 : 7000,
        temperature: 0.3,
      });
      setSheet(text);
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy('');
    }
  };

  // أسئلة سريعة: من بنك الأسئلة على المفاهيم الضعيفة أولاً، وإن لم يكف نولّد أسئلة جديدة
  const makeQuiz = async (final: boolean) => {
    const want = final ? Math.max(8, nQuiz) : nQuiz;
    const weakSet = new Set(weak);
    let qs: Question[] = [...bank].sort((a, b) => Number(weakSet.has(b.concept)) - Number(weakSet.has(a.concept)) || Math.random() - 0.5).slice(0, want).map((q) => ({ ...q, id: uid('q') }));
    if (qs.length < want && content.length) {
      setBusy('توليد أسئلة سريعة…');
      try {
        const res = await generateQuestions(ai, content, { count: want - qs.length, types: ['mcq', 'tf', 'fill', 'short'], difficulty: final ? 'exam' : 'adaptive', lang: 'ar', level: '', weakConcepts: weak, avoid: qs.map((q) => q.prompt) }, true);
        qs = [...qs, ...res.questions];
      } catch (e) {
        aiFail(e);
      } finally {
        setBusy('');
      }
    }
    if (!qs.length) return;
    setQuiz({ id: uid('quiz'), workspaceId: wsIds[0], title: final ? 'تقييم الجاهزية النهائي' : 'اختبار سريع', mode: final ? 'exam' : 'practice', difficulty: 'exam', timeLimitSec: final ? Math.min(20, want * 2) * 60 : 0, questions: qs, createdAt: Date.now() });
  };

  if (!store.subjects.length) return <Empty icon={<Moon />} title="أضف مادة أولاً" action={<Button onClick={() => go('library')}>دروسي</Button>} />;
  if (cardsQ) return <CardReviewer queue={cardsQ} onDone={() => { setCardsQ(null); setStep('quiz'); }} />;
  if (quiz)
    return (
      <QuizPlayer
        quiz={quiz}
        workspaceIdOf={wsOf}
        lang="ar"
        onExit={() => {
          if (quiz.title.startsWith('تقييم')) setFinalDone(Date.now());
          setQuiz(null);
          setStep(quiz.title.startsWith('تقييم') ? 'final' : 'final');
        }}
      />
    );

  const days = subject?.examDate ? Math.round((new Date(`${subject.examDate}T08:00:00`).getTime() - Date.now()) / 86_400_000) : null;
  const rapid = [...cards].sort((a, b) => (a.state === 'new' ? 0.5 : retrievability(a)) - (b.state === 'new' ? 0.5 : retrievability(b))).slice(0, nCards);

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="وضع الطوارئ" title="ليلة الامتحان" desc="مسار مراجعة مركّز حسب الوقت المتبقي: ورقة أولويات، بطاقات سريعة، أسئلة قصيرة، ثم تقييم جاهزية نهائي. الأولويات تقديرية ولا تضمن أسئلة الامتحان." />
      <div className={cx(card, 'mb-5 flex flex-wrap items-end gap-4 p-4')}>
        <div>
          <label className="mb-1.5 block text-[0.76rem] font-bold" htmlFor="nsubj">المادة</label>
          <select id="nsubj" className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2 text-[0.86rem]" value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setSheet(''); setFinalDone(null); }}>
            {store.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}{s.examDate ? ` — ${s.examDate}` : ''}</option>)}
          </select>
        </div>
        <div>
          <div className="mb-1.5 text-[0.76rem] font-bold">الوقت المتبقي للمراجعة</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup">
            {TIMES.map((t) => (
              <button key={t.m} type="button" role="radio" aria-checked={minutes === t.m} onClick={() => setMinutes(t.m)} className={cx('rounded-full px-3 py-1.5 text-[0.78rem] font-semibold cursor-pointer', minutes === t.m ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'bg-black/5 dark:bg-white/10')}>
                {t.l}
              </button>
            ))}
          </div>
        </div>
        <div className="ms-auto flex items-center gap-3">
          {days != null && <div className="flex items-center gap-1.5 text-[0.8rem] font-semibold"><AlarmClock className="size-4" /> {days <= 0 ? 'الامتحان اليوم/غداً' : `بعد ${days} يوم`}</div>}
          <Ring value={r.score} size={50} stroke={5} label="الجاهزية الحالية" />
        </div>
      </div>

      {!content.length ? (
        <Notice tone="warn">لا توجد مصادر في دروس هذه المادة. ارفع دروسك أولاً لتكون ورقة المراجعة مبنية عليها.</Notice>
      ) : (
        <>
          <Tabs
            value={step}
            onChange={setStep}
            label="خطوات ليلة الامتحان"
            items={[
              { id: 'sheet', label: '1. ورقة الأولويات', icon: <ScrollText /> },
              { id: 'cards', label: `2. بطاقات سريعة (${rapid.length})`, icon: <Layers /> },
              { id: 'quiz', label: '3. أسئلة قصيرة', icon: <ClipboardCheck /> },
              { id: 'final', label: '4. تقييم الجاهزية', icon: <Sparkles /> },
            ]}
          />
          <div className="mt-4">
            {busy && <Working label={busy} />}
            {step === 'sheet' && !busy && (
              sheet ? (
                <article className={cx(card, 'px-5 py-5 sm:px-7')}>
                  <div className="mb-3 flex justify-end gap-2">
                    <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => printMarkdown(`ليلة امتحان ${subject?.name}`, sheet)}>طباعة</Button>
                    <Button size="sm" variant="primary" onClick={() => setStep('cards')}>التالي: البطاقات</Button>
                  </div>
                  <Markdown text={sheet} dir="auto" />
                </article>
              ) : (
                <div className={cx(card, 'p-6 text-center')}>
                  <p className="mb-1 text-[0.86rem]">مبنية على {content.length} مصدر{past.length ? ` و${past.length} امتحان سابق` : ''}{weak.length ? `، مع أولوية لـ ${weak.length} مفهوم ضعيف من نشاطك` : ''}.</p>
                  <Button variant="primary" icon={<Sparkles className="size-4" />} onClick={makeSheet}>إعداد ورقة الأولويات</Button>
                </div>
              )
            )}
            {step === 'cards' && (
              <div className={cx(card, 'p-6 text-center')}>
                {rapid.length ? (
                  <>
                    <p className="mb-3 text-[0.86rem]">{rapid.length} بطاقة: الأضعف تذكراً أولاً، ثم الجديدة. ({dueQueue(cards, Date.now(), 0).length} مستحقة في المادة)</p>
                    <Button variant="primary" onClick={() => setCardsQ(rapid)}>ابدأ البطاقات السريعة</Button>
                  </>
                ) : (
                  <p className="text-[0.86rem] text-zinc-500">لا بطاقات في هذه المادة. ولّدها من تبويب «البطاقات» في أي درس، أو انتقل للأسئلة.</p>
                )}
              </div>
            )}
            {step === 'quiz' && !busy && (
              <div className={cx(card, 'p-6 text-center')}>
                <p className="mb-3 text-[0.86rem]">{nQuiz} أسئلة سريعة مع تصحيح فوري، مركزة على مفاهيمك الأضعف.</p>
                <Button variant="primary" onClick={() => makeQuiz(false)}>ابدأ</Button>
              </div>
            )}
            {step === 'final' && !busy && (
              <div className={cx(card, 'p-6 text-center')}>
                {finalDone ? (
                  <>
                    <Ring value={readiness(store, wsIds).score} size={96} stroke={8} label="الجاهزية بعد التقييم" />
                    <p className="mt-3 text-[0.86rem]">جاهزيتك المحدثة بعد التقييم. ركّز ما تبقى من وقت على: {conceptMastery(act, cards).filter((c) => c.level === 'practice').slice(0, 4).map((c) => c.concept).join('، ') || 'مراجعة ورقة الأولويات'}.</p>
                    <p className="mt-1 text-[0.72rem] text-zinc-500">نم جيداً — النوم يثبت ما راجعته في الذاكرة طويلة المدى.</p>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-[0.86rem]">تقييم بمستوى الامتحان، بتصحيح مؤجل ومؤقت. النتيجة تحدّث مؤشر جاهزيتك.</p>
                    <Button variant="primary" onClick={() => makeQuiz(true)}>ابدأ التقييم النهائي</Button>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
