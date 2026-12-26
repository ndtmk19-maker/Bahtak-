import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { BookOpen, CalendarDays, ExternalLink, Gauge, Layers, Moon, NotebookPen, Trophy, Wand2 } from 'lucide-react';
import { StudyProvider, useStudy, type StudyView } from './StudyContext';
import { dueQueue } from './lib/srs';
import { cx, Working } from './components/ui';

const Wizard = lazy(() => import('./views/Wizard'));
const Dashboard = lazy(() => import('./views/Dashboard'));
const Library = lazy(() => import('./views/Library'));
const WorkspaceView = lazy(() => import('./views/WorkspaceView'));
const ReviewView = lazy(() => import('./views/ReviewView'));
const PlannerView = lazy(() => import('./views/PlannerView'));
const MistakesView = lazy(() => import('./views/MistakesView'));
const NightView = lazy(() => import('./views/NightView'));
const ProgressView = lazy(() => import('./views/ProgressView'));

export function StudyApp() {
  return (
    <StudyProvider>
      <Shell />
    </StudyProvider>
  );
}

interface NavItem {
  id: StudyView;
  label: string;
  icon: ReactNode;
  badge?: number;
  mobile?: boolean;
}

const STUDY_INSTAGRAM_URL = 'https://www.instagram.com/mohamed_bel160/';

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function Shell() {
  const { ready, view, go, store } = useStudy();
  const due = useMemo(() => dueQueue(store.cards, Date.now(), 0).length, [store.cards]);
  const openMistakes = store.mistakes.filter((m) => !m.resolved).length;
  const nav: NavItem[] = [
    { id: 'wizard', label: 'معالج المراجعة', icon: <Wand2 />, mobile: true },
    { id: 'dashboard', label: 'لوحتي', icon: <Gauge />, mobile: true },
    { id: 'library', label: 'دروسي', icon: <BookOpen />, mobile: true },
    { id: 'review', label: 'مراجعة اليوم', icon: <Layers />, badge: due, mobile: true },
    { id: 'planner', label: 'مخطط المراجعة', icon: <CalendarDays /> },
    { id: 'mistakes', label: 'دفتر الأخطاء', icon: <NotebookPen />, badge: openMistakes },
    { id: 'night', label: 'ليلة الامتحان', icon: <Moon />, mobile: true },
    { id: 'progress', label: 'تقدمي وإنجازاتي', icon: <Trophy /> },
  ];
  const activeNav = view === 'workspace' ? 'library' : view;

  return (
    <div className="flex min-h-0 flex-1 bg-white dark:bg-zinc-950" dir="rtl">
      <aside className="no-print hidden w-60 shrink-0 flex-col border-l border-black/10 dark:border-white/10 px-3 py-5 lg:flex" aria-label="أقسام فضاء المراجعة">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <img
            src="/app_icon.png"
            alt="Bahtak Logo"
            width={36}
            height={36}
            className="size-9 shrink-0 rounded-xl object-contain shadow-xs border border-black/10 dark:border-white/10"
          />
          <div className="leading-tight">
            <div className="font-serif text-[1.1rem] font-bold text-zinc-950 dark:text-white">فضاء المراجعة</div>
            <div className="text-[0.68rem] font-semibold text-zinc-500">Bahtek Study</div>
          </div>
        </div>
        <nav className="flex flex-col gap-0.5">
          {nav.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => go(n.id)}
              aria-current={activeNav === n.id ? 'page' : undefined}
              className={cx(
                'flex h-10 items-center gap-2.5 rounded-xl px-3 text-[0.84rem] font-semibold transition cursor-pointer [&>svg]:size-[18px]',
                activeNav === n.id ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white',
              )}
            >
              {n.icon}
              <span className="flex-1 text-start">{n.label}</span>
              {!!n.badge && <span className={cx('rounded-full px-1.5 text-[0.66rem] font-bold tabular-nums', activeNav === n.id ? 'bg-white/20 dark:bg-black/10' : 'bg-black/[0.06] dark:bg-white/10')}>{n.badge}</span>}
            </button>
          ))}
        </nav>
        <a
          href={STUDY_INSTAGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex items-center gap-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 px-3 py-2.5 text-start transition hover:border-pink-500/40 hover:bg-pink-500/5"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-white">
            <InstagramIcon className="size-4" />
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[0.78rem] font-bold text-zinc-900 dark:text-zinc-100">
              دروس وملخصات
            </span>
            <span className="block truncate text-[0.66rem] text-zinc-500" dir="ltr">
              @mohamed_bel160
            </span>
          </span>
          <ExternalLink className="size-3.5 shrink-0 text-zinc-400" />
        </a>
        <p className="mt-auto px-2 pt-3 text-[0.68rem] leading-relaxed text-zinc-500">
          دروسك ونتائجك محفوظة على هذا الجهاز فقط. لا تُرسل إلا المقاطع اللازمة إلى مزود الذكاء الاصطناعي عند الطلب.
        </p>
      </aside>

      <main className="scroll-thin relative min-h-0 flex-1 overflow-y-auto pb-24 lg:pb-10">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <a
            href={STUDY_INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="no-print mb-4 flex items-center gap-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 px-3 py-2.5 transition hover:border-pink-500/40 lg:hidden"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-white">
              <InstagramIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[0.8rem] font-bold text-zinc-900 dark:text-zinc-100">
                حساب دروس وملخصات
              </span>
              <span className="block truncate text-[0.68rem] text-zinc-500" dir="ltr">
                @mohamed_bel160
              </span>
            </span>
            <ExternalLink className="size-4 shrink-0 text-zinc-400" />
          </a>
          {!ready ? (
            <Working label="فتح فضاء المراجعة…" />
          ) : (
            <Suspense fallback={<Working label="تحميل…" />}>
              {view === 'wizard' && <Wizard />}
              {view === 'dashboard' && <Dashboard />}
              {view === 'library' && <Library />}
              {view === 'workspace' && <WorkspaceView />}
              {view === 'review' && <ReviewView />}
              {view === 'planner' && <PlannerView />}
              {view === 'mistakes' && <MistakesView />}
              {view === 'night' && <NightView />}
              {view === 'progress' && <ProgressView />}
            </Suspense>
          )}
        </div>
      </main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-black/10 dark:border-white/10 bg-white/92 dark:bg-zinc-950/92 px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur-lg lg:hidden" aria-label="أقسام فضاء المراجعة">
        <div className="mx-auto flex max-w-lg justify-between">
          {nav
            .filter((n) => n.mobile)
            .map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => go(n.id)}
                aria-current={activeNav === n.id ? 'page' : undefined}
                className={cx('relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.64rem] font-bold transition cursor-pointer [&>svg]:size-5', activeNav === n.id ? 'text-zinc-950 dark:text-white' : 'text-zinc-500')}
              >
                {n.icon}
                <span className="truncate">{n.label}</span>
                {!!n.badge && <span className="absolute top-0.5 start-[55%] rounded-full bg-zinc-900 px-1 text-[0.58rem] text-white dark:bg-white dark:text-zinc-950">{n.badge}</span>}
              </button>
            ))}
        </div>
      </nav>
    </div>
  );
}

export default StudyApp;
