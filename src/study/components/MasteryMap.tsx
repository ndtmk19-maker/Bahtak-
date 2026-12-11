import type { ConceptMastery } from '../lib/mastery';
import { LEVEL_LABEL } from '../lib/mastery';
import { cx, relTime } from './ui';

const LEVEL_STYLE = {
  mastered: 'border-emerald-500/40 bg-emerald-500/[0.08]',
  partial: 'border-amber-500/40 bg-amber-500/[0.08]',
  practice: 'border-red-500/40 bg-red-500/[0.07]',
  unseen: 'border-black/10 dark:border-white/10',
};

/** شبكة المفاهيم ملونة حسب مستوى الإتقان المحسوب من النشاط */
export function MasteryMap({ items, onPick }: { items: ConceptMastery[]; onPick?: (c: string) => void }) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-3 text-[0.7rem] font-semibold text-zinc-500">
        {(['mastered', 'partial', 'practice'] as const).map((l) => (
          <span key={l} className="flex items-center gap-1.5"><span className={cx('size-3 rounded border', LEVEL_STYLE[l])} />{LEVEL_LABEL[l]} ({items.filter((i) => i.level === l).length})</span>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((c) => (
          <button key={c.concept} type="button" onClick={() => onPick?.(c.concept)} className={cx('rounded-xl border px-3 py-2.5 text-start transition', LEVEL_STYLE[c.level], onPick && 'cursor-pointer hover:brightness-95')}>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[0.82rem] font-bold" dir="auto">{c.concept}</span>
              <span className="text-[0.76rem] font-bold tabular-nums">{Math.round(c.score * 100)}%</span>
            </div>
            <div className="mt-0.5 text-[0.66rem] text-zinc-500">
              {LEVEL_LABEL[c.level]} · {c.evidence} مشاهدة{c.avgMs ? ` · ${Math.round(c.avgMs / 1000)}ث للإجابة` : ''} · {c.lastAt ? relTime(c.lastAt) : ''}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
