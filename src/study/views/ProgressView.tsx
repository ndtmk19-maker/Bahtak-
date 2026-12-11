import { useMemo } from 'react';
import { Award, Flame, Lock, Zap } from 'lucide-react';
import { Switch } from '../../components/ui/Controls';
import { useStudy } from '../StudyContext';
import { achievements, activeDays, levelOf, minutesOn, streak, xpOf } from '../lib/gamify';
import { conceptMastery } from '../lib/mastery';
import { todayISO } from '../lib/db';
import { MasteryMap } from '../components/MasteryMap';
import { Bar, card, cx, input, label, PageHeader, SectionTitle } from '../components/ui';

export default function ProgressView() {
  const { store, prefs, setPrefs } = useStudy();
  const xp = xpOf(store.activity);
  const lvl = levelOf(xp);
  const s = streak(store.activity);
  const ach = achievements(store);
  const days = activeDays(store.activity);
  const cm = useMemo(() => conceptMastery(store.activity, store.cards), [store.activity, store.cards]);
  const weeks = 12;
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (weeks * 7 - 1 - i));
    const iso = todayISO(d);
    return { iso, min: minutesOn(store.activity, iso), active: days.has(iso) };
  });
  const answers = store.activity.filter((a) => a.kind === 'answer');
  const acc = answers.length ? answers.reduce((x, a) => x + (a.correct || 0), 0) / answers.length : null;
  const bestDay = cells.reduce((m, c) => Math.max(m, c.min), 0);
  const bestExam = store.examAttempts.reduce((m, e) => Math.max(m, e.score), 0);

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="محسوب من نشاطك فقط — بلا ترتيب تنافسي" title="تقدمي وإنجازاتي" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {prefs.gamification && (
          <div className={cx(card, 'p-4')}>
            <div className="flex items-center gap-1.5 text-[0.74rem] font-semibold text-zinc-500"><Zap className="size-4" /> المستوى {lvl.level}</div>
            <div className="mt-1 text-[1.5rem] font-bold tabular-nums">{xp} نقطة</div>
            <Bar value={lvl.into / lvl.need} className="mt-2" />
            <div className="mt-1 text-[0.66rem] text-zinc-500">{lvl.need - lvl.into} نقطة للمستوى التالي</div>
          </div>
        )}
        <div className={cx(card, 'p-4')}>
          <div className="flex items-center gap-1.5 text-[0.74rem] font-semibold text-zinc-500"><Flame className="size-4" /> السلسلة</div>
          <div className="mt-1 text-[1.5rem] font-bold tabular-nums">{s.current} يوم</div>
          <div className="text-[0.7rem] text-zinc-500">الرقم القياسي: {s.best} يوم</div>
        </div>
        <div className={cx(card, 'p-4')}>
          <div className="text-[0.74rem] font-semibold text-zinc-500">دقة الإجابات</div>
          <div className="mt-1 text-[1.5rem] font-bold tabular-nums">{acc == null ? '—' : `${Math.round(acc * 100)}%`}</div>
          <div className="text-[0.7rem] text-zinc-500">على {answers.length} إجابة</div>
        </div>
        <div className={cx(card, 'p-4')}>
          <div className="text-[0.74rem] font-semibold text-zinc-500">أرقامك القياسية</div>
          <div className="mt-1 text-[0.82rem] leading-relaxed">أطول يوم دراسة: <b>{bestDay} د</b><br />أفضل امتحان تجريبي: <b>{bestExam ? `${bestExam.toFixed(2)}/20` : '—'}</b></div>
        </div>
      </div>

      <section className="mt-6">
        <SectionTitle>آخر 12 أسبوعاً</SectionTitle>
        <div className={cx(card, 'overflow-x-auto p-4')}>
          <div className="grid w-max grid-flow-col grid-rows-7 gap-1" role="img" aria-label="خريطة أيام الدراسة">
            {cells.map((c) => (
              <span key={c.iso} title={`${c.iso}: ${c.min} د`} className={cx('size-3.5 rounded-[3px]', !c.active ? 'bg-black/[0.06] dark:bg-white/[0.07]' : c.min >= prefs.dailyGoalMin ? 'bg-zinc-900 dark:bg-white' : c.min >= prefs.dailyGoalMin / 2 ? 'bg-zinc-500' : 'bg-zinc-300 dark:bg-zinc-600')} />
            ))}
          </div>
        </div>
      </section>

      {prefs.gamification && (
        <section className="mt-6">
          <SectionTitle>الإنجازات</SectionTitle>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ach.map((a) => (
              <div key={a.id} className={cx(card, 'flex items-center gap-3 p-3.5', !a.done && 'opacity-75')}>
                <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', a.done ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'bg-black/5 dark:bg-white/10 text-zinc-400')}>{a.done ? <Award className="size-5" /> : <Lock className="size-4" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[0.84rem] font-bold">{a.title}</div>
                  <div className="text-[0.7rem] text-zinc-500">{a.desc}</div>
                  {!a.done && <Bar value={a.progress} className="mt-1.5" />}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {cm.length > 0 && (
        <section className="mt-6">
          <SectionTitle>إتقان المفاهيم (كل المواد)</SectionTitle>
          <MasteryMap items={cm.slice(0, 60)} />
        </section>
      )}

      <section className="mt-6">
        <SectionTitle>الإعدادات</SectionTitle>
        <div className={cx(card, 'grid gap-4 p-4 sm:grid-cols-2')}>
          <label className="flex items-center justify-between gap-3 text-[0.84rem] font-semibold">
            التحفيز (نقاط، مستويات، إنجازات)
            <Switch checked={prefs.gamification} onChange={(v) => setPrefs({ gamification: v })} label="التحفيز" />
          </label>
          <div>
            <label className={label} htmlFor="goal">هدف الدراسة اليومي: {prefs.dailyGoalMin} دقيقة</label>
            <input id="goal" type="range" min={15} max={300} step={15} className="w-full accent-zinc-900 dark:accent-white" value={prefs.dailyGoalMin} onChange={(e) => setPrefs({ dailyGoalMin: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label} htmlFor="plang">اللغة الافتراضية للدروس الجديدة</label>
            <select id="plang" className={input} value={prefs.defaultLang} onChange={(e) => setPrefs({ defaultLang: e.target.value as typeof prefs.defaultLang })}>
              <option value="ar">العربية</option>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="plevel">مستواك الدراسي</label>
            <input id="plevel" className={input} value={prefs.level} onChange={(e) => setPrefs({ level: e.target.value })} />
          </div>
        </div>
      </section>
    </div>
  );
}
