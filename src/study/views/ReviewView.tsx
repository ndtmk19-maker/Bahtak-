import { useMemo, useState } from 'react';
import { Layers, Play } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useStudy } from '../StudyContext';
import { dueQueue } from '../lib/srs';
import type { Card } from '../types';
import { CardReviewer } from '../components/CardReviewer';
import { card, cx, Empty, PageHeader } from '../components/ui';

export default function ReviewView() {
  const { store, go } = useStudy();
  const [queue, setQueue] = useState<Card[] | null>(null);
  const groups = useMemo(() => {
    return store.subjects
      .map((s) => {
        const ws = new Set(store.workspaces.filter((w) => w.subjectId === s.id).map((w) => w.id));
        const cards = store.cards.filter((c) => ws.has(c.workspaceId));
        return { s, cards, due: dueQueue(cards, Date.now(), 15) };
      })
      .filter((g) => g.cards.length);
  }, [store]);
  const all = useMemo(() => dueQueue(store.cards, Date.now(), 30), [store.cards]);

  if (queue) return <CardReviewer queue={queue} onDone={() => setQueue(null)} />;

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="تكرار متباعد · FSRS" title="مراجعة اليوم" desc="البطاقات التي تقترب من نقطة النسيان أولاً، ثم بطاقات جديدة بحد معقول يومياً. 15–20 دقيقة يومياً أنفع من ساعات قبل الامتحان." />
      {!store.cards.length ? (
        <Empty icon={<Layers />} title="لا بطاقات بعد" desc="افتح أي درس ← البطاقات، ثم ولّدها أو استخرج التعاريف أو أنشئها يدوياً." action={<Button onClick={() => go('library')}>دروسي</Button>} />
      ) : (
        <>
          <div className={cx(card, 'mb-5 flex flex-wrap items-center gap-4 p-5')}>
            <div className="font-serif text-[2.6rem] leading-none font-bold tabular-nums">{all.length}</div>
            <div className="flex-1 text-[0.84rem] text-zinc-500">بطاقة في طابور اليوم عبر كل المواد</div>
            <Button variant="primary" size="lg" icon={<Play className="size-4" />} disabled={!all.length} onClick={() => setQueue(all)}>مراجعة الكل</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map(({ s, cards, due }) => (
              <div key={s.id} className={cx(card, 'p-4')}>
                <div className="text-[0.92rem] font-bold">{s.name}</div>
                <div className="mt-0.5 text-[0.74rem] text-zinc-500">{due.length} اليوم · {cards.length} بطاقة إجمالاً</div>
                <Button size="sm" className="mt-3" variant="primary" disabled={!due.length} onClick={() => setQueue(due)}>مراجعة</Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
