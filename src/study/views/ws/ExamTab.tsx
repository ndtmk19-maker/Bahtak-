import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, FileCheck2, GraduationCap, Play, Printer, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useUI } from '../../../state/UIContext';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { useWs } from '../WorkspaceView';
import { generateExam, gradeObjective, gradeOpen, QTYPE_LABEL, rawAnswer } from '../../lib/generators';
import { uid } from '../../lib/db';
import type { ExamAttempt, ExamPaper } from '../../types';
import { AnswerInput, Feedback } from '../../components/QuizPlayer';
import { card, cx, Empty, input, isRtl, label, Markdown, Notice, Pill, printMarkdown, relTime, Working } from '../../components/ui';

const DISCLAIMER = 'العلامة تقدير آلي للتدريب فقط، وليست علامة رسمية، ولا يُضمن ظهور هذه الأسئلة في امتحانك الحقيقي.';

export default function ExamTab() {
  const { workspace, store, upsert, remove, ai, aiFail } = useStudy();
  const { contentSources, pastExams, exams, examAttempts } = useWorkspaceData(workspace!.id);
  const { openRef } = useWs();
  const ui = useUI();
  const subject = store.subjects.find((s) => s.id === workspace!.subjectId);
  const [duration, setDuration] = useState(90);
  const [parts, setParts] = useState({ theory: true, practice: true, essay: true, case: false, calc: false });
  const [usePast, setUsePast] = useState(true);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState<ExamPaper | null>(null);
  const [review, setReview] = useState<{ paper: ExamPaper; attempt: ExamAttempt } | null>(null);

  const create = async () => {
    setBusy(true);
    try {
      const res = await generateExam(ai, contentSources, {
        lang: workspace!.lang,
        level: workspace!.level,
        durationMin: duration,
        subject: subject?.name || workspace!.title,
        parts,
        pastExam: usePast && pastExams.length ? pastExams.map((p) => p.pages.map((x) => x.text).join('\n')).join('\n---\n') : undefined,
      });
      const paper: ExamPaper = { id: uid('exam'), workspaceId: workspace!.id, title: res.title, durationMin: duration, total: 20, instructions: res.instructions, questions: res.questions, createdAt: Date.now() };
      upsert('exams', paper);
      ui.toast('موضوع الامتحان جاهز', { description: `${paper.questions.length} أسئلة · ${duration} دقيقة · على 20` });
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy(false);
    }
  };

  if (running)
    return (
      <ExamRunner
        paper={running}
        onFinish={(attempt) => {
          setRunning(null);
          setReview({ paper: running, attempt });
        }}
        onCancel={() => setRunning(null)}
      />
    );
  if (review) return <ExamReview paper={review.paper} attempt={review.attempt} onBack={() => setReview(null)} onRef={openRef} />;
  if (busy) return <Working label="إعداد موضوع الامتحان…" detail="أسئلة، إجابات نموذجية، وسلم تنقيط مجموعه 20 نقطة" />;

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
      <aside className={cx(card, 'h-fit p-4 sm:p-5')}>
        <h2 className="mb-1 font-serif text-[1.2rem] font-bold">امتحان سداسي تجريبي</h2>
        <p className="mb-4 text-[0.78rem] leading-relaxed text-zinc-500">محاكاة واقعية لامتحانات الجامعة الجزائرية: علامة على 20، توقيت صارم مع تسليم تلقائي، وتصحيح مفصل بسلم تنقيط.</p>
        <label className={label} htmlFor="edur">المدة</label>
        <select id="edur" className={input} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          {[30, 45, 60, 90, 120, 180].map((n) => <option key={n} value={n}>{n >= 60 ? `${n / 60} ساعة${n % 60 ? ' ونصف' : ''}` : `${n} دقيقة`}</option>)}
        </select>
        <div className={cx(label, 'mt-4')}>أجزاء الموضوع</div>
        <div className="flex flex-col gap-1.5">
          {(
            [
              ['theory', 'أسئلة نظرية (الدرس)'],
              ['practice', 'تمرين تطبيقي'],
              ['calc', 'تمرين حسابي / محاسبي'],
              ['essay', 'سؤال مقالي تحليلي'],
              ['case', 'دراسة حالة'],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[0.82rem] font-semibold hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
              <input type="checkbox" className="size-4 accent-zinc-900 dark:accent-white" checked={parts[k]} onChange={(e) => setParts({ ...parts, [k]: e.target.checked })} />
              {l}
            </label>
          ))}
        </div>
        {pastExams.length > 0 ? (
          <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[0.8rem] font-semibold">
            <input type="checkbox" className="size-4 accent-zinc-900 dark:accent-white" checked={usePast} onChange={(e) => setUsePast(e.target.checked)} />
            محاكاة بنية الامتحانات السابقة ({pastExams.length})
          </label>
        ) : (
          <p className="mt-3 text-[0.72rem] text-zinc-500">نصيحة: ارفع امتحانات سابقة للمقياس من تبويب المصادر ← «امتحان سابق» ليحاكي الموضوع بنيتها.</p>
        )}
        <Button variant="primary" block className="mt-5" icon={<Sparkles className="size-4" />} onClick={create} disabled={!Object.values(parts).some(Boolean)}>
          إعداد موضوع جديد
        </Button>
        <p className="mt-3 text-[0.68rem] leading-relaxed text-zinc-500">{DISCLAIMER}</p>
      </aside>

      <section className="flex flex-col gap-3">
        {exams.length ? (
          exams.map((p) => {
            const atts = examAttempts.filter((a) => a.examId === p.id).sort((a, b) => b.finishedAt - a.finishedAt);
            return (
              <div key={p.id} className={cx(card, 'p-4')}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-black/5 dark:bg-white/10"><GraduationCap className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[0.9rem] font-bold">{p.title}</div>
                    <div className="text-[0.72rem] text-zinc-500">{p.questions.length} أسئلة · {p.durationMin} د · {relTime(p.createdAt)}</div>
                  </div>
                  <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => printMarkdown(p.title, [p.instructions, ...p.questions.map((q, i) => `## السؤال ${i + 1} (${q.points} ن)\n${q.prompt}${q.options ? '\n' + q.options.map((o) => `- ${o}`).join('\n') : ''}`)].join('\n\n'), workspace!.lang)}>طباعة</Button>
                  <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} onClick={() => setRunning(p)}>ابدأ</Button>
                  <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} aria-label="حذف" onClick={async () => { if (await ui.confirm({ title: 'حذف الموضوع ومحاولاته؟', confirmLabel: 'حذف', tone: 'danger' })) { remove('examAttempts', atts.map((a) => a.id)); remove('exams', p.id); } }} />
                </div>
                {atts.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-black/5 dark:border-white/5 pt-3">
                    {atts.map((a) => (
                      <button key={a.id} type="button" onClick={() => setReview({ paper: p, attempt: a })} className="cursor-pointer">
                        <Pill tone={a.score >= 10 ? 'ok' : 'bad'}>{a.score.toFixed(2)}/20 · {relTime(a.finishedAt)}{a.autoSubmitted ? ' · تلقائي' : ''}</Pill>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <Empty icon={<FileCheck2 />} title="لا مواضيع امتحان بعد" desc="أعِدّ موضوعاً تجريبياً من مصادر الدرس ثم اجتزه في ظروف حقيقية: توقيت، دون مساعدة، ثم تصحيح مفصل." />
        )}
      </section>
    </div>
  );
}

export function ExamRunner({ paper, onFinish, onCancel }: { paper: ExamPaper; onFinish: (a: ExamAttempt) => void; onCancel: () => void }) {
  const { ai, aiFail, upsert, log, recordMistake, workspace } = useStudy();
  const ui = useUI();
  const key = `bahtak_exam_progress_${paper.id}`;
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') as { answers: Record<string, unknown>; startedAt: number } | null;
    } catch {
      return null;
    }
  })();
  const [answers, setAnswers] = useState<Record<string, unknown>>(saved?.answers || {});
  const startedAt = useRef(saved?.startedAt || Date.now());
  const [now, setNow] = useState(Date.now());
  const [grading, setGrading] = useState(false);
  const submitted = useRef(false);
  const left = Math.max(0, paper.durationMin * 60 - Math.floor((now - startedAt.current) / 1000));
  const lang = workspace!.lang;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // حفظ تلقائي للإجابات: لا يضيع شيء عند إغلاق الصفحة بالخطأ
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify({ answers, startedAt: startedAt.current }));
  }, [answers, key]);

  const submit = async (auto: boolean) => {
    if (submitted.current) return;
    submitted.current = true;
    setGrading(true);
    const results: ExamAttempt['results'] = {};
    const open = paper.questions.filter((q) => gradeObjective(q, answers[q.id]) == null);
    paper.questions.forEach((q) => {
      const r = gradeObjective(q, answers[q.id]);
      if (r != null) results[q.id] = { score: Math.round(r * (q.points || 1) * 4) / 4, max: q.points || 1, feedback: '' };
    });
    try {
      const graded = await gradeOpen(ai, open.map((q) => ({ q, answer: String(answers[q.id] || '') })), lang);
      open.forEach((q, i) => {
        results[q.id] = { score: Math.round(graded[i].score * (q.points || 1) * 4) / 4, max: q.points || 1, feedback: [graded[i].feedback, graded[i].missing.length ? `ناقص: ${graded[i].missing.join('، ')}` : ''].filter(Boolean).join('\n') };
      });
    } catch (e) {
      aiFail(e);
      open.forEach((q) => (results[q.id] = { score: 0, max: q.points || 1, feedback: 'تعذر التصحيح الآلي (تحقق من الاتصال/المفتاح). قارن إجابتك بالإجابة النموذجية.' }));
    }
    const score = Math.round(Object.values(results).reduce((s, r) => s + r.score, 0) * 100) / 100;
    const attempt: ExamAttempt = { id: uid('ea'), examId: paper.id, workspaceId: paper.workspaceId, answers, results, score, total: 20, autoSubmitted: auto, startedAt: startedAt.current, finishedAt: Date.now() };
    upsert('examAttempts', attempt);
    paper.questions.forEach((q) => {
      const r = results[q.id];
      const ratio = r.max ? r.score / r.max : 0;
      log({ workspaceId: paper.workspaceId, kind: 'exam', concept: q.concept, correct: ratio });
      if (ratio < 0.5) recordMistake(paper.workspaceId, q, rawAnswer(answers[q.id]));
    });
    localStorage.removeItem(key);
    setGrading(false);
    onFinish(attempt);
  };

  useEffect(() => {
    if (left === 0) submit(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  if (grading) return <Working label="تصحيح ورقة الامتحان…" detail="وفق سلم التنقيط لكل سؤال، مع علامات جزئية" />;
  const dir = isRtl(lang) ? 'rtl' : 'ltr';
  const mm = Math.floor(left / 60);

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl">
      <div className="sticky top-12 z-10 mb-4 flex items-center gap-3 rounded-2xl border border-black/10 dark:border-white/10 bg-white/95 dark:bg-zinc-900/95 px-4 py-2.5 shadow-card backdrop-blur">
        <span className={cx('flex items-center gap-1.5 text-[1rem] font-bold tabular-nums', left < 300 && 'text-red-600 dark:text-red-400')}>
          <Clock className="size-4" /> {Math.floor(mm / 60) ? `${Math.floor(mm / 60)}:` : ''}{String(mm % 60).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
        </span>
        <span className="min-w-0 flex-1 truncate text-[0.8rem] text-zinc-500">{paper.title}</span>
        <Button size="sm" variant="ghost" onClick={async () => { if (await ui.confirm({ title: 'الخروج من الامتحان؟', message: 'إجاباتك محفوظة ويمكنك المتابعة لاحقاً، لكن الوقت يستمر بالعد.' })) onCancel(); }}>خروج</Button>
        <Button size="sm" variant="primary" onClick={async () => { if (await ui.confirm({ title: 'تسليم الورقة؟', message: 'لن تستطيع تعديل الإجابات بعد التسليم.', confirmLabel: 'تسليم' })) submit(false); }}>تسليم</Button>
      </div>
      {left < 300 && left > 0 && <div className="mb-3"><Notice tone="warn">بقيت أقل من 5 دقائق. ستُسلَّم الورقة تلقائياً عند انتهاء الوقت.</Notice></div>}
      <div className={cx(card, 'p-5 sm:p-7')} dir={dir}>
        <h2 className="text-center font-serif text-[1.3rem] font-bold">{paper.title}</h2>
        <p className="mt-1 text-center text-[0.78rem] text-zinc-500">المدة: {paper.durationMin} دقيقة · العلامة على 20</p>
        {paper.instructions && <Markdown text={paper.instructions} className="mt-3 text-[0.84rem]" />}
        <div className="mt-5 flex flex-col gap-7">
          {paper.questions.map((q, i) => (
            <div key={q.id}>
              <div className="mb-2 flex items-center gap-2 text-[0.84rem] font-bold">
                <span>السؤال {i + 1}</span>
                <Pill tone="solid">{q.points} ن</Pill>
                <Pill>{QTYPE_LABEL[q.type]}</Pill>
              </div>
              <Markdown text={q.prompt.replace(/_{3,}/g, ' ______ ')} className="mb-3 font-semibold" />
              <AnswerInput q={q} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} locked={false} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ExamReview({ paper, attempt, onBack, onRef }: { paper: ExamPaper; attempt: ExamAttempt; onBack: () => void; onRef: (r: string) => void }) {
  const { workspace } = useStudy();
  const dir = isRtl(workspace!.lang) ? 'rtl' : 'ltr';
  const pass = attempt.score >= 10;
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl animate-rise">
      <div className={cx(card, 'p-6 text-center')}>
        <div className="text-[0.8rem] font-semibold text-zinc-500">{paper.title}</div>
        <div className="my-2 font-serif text-[3.2rem] leading-none font-bold tabular-nums">
          {attempt.score.toFixed(2)}<span className="text-[1.4rem] text-zinc-400">/20</span>
        </div>
        <Pill tone={pass ? 'ok' : 'bad'}>{pass ? 'فوق المعدل' : 'تحت المعدل'}</Pill>
        {attempt.autoSubmitted && <p className="mt-2 text-[0.76rem] text-zinc-500">سُلّمت الورقة تلقائياً عند انتهاء الوقت.</p>}
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-500/[0.07] px-3 py-2 text-start text-[0.74rem] text-amber-900 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {DISCLAIMER}
        </div>
        <Button className="mt-4" variant="primary" onClick={onBack}>العودة</Button>
      </div>
      <div className="mt-5 flex flex-col gap-3">
        {paper.questions.map((q, i) => {
          const r = attempt.results[q.id];
          return (
            <div key={q.id} className={cx(card, 'p-4')} dir={dir}>
              <div className="mb-2 flex items-center gap-2 text-[0.82rem] font-bold">
                <span>السؤال {i + 1}</span>
                <Pill tone={r && r.score / r.max >= 0.5 ? 'ok' : 'bad'}>{r?.score ?? 0} / {q.points}</Pill>
              </div>
              <Markdown text={q.prompt} className="font-semibold" />
              {attempt.answers[q.id] != null && typeof attempt.answers[q.id] === 'string' && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-black/[0.03] dark:bg-white/[0.04] px-3 py-2 text-[0.84rem]" dir="auto">{String(attempt.answers[q.id])}</p>}
              {r && <Feedback q={q} r={{ score: r.score, max: r.max, feedback: r.feedback }} given={attempt.answers[q.id]} onRef={onRef} dir={dir} />}
              {q.model && (
                <details className="mt-2 text-[0.84rem]" open={!!r && r.score / r.max < 0.5}>
                  <summary className="cursor-pointer font-bold">الإجابة النموذجية وسلم التنقيط</summary>
                  <Markdown text={q.model} className="mt-1 text-[0.84rem]" />
                  {q.rubric && <ul className="mt-1 list-disc ps-5 text-[0.8rem] text-zinc-600 dark:text-zinc-400">{q.rubric.map((x, k) => <li key={k}>{x}</li>)}</ul>}
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
