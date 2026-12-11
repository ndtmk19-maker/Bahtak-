import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Clock, Flag, RotateCcw, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useStudy } from '../StudyContext';
import { gradeObjective, gradeOpen, OBJECTIVE, QTYPE_LABEL, DIFF_LABEL } from '../lib/generators';
import { uid } from '../lib/db';
import type { Lang, Question, QuizMode, QuizSet } from '../types';
import { card, cx, input, isRtl, Markdown, Notice, Pill, Working } from './ui';

// ترتيب عرض ثابت لكل سؤال (خلط حتمي حسب المعرّف) حتى لا يتغير عند إعادة الرسم
function seeded(id: string, n: number) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) >>> 0;
    const j = h % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

type Result = { score: number; max: number; feedback?: string; missing?: string[] };

export function QuizPlayer({ quiz, workspaceIdOf, onExit, onRef, lang }: { quiz: QuizSet; workspaceIdOf?: (q: Question) => string; onExit: () => void; onRef?: (r: string) => void; lang: Lang }) {
  const { ai, aiFail, log, recordMistake, resolveConcept, upsert } = useStudy();
  const immediate = quiz.mode !== 'exam';
  const perQuestionSec = quiz.mode === 'speed' ? 25 : 0;
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [results, setResults] = useState<Record<string, Result>>({});
  const [checking, setChecking] = useState(false);
  const [finished, setFinished] = useState(false);
  const [grading, setGrading] = useState(false);
  const startedAt = useRef(Date.now());
  const qStart = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  const q = quiz.questions[i];
  const wsOf = (x: Question) => workspaceIdOf?.(x) || quiz.workspaceId;

  useEffect(() => {
    if (finished || (!quiz.timeLimitSec && !perQuestionSec)) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [finished, quiz.timeLimitSec, perQuestionSec]);

  const totalLeft = quiz.timeLimitSec ? Math.max(0, quiz.timeLimitSec - Math.floor((now - startedAt.current) / 1000)) : null;
  const qLeft = perQuestionSec ? Math.max(0, perQuestionSec - Math.floor((now - qStart.current) / 1000)) : null;

  const record = (x: Question, r: Result, given: unknown) => {
    const ratio = r.max ? r.score / r.max : 0;
    log({ workspaceId: wsOf(x), kind: 'answer', concept: x.concept, correct: ratio, ms: Math.min(Date.now() - qStart.current, 10 * 60_000) });
    if (ratio < 0.6) recordMistake(wsOf(x), x, typeof given === 'string' ? given : JSON.stringify(given ?? ''));
    else if (ratio === 1) resolveConcept(wsOf(x), x.concept);
  };

  const check = async () => {
    if (!q || results[q.id]) return;
    const given = answers[q.id];
    const auto = gradeObjective(q, given);
    if (auto != null) {
      const r = { score: auto, max: 1 };
      setResults((s) => ({ ...s, [q.id]: r }));
      record(q, r, given);
      return;
    }
    setChecking(true);
    try {
      const [g] = await gradeOpen(ai, [{ q, answer: String(given || '') }], lang);
      const r = { score: g.score, max: 1, feedback: g.feedback, missing: g.missing };
      setResults((s) => ({ ...s, [q.id]: r }));
      record(q, r, given);
    } catch (e) {
      aiFail(e);
    } finally {
      setChecking(false);
    }
  };

  const next = () => {
    qStart.current = Date.now();
    if (i < quiz.questions.length - 1) setI(i + 1);
    else finish();
  };

  // انتهاء وقت السؤال في تحدي السرعة: يُحتسب كما هو ثم ينتقل
  useEffect(() => {
    if (qLeft === 0 && q && !results[q.id] && !finished) {
      const given = answers[q.id];
      const auto = gradeObjective(q, given) ?? 0;
      const r = { score: auto, max: 1, feedback: 'انتهى الوقت' };
      setResults((s) => ({ ...s, [q.id]: r }));
      record(q, r, given);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qLeft]);

  const finish = async () => {
    if (finished) return;
    let all = { ...results };
    if (!immediate) {
      setGrading(true);
      const open: { q: Question; answer: string }[] = [];
      for (const x of quiz.questions) {
        const auto = gradeObjective(x, answers[x.id]);
        if (auto != null) all[x.id] = { score: auto, max: 1 };
        else open.push({ q: x, answer: String(answers[x.id] || '') });
      }
      try {
        const graded = await gradeOpen(ai, open, lang);
        open.forEach((o, k) => (all[o.q.id] = { score: graded[k].score, max: 1, feedback: graded[k].feedback, missing: graded[k].missing }));
      } catch (e) {
        if (open.length) aiFail(e);
        open.forEach((o) => (all[o.q.id] = { score: 0, max: 1, feedback: 'تعذر التصحيح الآلي لهذا السؤال؛ قارن إجابتك بالإجابة النموذجية.' }));
      }
      quiz.questions.forEach((x) => record(x, all[x.id], answers[x.id]));
      setGrading(false);
    } else {
      // أسئلة لم يُجب عنها في الوضع الفوري تُحتسب صفراً دون تسجيلها كخطأ مفهوم
      quiz.questions.forEach((x) => {
        if (!all[x.id]) all[x.id] = { score: 0, max: 1, feedback: 'لم يُجب' };
      });
    }
    setResults(all);
    const score = Object.values(all).reduce((s, r) => s + r.score, 0);
    upsert('attempts', {
      id: uid('att'),
      quizId: quiz.id,
      workspaceId: quiz.workspaceId,
      answers,
      results: all,
      score,
      max: quiz.questions.length,
      durationSec: Math.round((Date.now() - startedAt.current) / 1000),
      finishedAt: Date.now(),
    });
    setFinished(true);
  };

  useEffect(() => {
    if (totalLeft === 0 && !finished) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalLeft]);

  if (grading) return <Working label="تصحيح إجاباتك…" detail="الأسئلة الموضوعية تُصحح آلياً، والمفتوحة وفق سلم التنقيط" />;
  if (finished) return <QuizReport quiz={quiz} answers={answers} results={results} onExit={onExit} onRef={onRef} lang={lang} />;
  if (!q) return null;

  const res = results[q.id];
  const answered = answers[q.id] != null && answers[q.id] !== '' && !(Array.isArray(answers[q.id]) && !(answers[q.id] as unknown[]).length);
  const dir = isRtl(lang) ? 'rtl' : 'ltr';

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center gap-3">
        <button type="button" onClick={onExit} className="grid size-9 place-items-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" aria-label="إنهاء">
          <X className="size-4" />
        </button>
        <div className="flex-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10">
            <div className="h-full rounded-full bg-zinc-900 dark:bg-white transition-[width] duration-300" style={{ width: `${((i + (res ? 1 : 0)) / quiz.questions.length) * 100}%` }} />
          </div>
        </div>
        <span className="text-[0.78rem] font-bold tabular-nums">{i + 1}/{quiz.questions.length}</span>
        {(totalLeft != null || qLeft != null) && (
          <span className={cx('flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.76rem] font-bold tabular-nums', (qLeft ?? totalLeft ?? 99) <= 10 ? 'bg-red-500/10 text-red-700 dark:text-red-300' : 'bg-black/5 dark:bg-white/10')}>
            <Clock className="size-3.5" />
            {qLeft != null ? `${qLeft}ث` : `${Math.floor(totalLeft! / 60)}:${String(totalLeft! % 60).padStart(2, '0')}`}
          </span>
        )}
      </div>

      <div className={cx(card, 'p-5 sm:p-7')}>
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Pill>{QTYPE_LABEL[q.type]}</Pill>
          <Pill>{DIFF_LABEL[q.difficulty]}</Pill>
          <Pill>{q.concept}</Pill>
        </div>
        <div dir={dir} className="mb-5 text-[1.05rem] leading-[1.9] font-semibold text-zinc-950 dark:text-white">
          <Markdown text={q.prompt.replace(/_{3,}/g, ' ______ ')} className="text-[1.02rem] font-semibold" />
        </div>
        <div dir={dir}>
          <AnswerInput q={q} value={answers[q.id]} onChange={(v) => !res && setAnswers((a) => ({ ...a, [q.id]: v }))} locked={!!res} result={immediate ? res : undefined} />
        </div>

        {immediate && res && <Feedback q={q} r={res} given={answers[q.id]} onRef={onRef} dir={dir} />}

        <div className="mt-6 flex items-center justify-between gap-2">
          {!immediate && i > 0 ? (
            <Button variant="ghost" onClick={() => setI(i - 1)}>السابق</Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            {immediate && !res ? (
              <>
                <Button variant="ghost" onClick={() => { setResults((s) => ({ ...s, [q.id]: { score: 0, max: 1, feedback: 'تم التخطي' } })); record(q, { score: 0, max: 1 }, '(تخطي)'); }}>لا أعرف</Button>
                <Button variant="primary" onClick={check} loading={checking} disabled={!answered}>تحقق</Button>
              </>
            ) : immediate ? (
              <Button variant="primary" icon={<ArrowLeft className="size-4" />} onClick={next}>{i < quiz.questions.length - 1 ? 'التالي' : 'النتيجة'}</Button>
            ) : i < quiz.questions.length - 1 ? (
              <Button variant="primary" onClick={() => { qStart.current = Date.now(); setI(i + 1); }}>التالي</Button>
            ) : (
              <Button variant="primary" icon={<Flag className="size-4" />} onClick={finish}>تسليم وتصحيح</Button>
            )}
          </div>
        </div>
      </div>
      {!immediate && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="الانتقال بين الأسئلة">
          {quiz.questions.map((x, k) => (
            <button key={x.id} type="button" onClick={() => setI(k)} className={cx('size-8 rounded-lg text-[0.74rem] font-bold tabular-nums cursor-pointer', k === i ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : answers[x.id] != null ? 'bg-black/10 dark:bg-white/15' : 'bg-black/[0.04] dark:bg-white/[0.05] text-zinc-500')}>
              {k + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnswerInput({ q, value, onChange, locked, result }: { q: Question; value: unknown; onChange: (v: unknown) => void; locked: boolean; result?: Result }) {
  const order = useMemo(() => seeded(q.id, q.options?.length || q.pairs?.length || 0), [q.id, q.options?.length, q.pairs?.length]);
  const reveal = !!result;
  // سؤال الترتيب: نعتمد الترتيب المخلوط المعروض كإجابة أولية حتى يمكن تسليمه دون تحريك
  useEffect(() => {
    if (q.type === 'order' && value == null && !locked) onChange(order.map((k) => q.options![k]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);
  const opt = 'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-start text-[0.9rem] leading-relaxed transition';
  if (q.type === 'mcq' || q.type === 'multi') {
    const multi = q.type === 'multi';
    const sel = multi ? new Set((value as number[]) || []) : new Set(value != null ? [value as number] : []);
    return (
      <div className="flex flex-col gap-2" role={multi ? 'group' : 'radiogroup'}>
        {multi && <p className="text-[0.74rem] text-zinc-500">اختر كل الإجابات الصحيحة</p>}
        {order.map((oi, k) => {
          const chosen = sel.has(oi);
          const right = q.answer?.includes(oi);
          return (
            <button
              key={oi}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={chosen}
              disabled={locked}
              onClick={() => {
                if (!multi) return onChange(oi);
                const n = new Set(sel);
                if (n.has(oi)) n.delete(oi);
                else n.add(oi);
                onChange(Array.from(n));
              }}
              className={cx(
                opt,
                !locked && 'cursor-pointer hover:border-black/30 dark:hover:border-white/30',
                reveal && right ? 'border-emerald-500/60 bg-emerald-500/[0.08]' : reveal && chosen ? 'border-red-500/60 bg-red-500/[0.07]' : chosen ? 'border-zinc-900 bg-black/[0.04] dark:border-white dark:bg-white/[0.06]' : 'border-black/10 dark:border-white/10',
              )}
            >
              <span className={cx('grid size-6 shrink-0 place-items-center rounded-full border text-[0.72rem] font-bold', multi && 'rounded-md', chosen ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-black/20 dark:border-white/25')}>
                {reveal && right ? <Check className="size-3.5" /> : ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز'][k]}
              </span>
              <span>{q.options![oi]}</span>
            </button>
          );
        })}
      </div>
    );
  }
  if (q.type === 'tf')
    return (
      <div className="grid grid-cols-2 gap-2" role="radiogroup">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={value === v}
            disabled={locked}
            onClick={() => onChange(v)}
            className={cx(
              opt,
              'justify-center font-bold',
              !locked && 'cursor-pointer hover:border-black/30',
              reveal && q.truth === v ? 'border-emerald-500/60 bg-emerald-500/[0.08]' : reveal && value === v ? 'border-red-500/60 bg-red-500/[0.07]' : value === v ? 'border-zinc-900 bg-black/[0.04] dark:border-white dark:bg-white/[0.06]' : 'border-black/10 dark:border-white/10',
            )}
          >
            {v ? 'صحيح' : 'خطأ'}
          </button>
        ))}
      </div>
    );
  if (q.type === 'fill')
    return <input className={cx(input, 'text-[0.95rem]')} value={(value as string) || ''} onChange={(e) => onChange(e.target.value)} disabled={locked} placeholder="اكتب الكلمة أو العبارة الناقصة" dir="auto" onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur())} />;
  if (q.type === 'match') {
    const m = (value as Record<number, number>) || {};
    return (
      <div className="flex flex-col gap-2">
        {q.pairs!.map((p, li) => {
          const ok = reveal && m[li] === li;
          return (
            <div key={li} className={cx('grid items-center gap-2 rounded-xl border px-3 py-2 sm:grid-cols-[1fr_1.4fr]', reveal ? (ok ? 'border-emerald-500/50' : 'border-red-500/50') : 'border-black/10 dark:border-white/10')}>
              <span className="text-[0.86rem] font-bold">{p[0]}</span>
              <select aria-label={`مطابقة: ${p[0]}`} className={input} value={m[li] ?? ''} disabled={locked} onChange={(e) => onChange({ ...m, [li]: Number(e.target.value) })}>
                <option value="" disabled>اختر…</option>
                {order.map((ri) => (
                  <option key={ri} value={ri}>{q.pairs![ri][1]}</option>
                ))}
              </select>
              {reveal && !ok && <span className="text-[0.74rem] text-emerald-700 dark:text-emerald-300 sm:col-span-2">الصحيح: {p[1]}</span>}
            </div>
          );
        })}
      </div>
    );
  }
  if (q.type === 'order') {
    const list = (value as string[]) || order.map((k) => q.options![k]);
    const move = (k: number, d: number) => {
      const n = [...list];
      [n[k], n[k + d]] = [n[k + d], n[k]];
      onChange(n);
    };
    return (
      <ol className="flex flex-col gap-2">
        {list.map((item, k) => (
          <li key={item} className={cx('flex items-center gap-2 rounded-xl border px-3 py-2', reveal ? (q.options![k] === item ? 'border-emerald-500/50' : 'border-red-500/50') : 'border-black/10 dark:border-white/10')}>
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-black/5 dark:bg-white/10 text-[0.72rem] font-bold">{k + 1}</span>
            <span className="flex-1 text-[0.88rem]">{item}</span>
            {!locked && (
              <>
                <button type="button" aria-label="أعلى" disabled={k === 0} onClick={() => move(k, -1)} className="grid size-7 place-items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"><ArrowUp className="size-3.5" /></button>
                <button type="button" aria-label="أسفل" disabled={k === list.length - 1} onClick={() => move(k, 1)} className="grid size-7 place-items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"><ArrowDown className="size-3.5" /></button>
              </>
            )}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <textarea
      className={cx(input, 'min-h-36 text-[0.92rem] leading-relaxed')}
      value={(value as string) || ''}
      onChange={(e) => onChange(e.target.value)}
      disabled={locked}
      dir="auto"
      placeholder={q.type === 'calc' ? 'اكتب خطوات الحل والنتيجة…' : 'اكتب إجابتك بأسلوبك…'}
    />
  );
}

function correctText(q: Question) {
  if (q.type === 'mcq' || q.type === 'multi') return q.answer!.map((a) => q.options![a]).join(' + ');
  if (q.type === 'tf') return q.truth ? 'صحيح' : 'خطأ';
  if (q.type === 'fill') return q.accepted!.join(' / ');
  if (q.type === 'order') return q.options!.map((o, i) => `${i + 1}. ${o}`).join('  ');
  if (q.type === 'match') return q.pairs!.map((p) => `${p[0]} ← ${p[1]}`).join(' · ');
  return '';
}

export function Feedback({ q, r, given, onRef, dir }: { q: Question; r: Result; given: unknown; onRef?: (ref: string) => void; dir: 'rtl' | 'ltr' }) {
  const ratio = r.max ? r.score / r.max : 0;
  const good = ratio >= 0.999;
  const partial = !good && ratio > 0;
  const whyWrong = (q.type === 'mcq' && typeof given === 'number' && !q.answer?.includes(given) && q.distractorWhy?.[given]) || '';
  return (
    <div className={cx('mt-5 rounded-xl border px-4 py-3.5 animate-rise', good ? 'border-emerald-500/30 bg-emerald-500/[0.06]' : partial ? 'border-amber-500/30 bg-amber-500/[0.06]' : 'border-red-500/30 bg-red-500/[0.05]')} dir={dir}>
      <div className="mb-1.5 flex items-center gap-2 text-[0.88rem] font-bold">
        {good ? <Check className="size-4 text-emerald-600" /> : <X className="size-4 text-red-600" />}
        {good ? 'إجابة صحيحة' : partial ? `إجابة جزئية (${Math.round(ratio * 100)}%)` : 'إجابة غير صحيحة'}
      </div>
      {whyWrong && <p className="mb-1.5 text-[0.84rem] leading-relaxed"><b>لماذا اختيارك خاطئ: </b>{whyWrong}</p>}
      {!good && correctText(q) && <p className="mb-1.5 text-[0.84rem] leading-relaxed"><b>الإجابة الصحيحة: </b>{correctText(q)}</p>}
      {r.feedback && <p className="mb-1.5 text-[0.84rem] leading-relaxed"><b>ملاحظات التصحيح: </b>{r.feedback}</p>}
      {r.missing && r.missing.length > 0 && <p className="mb-1.5 text-[0.82rem]"><b>عناصر ناقصة: </b>{r.missing.join('، ')}</p>}
      {q.model && !good && (
        <details className="mb-1.5 text-[0.84rem]">
          <summary className="cursor-pointer font-bold">الإجابة النموذجية</summary>
          <Markdown text={q.model} className="mt-1 text-[0.84rem]" />
        </details>
      )}
      {q.explanation && <p className="text-[0.84rem] leading-relaxed text-zinc-700 dark:text-zinc-300"><b>الشرح: </b>{q.explanation}</p>}
      {q.ref && onRef && (
        <button type="button" onClick={() => onRef(q.ref!)} className="mt-2 text-[0.76rem] font-bold underline underline-offset-2 cursor-pointer">
          راجع الموضع في الدرس ({q.ref})
        </button>
      )}
    </div>
  );
}

function QuizReport({ quiz, answers, results, onExit, onRef, lang }: { quiz: QuizSet; answers: Record<string, unknown>; results: Record<string, Result>; onExit: () => void; onRef?: (r: string) => void; lang: Lang }) {
  const score = Object.values(results).reduce((s, r) => s + r.score, 0);
  const pct = Math.round((score / quiz.questions.length) * 100);
  const byConcept = new Map<string, { s: number; n: number }>();
  quiz.questions.forEach((x) => {
    const e = byConcept.get(x.concept) || { s: 0, n: 0 };
    e.s += results[x.id]?.score || 0;
    e.n++;
    byConcept.set(x.concept, e);
  });
  const weak = Array.from(byConcept.entries()).filter(([, v]) => v.s / v.n < 0.6);
  return (
    <div className="mx-auto max-w-3xl animate-rise">
      <div className={cx(card, 'p-6 text-center')}>
        <div className="text-[0.8rem] font-semibold text-zinc-500">{quiz.title}</div>
        <div className="my-2 font-serif text-[3rem] leading-none font-bold tabular-nums">{pct}%</div>
        <div className="text-[0.84rem] text-zinc-600 dark:text-zinc-400">{score.toFixed(1)} من {quiz.questions.length} · {quiz.mode === 'exam' ? 'تصحيح مؤجل' : 'تصحيح فوري'}</div>
        {weak.length > 0 && (
          <div className="mt-4">
            <Notice tone="warn">مفاهيم تحتاج مراجعة: {weak.map(([c]) => c).join('، ')} — أضيفت الأسئلة الخاطئة إلى دفتر الأخطاء تلقائياً.</Notice>
          </div>
        )}
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="primary" icon={<RotateCcw className="size-4" />} onClick={onExit}>العودة</Button>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-3">
        {quiz.questions.map((x, k) => (
          <div key={x.id} className={cx(card, 'p-4')}>
            <div className="mb-2 flex items-center gap-2 text-[0.78rem] font-bold text-zinc-500">
              <span>سؤال {k + 1}</span>
              <Pill>{QTYPE_LABEL[x.type]}</Pill>
            </div>
            <Markdown text={x.prompt} className="font-semibold" dir={isRtl(lang) ? 'rtl' : 'ltr'} />
            {!OBJECTIVE.includes(x.type) && answers[x.id] != null && <p className="mt-2 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] px-3 py-2 text-[0.84rem]" dir="auto">{String(answers[x.id])}</p>}
            {results[x.id] && <Feedback q={x} r={results[x.id]} given={answers[x.id]} onRef={onRef} dir={isRtl(lang) ? 'rtl' : 'ltr'} />}
          </div>
        ))}
      </div>
    </div>
  );
}
