import { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { conceptMastery, readiness } from '../../lib/mastery';
import { MasteryMap } from '../../components/MasteryMap';
import { card, cx, Empty, Notice, Ring, SectionTitle } from '../../components/ui';

export default function ProgressTab() {
  const { workspace, store, setTab } = useStudy();
  const { activity, cards, attempts, examAttempts } = useWorkspaceData(workspace!.id);
  const cm = useMemo(() => conceptMastery(activity, cards), [activity, cards]);
  const r = useMemo(() => readiness(store, [workspace!.id]), [store, workspace]);
  const trend = [...attempts].sort((a, b) => a.finishedAt - b.finishedAt).slice(-12);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className={cx(card, 'flex items-center gap-3 p-4 sm:col-span-2')}>
          <Ring value={r.score} size={72} stroke={7} label="الجاهزية" />
          <div>
            <div className="text-[0.95rem] font-bold">جاهزية الدرس</div>
            <p className="text-[0.74rem] leading-relaxed text-zinc-500">= متوسط إتقان المفاهيم الممارَسة × تغطية المفاهيم. مبنية على {r.basis}.</p>
          </div>
        </div>
        <div className={cx(card, 'p-4')}>
          <div className="text-[0.72rem] text-zinc-500">تغطية المفاهيم</div>
          <div className="text-[1.5rem] font-bold tabular-nums">{Math.round(r.coverage * 100)}%</div>
        </div>
        <div className={cx(card, 'p-4')}>
          <div className="text-[0.72rem] text-zinc-500">احتفاظ البطاقات</div>
          <div className="text-[1.5rem] font-bold tabular-nums">{r.retention == null ? '—' : `${Math.round(r.retention * 100)}%`}</div>
        </div>
      </div>

      {trend.length > 1 && (
        <section>
          <SectionTitle>تطور نتائج الاختبارات</SectionTitle>
          <div className={cx(card, 'flex h-36 items-end gap-2 px-4 pt-4 pb-3')} role="img" aria-label="نتائج آخر الاختبارات">
            {trend.map((a) => {
              const p = a.score / Math.max(1, a.max);
              return (
                <div key={a.id} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[0.62rem] tabular-nums text-zinc-500">{Math.round(p * 100)}</span>
                  <div className={cx('w-full max-w-8 rounded-t-md', p >= 0.7 ? 'bg-emerald-500/70' : p >= 0.5 ? 'bg-amber-500/70' : 'bg-red-500/60')} style={{ height: `${Math.max(4, p * 90)}px` }} />
                </div>
              );
            })}
          </div>
        </section>
      )}
      {examAttempts.length > 0 && <Notice>أفضل علامة في الامتحانات التجريبية: {Math.max(...examAttempts.map((e) => e.score)).toFixed(2)}/20 (تقدير للتدريب).</Notice>}

      <section>
        <SectionTitle>خريطة الإتقان</SectionTitle>
        {cm.length ? (
          <MasteryMap items={cm} onPick={() => setTab('teach')} />
        ) : (
          <Empty icon={<TrendingUp />} title="لا بيانات إتقان بعد" desc="أجب على اختبارات أو راجع بطاقات أو اشرح مفاهيم؛ سيُبنى تقييم كل مفهوم من نتائجك الفعلية." />
        )}
        {r.unseen > 0 && <p className="mt-3 text-[0.74rem] text-zinc-500">{r.unseen} مفهوماً في بطاقاتك وأسئلتك لم تتدرب عليه بعد.</p>}
      </section>
    </div>
  );
}
