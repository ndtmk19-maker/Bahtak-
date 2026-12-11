import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useStudy } from '../StudyContext';
import { previewIntervals, review } from '../lib/srs';
import type { Card, Rating } from '../types';
import { card as cardCls, cx, Markdown, Pill } from './ui';

const RATINGS: { g: Rating; label: string; key: string; cls: string }[] = [
  { g: 1, label: 'مجدداً', key: '1', cls: 'border-red-500/40 hover:bg-red-500/10 text-red-700 dark:text-red-300' },
  { g: 2, label: 'صعب', key: '2', cls: 'border-amber-500/40 hover:bg-amber-500/10 text-amber-800 dark:text-amber-300' },
  { g: 3, label: 'جيد', key: '3', cls: 'border-emerald-500/40 hover:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' },
  { g: 4, label: 'سهل', key: '4', cls: 'border-sky-500/40 hover:bg-sky-500/10 text-sky-800 dark:text-sky-300' },
];

export function clozeFront(t: string) {
  return t.replace(/\{\{(.+?)\}\}/g, '［ … ］');
}
export function clozeBack(t: string) {
  return t.replace(/\{\{(.+?)\}\}/g, '**$1**');
}

export function CardReviewer({ queue, onDone }: { queue: Card[]; onDone: () => void }) {
  const { upsert, log } = useStudy();
  const [items, setItems] = useState<Card[]>(queue);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [stats, setStats] = useState<Record<Rating, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const shownAt = useRef(Date.now());
  const cur = items[0];
  const intervals = useMemo(() => (cur ? previewIntervals(cur) : null), [cur]);

  const rate = useCallback(
    (g: Rating) => {
      if (!cur || !flipped) return;
      const next = review(cur, g);
      upsert('cards', next);
      log({ workspaceId: cur.workspaceId, kind: 'review', concept: cur.concept, correct: g === 1 ? 0 : g === 2 ? 0.6 : 1, ms: Math.min(Date.now() - shownAt.current, 120_000) });
      setStats((s) => ({ ...s, [g]: s[g] + 1 }));
      setDone((d) => d + 1);
      // البطاقات المستحقة خلال 20 دقيقة تعود إلى آخر الطابور في نفس الجلسة
      setItems((arr) => {
        const rest = arr.slice(1);
        return next.due - Date.now() < 20 * 60_000 ? [...rest, next] : rest;
      });
      setFlipped(false);
      shownAt.current = Date.now();
    },
    [cur, flipped, upsert, log],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped(true);
      } else if (['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) as Rating);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rate]);

  if (!cur)
    return (
      <div className={cx(cardCls, 'mx-auto max-w-xl p-8 text-center animate-rise')}>
        <span className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-emerald-500/10 text-emerald-600"><Check className="size-6" /></span>
        <h2 className="text-[1.1rem] font-bold">انتهت جلسة المراجعة</h2>
        <p className="mt-1 text-[0.84rem] text-zinc-500">راجعت {done} بطاقة — مجدداً {stats[1]} · صعب {stats[2]} · جيد {stats[3]} · سهل {stats[4]}</p>
        <p className="mt-1 text-[0.76rem] text-zinc-500">جُدولت المراجعات القادمة حسب ذاكرتك لكل بطاقة (FSRS، هدف احتفاظ 90%).</p>
        <Button variant="primary" className="mt-5" onClick={onDone}>تم</Button>
      </div>
    );

  const front = cur.kind === 'cloze' ? clozeFront(cur.front) : cur.front;
  const back = cur.kind === 'cloze' ? clozeBack(cur.front) : cur.back;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center justify-between text-[0.76rem] font-semibold text-zinc-500">
        <span>متبقٍ {items.length} · أنجزت {done}</span>
        <span className="flex gap-1.5">
          <Pill>{cur.state === 'new' ? 'جديدة' : cur.state === 'review' ? 'مراجعة' : 'قيد التعلم'}</Pill>
          {cur.origin === 'ai' && <Pill tone="ai"><Sparkles className="size-3" /> مكمّلة</Pill>}
        </span>
      </div>
      <button
        type="button"
        onClick={() => setFlipped(true)}
        aria-label={flipped ? 'الإجابة ظاهرة' : 'اضغط لإظهار الإجابة'}
        className={cx(cardCls, 'flex min-h-72 w-full flex-col items-center justify-center gap-4 px-6 py-8 text-center transition cursor-pointer hover:border-black/25 dark:hover:border-white/25')}
      >
        <div className="text-[0.7rem] font-bold tracking-wide text-zinc-400">{cur.concept}</div>
        {cur.imageDataUrl && <img src={cur.imageDataUrl} alt="" className="max-h-44 rounded-xl object-contain" />}
        <Markdown text={front} dir="auto" className="text-[1.15rem] font-semibold leading-relaxed" />
        {flipped ? (
          <div className="w-full animate-rise border-t border-black/10 dark:border-white/10 pt-4">
            <Markdown text={back} dir="auto" className="text-[1rem] leading-relaxed" />
            {cur.ref && <div className="mt-2 font-mono text-[0.68rem] text-zinc-400" dir="ltr">{cur.ref}</div>}
          </div>
        ) : (
          <span className="text-[0.74rem] text-zinc-400">استرجع الإجابة في ذهنك أولاً، ثم اضغط أو استعمل مفتاح المسافة</span>
        )}
      </button>
      {flipped ? (
        <div className="mt-3 grid grid-cols-4 gap-2">
          {RATINGS.map((r) => (
            <button key={r.g} type="button" onClick={() => rate(r.g)} className={cx('flex flex-col items-center rounded-xl border bg-white dark:bg-zinc-900 py-2.5 font-bold transition cursor-pointer', r.cls)}>
              <span className="text-[0.86rem]">{r.label}</span>
              <span className="text-[0.66rem] font-semibold opacity-75 tabular-nums">{intervals?.[r.g]} · {r.key}</span>
            </button>
          ))}
        </div>
      ) : (
        <Button variant="primary" block size="lg" className="mt-3" icon={<RotateCcw className="size-4" />} onClick={() => setFlipped(true)}>
          إظهار الإجابة
        </Button>
      )}
    </div>
  );
}
