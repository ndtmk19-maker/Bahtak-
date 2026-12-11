import { createContext, lazy, Suspense, useContext, useMemo, useState } from 'react';
import { BrainCircuit, ChevronLeft, ClipboardCheck, FileText, GraduationCap, Layers, MessageCircle, Network, NotebookPen, ScrollText, TrendingUp } from 'lucide-react';
import { useStudy, useWorkspaceData, type WorkspaceTab } from '../StudyContext';
import { readiness } from '../lib/mastery';
import { dueQueue } from '../lib/srs';
import { Empty, Ring, Tabs, Working } from '../components/ui';
import { Button } from '../../components/ui/Button';

const SourcesTab = lazy(() => import('./ws/SourcesTab'));
const SummariesTab = lazy(() => import('./ws/SummariesTab'));
const QuizzesTab = lazy(() => import('./ws/QuizzesTab'));
const CardsTab = lazy(() => import('./ws/CardsTab'));
const ExamTab = lazy(() => import('./ws/ExamTab'));
const MapsTab = lazy(() => import('./ws/MapsTab'));
const TutorTab = lazy(() => import('./ws/TutorTab'));
const TeachTab = lazy(() => import('./ws/TeachTab'));
const NotesTab = lazy(() => import('./ws/NotesTab'));
const ProgressTab = lazy(() => import('./ws/ProgressTab'));

interface WsApi {
  focusRef: string | null;
  openRef: (ref: string) => void;
  clearRef: () => void;
}
const WsCtx = createContext<WsApi>({ focusRef: null, openRef: () => {}, clearRef: () => {} });
export const useWs = () => useContext(WsCtx);

export default function WorkspaceView() {
  const { workspace, store, tab, setTab, go } = useStudy();
  const data = useWorkspaceData(workspace?.id || null);
  const [focusRef, setFocusRef] = useState<string | null>(null);
  const r = useMemo(() => (workspace ? readiness(store, [workspace.id]) : null), [store, workspace]);
  const ws = useMemo<WsApi>(
    () => ({
      focusRef,
      openRef: (ref) => {
        setFocusRef(ref);
        setTab('sources');
      },
      clearRef: () => setFocusRef(null),
    }),
    [focusRef, setTab],
  );

  if (!workspace)
    return <Empty icon={<FileText />} title="الدرس غير موجود" desc="ربما حُذف. عد إلى قائمة الدروس." action={<Button onClick={() => go('library')}>دروسي</Button>} />;

  const subject = store.subjects.find((s) => s.id === workspace.subjectId);
  const due = dueQueue(data.cards, Date.now(), 0).length;
  const tabs: { id: WorkspaceTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'sources', label: 'المصادر', icon: <FileText />, count: data.sources.length },
    { id: 'summaries', label: 'الملخصات', icon: <ScrollText />, count: data.summaries.length },
    { id: 'quizzes', label: 'الاختبارات', icon: <ClipboardCheck />, count: data.quizzes.length },
    { id: 'cards', label: 'البطاقات', icon: <Layers />, count: due },
    { id: 'exam', label: 'امتحان تجريبي', icon: <GraduationCap /> },
    { id: 'maps', label: 'الخرائط', icon: <Network />, count: data.maps.length },
    { id: 'tutor', label: 'المعلم', icon: <MessageCircle /> },
    { id: 'teach', label: 'اشرحها أنت', icon: <BrainCircuit /> },
    { id: 'notes', label: 'ملاحظاتي', icon: <NotebookPen /> },
    { id: 'progress', label: 'الإتقان', icon: <TrendingUp /> },
  ];

  return (
    <WsCtx.Provider value={ws}>
      <div className="animate-rise">
        <nav className="mb-2 flex items-center gap-1 text-[0.74rem] font-semibold text-zinc-500" aria-label="مسار التنقل">
          <button type="button" onClick={() => go('library')} className="hover:text-zinc-900 dark:hover:text-white cursor-pointer">دروسي</button>
          <ChevronLeft className="size-3.5" />
          <span>{subject?.name}</span>
          {workspace.chapter && (
            <>
              <ChevronLeft className="size-3.5" />
              <span className="truncate">{workspace.chapter}</span>
            </>
          )}
        </nav>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-serif text-[1.7rem] leading-tight font-bold text-zinc-950 dark:text-white sm:text-[2rem]">{workspace.title}</h1>
            <p className="mt-1 text-[0.78rem] text-zinc-500">
              {data.sources.length} مصدر · {data.cards.length} بطاقة · {data.quizzes.length} اختبار · {workspace.level} · {workspace.lang === 'ar' ? 'العربية' : workspace.lang === 'fr' ? 'Français' : 'English'}
            </p>
          </div>
          <button type="button" onClick={() => setTab('progress')} className="flex shrink-0 items-center gap-2.5 rounded-2xl px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" title={r?.basis}>
            <div className="hidden text-end sm:block">
              <div className="text-[0.7rem] font-semibold text-zinc-500">الجاهزية</div>
              <div className="text-[0.66rem] text-zinc-400">{r?.score == null ? 'تحتاج بيانات' : 'من نشاطك'}</div>
            </div>
            <Ring value={r?.score ?? null} size={50} stroke={5} label="جاهزية الدرس" />
          </button>
        </div>
        <div className="sticky top-0 z-10 -mx-4 mb-5 border-b border-black/10 dark:border-white/10 bg-white/90 dark:bg-zinc-950/90 px-4 pt-1 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <Tabs value={tab} onChange={setTab} items={tabs} label="أدوات الدرس" />
        </div>
        <Suspense fallback={<Working label="تحميل…" />}>
          <div key={tab} className="animate-fade">
            {tab === 'sources' && <SourcesTab />}
            {tab === 'summaries' && <SummariesTab />}
            {tab === 'quizzes' && <QuizzesTab />}
            {tab === 'cards' && <CardsTab />}
            {tab === 'exam' && <ExamTab />}
            {tab === 'maps' && <MapsTab />}
            {tab === 'tutor' && <TutorTab />}
            {tab === 'teach' && <TeachTab />}
            {tab === 'notes' && <NotesTab />}
            {tab === 'progress' && <ProgressTab />}
          </div>
        </Suspense>
      </div>
    </WsCtx.Provider>
  );
}
