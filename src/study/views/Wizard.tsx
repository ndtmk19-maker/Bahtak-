import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, BookOpen, BrainCircuit, Camera, Check, ClipboardCheck, ExternalLink, FileText, FileUp, GraduationCap, KeyRound, Layers,
  ListChecks, Loader2, MessageCircle, Network, PenLine, Plus, Printer, RotateCcw, ScrollText, Sparkles, SquareCheck, Timer, Type, Upload, Wand2, X, Zap,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useUI } from '../../state/UIContext';
import { trackEvent } from '../../lib/analytics';
import { useStudy, useWorkspaceData } from '../StudyContext';
import { ACCEPT, ingestFile, ingestTopic } from '../lib/ingest';
import { analyzeLesson, analyzeOffline, TOOL_IDS } from '../lib/analysis';
import { generateCards, generateExam, generateMap, generateQuestions, MAP_KINDS, SUMMARY_MODES, summaryPrompt } from '../lib/generators';
import { aiText, AiError } from '../lib/ai';
import { conceptMastery } from '../lib/mastery';
import { normalize } from '../lib/retrieval';
import { uid } from '../lib/db';
import type { Card, ExamAttempt, ExamPaper, Lang, LessonAnalysis, MapKind, MindMap, QuestionType, QuizSet, Source, Subject, Summary, SummaryMode, Workspace } from '../types';
import { QuizPlayer } from '../components/QuizPlayer';
import { CardReviewer } from '../components/CardReviewer';
import { ThoughtLine } from '../components/ThoughtLine';
import { MapView } from './ws/MapsTab';
import { ExamReview, ExamRunner } from './ws/ExamTab';
import TutorTab from './ws/TutorTab';
import TeachTab from './ws/TeachTab';
import { card, cx, input, isRtl, label, Markdown, Notice, Pill, printMarkdown, relTime } from '../components/ui';

type Tool = (typeof TOOL_IDS)[number];
type Step = 1 | 2 | 3;

const STEPS: { id: Step; label: string; title: string; desc: string; icon: LucideIcon }[] = [
  { id: 1, label: 'أدخل درسك', title: 'أدخل درسك', desc: 'ارفع ملف الدرس أو صوّره، أو اكتب عنوانه فقط، مع اسم المقياس والسنة الجامعية.', icon: FileUp },
  { id: 2, label: 'اختر ما تريد', title: 'ماذا تريد أن تُنشئ لهذا الدرس؟', desc: 'حلّلنا درسك. اختر الأداة التي تناسبك الآن، وسيُعدّها الذكاء الاصطناعي من محتوى درسك.', icon: Wand2 },
  { id: 3, label: 'ادرس', title: 'ادرس الآن', desc: 'الأداة جاهزة ومحفوظة في درسك. يمكنك اختيار أداة أخرى لنفس الدرس متى شئت.', icon: GraduationCap },
];

const TOOLS: Record<Tool, { label: string; desc: string; icon: LucideIcon; types?: QuestionType[] }> = {
  quiz: { label: 'كويز اختيار من متعدد', desc: 'أسئلة بخيارات مع تصحيح وشرح فوري', icon: ListChecks, types: ['mcq', 'multi'] },
  tf: { label: 'صح أو خطأ', desc: 'عبارات من درسك: صحيحة أم خاطئة؟', icon: SquareCheck, types: ['tf'] },
  mixed: { label: 'أسئلة متنوعة', desc: 'خيارات، صح/خطأ، فراغات، توصيل وإجابات قصيرة', icon: ClipboardCheck, types: ['mcq', 'tf', 'fill', 'match', 'short'] },
  fill: { label: 'املأ الفراغ والتوصيل', desc: 'لحفظ المصطلحات والتعاريف بدقة', icon: PenLine, types: ['fill', 'match', 'order'] },
  open: { label: 'أسئلة مقالية وتمارين', desc: 'أسئلة مفتوحة وتمارين حسابية مع تصحيح بسلّم', icon: BrainCircuit, types: ['short', 'open', 'calc', 'case'] },
  summary: { label: 'ملخص', desc: 'ملخص بالنوع الذي تختاره مع الإحالة إلى الصفحات', icon: ScrollText },
  lastminute: { label: 'ورقة الدقيقة الأخيرة', desc: 'صفحة واحدة بأهم ما يجب تذكره قبل الامتحان', icon: Zap },
  cards: { label: 'بطاقات مراجعة', desc: 'بطاقات حفظ بالتكرار المتباعد (مثل Anki)', icon: Layers },
  map: { label: 'خريطة ذهنية', desc: 'الدرس كخريطة تفاعلية تفتح فروعها وتشرح كل فكرة', icon: Network },
  exam: { label: 'امتحان تجريبي على 20', desc: 'موضوع امتحان بتوقيت وتصحيح مفصل', icon: Timer },
  tutor: { label: 'اسأل المعلم', desc: 'معلم شخصي يشرح لك درسك بالأسلوب الذي تريد', icon: MessageCircle },
  teach: { label: 'اشرحها أنت', desc: 'اشرح مفهوماً بكلماتك ليقيس فهمك الحقيقي', icon: BrainCircuit },
};

const YEARS = ['L1', 'L2', 'L3', 'M1', 'M2', 'سنة أولى جذع مشترك', 'دكتوراه'];
const IMAGE_ACCEPT = 'image/*';

interface Opts {
  count: number;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'exam' | 'adaptive';
  summaryMode: SummaryMode;
  mapKind: MapKind;
  duration: number;
}

export default function Wizard() {
  const study = useStudy();
  const { workspace, go } = study;
  const [step, setStep] = useState<Step>(1);
  const [dir, setDir] = useState<1 | -1>(1);
  const [tool, setTool] = useState<Tool | null>(null);
  const [opts, setOpts] = useState<Opts>({ count: 10, difficulty: 'intermediate', summaryMode: 'exam', mapKind: 'mind', duration: 60 });
  const [runKey, setRunKey] = useState(0);

  const goStep = (s: Step) => {
    setDir(s > step ? 1 : -1);
    setStep(s);
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const newLesson = () => {
    setTool(null);
    goStep(1);
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5 pb-8 animate-rise">
      <Stepper step={step} canGo={(s) => s < step || (s === 2 && !!workspace)} onGo={goStep} onFull={() => go(workspace ? 'workspace' : 'dashboard', workspace?.id)} />
      <motion.div key={`${step}-${runKey}`} initial={{ opacity: 0, x: dir * -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}>
        {step === 1 && <StepInput onAnalyzed={() => goStep(2)} />}
        {step === 2 && workspace && (
          <StepChoose
            workspace={workspace}
            tool={tool}
            setTool={setTool}
            opts={opts}
            setOpts={setOpts}
            onStart={() => {
              setRunKey((k) => k + 1);
              goStep(3);
            }}
            onNewLesson={newLesson}
          />
        )}
        {step === 3 && workspace && tool && (
          <StepRun
            key={runKey}
            workspace={workspace}
            tool={tool}
            opts={opts}
            onAnother={() => goStep(2)}
            onNewLesson={newLesson}
            onRetry={() => setRunKey((k) => k + 1)}
          />
        )}
      </motion.div>
    </div>
  );
}

function Stepper({ step, canGo, onGo, onFull }: { step: Step; canGo: (s: Step) => boolean; onGo: (s: Step) => void; onFull: () => void }) {
  const cur = STEPS[step - 1];
  return (
    <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white/85 dark:bg-neutral-900/85 p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.2)] backdrop-blur-xl sm:p-6">
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] px-3 py-1 text-[0.74rem] font-bold text-neutral-800 dark:text-neutral-200">
          <span className="size-1.5 animate-pulse rounded-full bg-neutral-900 dark:bg-white" />
          الخطوة {step} من 3
        </span>
        <button type="button" onClick={onFull} className="flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-1.5 text-[0.74rem] font-semibold text-neutral-700 dark:text-neutral-300 transition hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
          <BookOpen className="size-3.5" /> الفضاء الكامل
        </button>
      </div>
      <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
        <motion.div className="h-full rounded-full bg-gradient-to-r from-neutral-900 via-neutral-700 to-neutral-900 dark:from-white dark:via-neutral-300 dark:to-white" initial={false} animate={{ width: `${(step / 3) * 100}%` }} transition={{ duration: 0.35 }} />
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3" role="tablist" aria-label="خطوات معالج المراجعة">
        {STEPS.map((s) => {
          const done = s.id < step;
          const active = s.id === step;
          const Icon = s.icon;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={!canGo(s.id) && !active}
              onClick={() => canGo(s.id) && onGo(s.id)}
              className={cx(
                'flex items-center justify-center gap-2 rounded-2xl border px-2 py-2.5 transition sm:justify-start sm:px-3',
                active ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : done ? 'border-black/10 dark:border-white/10 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10' : 'border-black/5 dark:border-white/5 opacity-60',
              )}
            >
              <span className={cx('hidden size-7 shrink-0 place-items-center rounded-full text-[0.72rem] font-bold sm:grid', active ? 'bg-white/15 dark:bg-black/10' : 'bg-black/5 dark:bg-white/10')}>
                {done ? <Check className="size-3.5" /> : <Icon className="size-3.5" />}
              </span>
              <span className="min-w-0 text-center text-[0.76rem] leading-tight font-bold sm:truncate sm:text-start sm:text-[0.8rem]">{s.label}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 border-t border-black/5 dark:border-white/5 pt-4">
        <h1 className="font-serif text-[1.55rem] leading-tight font-bold text-zinc-950 dark:text-white sm:text-[1.85rem]">{cur.title}</h1>
        <p className="mt-1 text-[0.84rem] leading-relaxed text-zinc-600 dark:text-zinc-400">{cur.desc}</p>
      </div>
    </div>
  );
}

// ═════════════ الخطوة 1: إدخال الدرس ثم التحليل ═════════════
type Stage = { label: string; status: 'wait' | 'run' | 'ok' | 'warn' | 'err'; detail?: string };

function ImageThumb({ file }: { file: File }) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!src) return <Camera className="size-5" />;
  return <img src={src} alt={file.name} className="size-full rounded-xl object-cover" />;
}

function StepInput({ onAnalyzed }: { onAnalyzed: () => void }) {
  const { store, upsert, upsertMany, ai, go, prefs } = useStudy();
  const ui = useUI();
  const [mode, setMode] = useState<'file' | 'image' | 'title'>('file');
  const [files, setFiles] = useState<File[]>([]);
  const [moduleName, setModuleName] = useState('');
  const [year, setYear] = useState('L1');
  const [title, setTitle] = useState('');
  const [lang, setLang] = useState<Lang>(prefs.defaultLang);
  const [drag, setDrag] = useState(false);
  const [stages, setStages] = useState<Stage[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recent = [...store.workspaces].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 4);

  const addFiles = (list: FileList | File[]) => setFiles((f) => [...f, ...Array.from(list)].slice(0, 10));
  const canGo = moduleName.trim() && (mode === 'title' ? title.trim().length > 2 : files.length > 0);
  const setStage = (i: number, p: Partial<Stage>) => setStages((s) => (s ? s.map((x, k) => (k === i ? { ...x, ...p } : x)) : s));

  const analyze = async () => {
    if (!canGo) return;
    setFailed(null);
    setStages([
      { label: 'إنشاء الدرس في المقياس', status: 'run' },
      { label: mode === 'title' ? 'إعداد مادة الدرس من العنوان' : mode === 'image' ? 'قراءة الصور (OCR)' : 'قراءة الملفات واستخراج النص', status: 'wait' },
      { label: 'تحليل الدرس بالذكاء الاصطناعي', status: 'wait' },
    ]);
    // المقياس: نعيد استعمال الموجود بنفس الاسم والسنة
    const key = normalize(moduleName.trim());
    let subject: Subject | undefined = store.subjects.find((s) => normalize(s.name) === key && s.year === year);
    if (!subject) {
      subject = { id: uid('sub'), name: moduleName.trim(), year, semester: 'S1', coefficient: 1, difficulty: 3, createdAt: Date.now() };
      upsert('subjects', subject);
    }
    const now = Date.now();
    const fallbackTitle = title.trim() || files[0]?.name.replace(/\.[^.]+$/, '') || 'درس جديد';
    let ws: Workspace = { id: uid('ws'), subjectId: subject.id, title: fallbackTitle, lang, level: year, notes: '', createdAt: now, updatedAt: now, lastOpenedAt: now };
    upsert('workspaces', ws);
    setStage(0, { status: 'ok' });
    setStage(1, { status: 'run' });

    const created: Source[] = [];
    const errors: string[] = [];
    if (mode === 'title') {
      try {
        created.push(await ingestTopic(title.trim(), { workspaceId: ws.id, cfg: ai, lang, level: year }, () => setStage(1, { detail: 'يكتب الذكاء الاصطناعي مادة الدرس…' })));
      } catch (e) {
        errors.push(e instanceof Error ? e.message : 'تعذر التوليد');
      }
    } else {
      for (const f of files) {
        try {
          const res = await ingestFile(f, { workspaceId: ws.id, cfg: ai, lang, existing: [...store.sources, ...created] }, (msg, pct) => setStage(1, { detail: `${f.name}: ${msg}${pct != null ? ` (${pct}%)` : ''}` }));
          if (!res.duplicateOf) created.push(res.source);
        } catch (e) {
          errors.push(`${f.name}: ${e instanceof Error ? e.message : 'خطأ'}`);
        }
      }
    }
    if (!created.length) {
      setStage(1, { status: 'err', detail: errors.join(' · ') });
      setFailed(errors[0] || 'لم يُستخرج أي نص.');
      return;
    }
    upsertMany('sources', created);
    const pages = created.reduce((n, s) => n + s.pages.length, 0);
    const unc = created.reduce((n, s) => n + s.uncertain, 0);
    setStage(1, { status: errors.length ? 'warn' : 'ok', detail: `${created.length} مصدر · ${pages} صفحة${unc ? ` · ${unc} مقطع غير واضح للمراجعة` : ''}${errors.length ? ` · تعذّر: ${errors.join('، ')}` : ''}` });

    setStage(2, { status: 'run', detail: 'استخراج المفاهيم والتعاريف وتحديد طبيعة الدرس…' });
    let analysis: LessonAnalysis;
    try {
      analysis = await analyzeLesson(ai, created, fallbackTitle, lang);
      setStage(2, { status: 'ok', detail: `${analysis.concepts.length} مفهوماً أساسياً` });
    } catch (e) {
      analysis = analyzeOffline(created, fallbackTitle);
      setStage(2, { status: 'warn', detail: `تحليل محلي بديل (${e instanceof AiError && (e.kind === 'key' || e.kind === 'network') ? 'لا يوجد مفتاح ذكاء اصطناعي' : 'تعذر الاتصال'})` });
    }
    ws = { ...ws, title: title.trim() ? ws.title : analysis.title || ws.title, analysis, updatedAt: Date.now() };
    upsert('workspaces', ws);
    trackEvent({
      event_type: 'study_lesson',
      topic: ws.title,
      university: moduleName.trim() || undefined,
      pages_count: pages || created.length || undefined,
    });
    go('wizard', ws.id);
    setTimeout(onAnalyzed, 700);
  };

  if (stages) {
    const allDone = !failed && stages.every((s) => s.status === 'ok' || s.status === 'warn');
    return (
      <div className={cx(card, 'p-5 sm:p-7')} aria-live="polite">
        <div className="mb-3 flex items-center justify-between gap-2 text-[0.76rem] text-zinc-500">
          <span>{moduleName} · {year}</span>
        </div>
        <ThoughtLine
          label="جاري قراءة الدرس وتحليله…"
          doneLabel="تم تحليل الدرس بنجاح"
          errorLabel="تعذّر تحليل الدرس"
          working={!allDone && !failed}
          failed={!!failed}
          collapseOnSettle={false}
        >
          <ol className="flex flex-col gap-3">
            {stages.map((s, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className={cx('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full', s.status === 'ok' ? 'bg-emerald-500/15 text-emerald-600' : s.status === 'warn' ? 'bg-amber-500/15 text-amber-600' : s.status === 'err' ? 'bg-red-500/15 text-red-600' : 'bg-black/5 dark:bg-white/10 text-zinc-500')}>
                  {s.status === 'run' ? <Loader2 className="size-3.5 animate-spin" /> : s.status === 'ok' || s.status === 'warn' ? <Check className="size-3.5" /> : s.status === 'err' ? <X className="size-3.5" /> : <span className="text-[0.68rem] font-bold">{i + 1}</span>}
                </span>
                <div className="min-w-0">
                  <div className={cx('text-[0.88rem] font-semibold', s.status === 'wait' && 'text-zinc-400')}>{s.label}</div>
                  {s.detail && <div className={cx('text-[0.74rem] leading-relaxed', s.status === 'err' ? 'text-red-600 dark:text-red-400' : 'text-zinc-500')}>{s.detail}</div>}
                </div>
              </li>
            ))}
          </ol>
        </ThoughtLine>
        {failed && (
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" icon={<RotateCcw className="size-4" />} onClick={() => setStages(null)}>تعديل والمحاولة مجدداً</Button>
            {mode === 'title' && <Button icon={<KeyRound className="size-4" />} onClick={() => ui.openKeyGuide('توليد درس من العنوان فقط يحتاج مفتاح Gemini المجاني. أو ارفع ملف الدرس أو صورته بدلاً من ذلك.')}>إضافة مفتاح الذكاء الاصطناعي</Button>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className={cx(card, 'p-4 sm:p-6')}>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="طريقة إدخال الدرس">
          {(
            [
              { id: 'file', l: 'ملف الدرس', d: 'PDF، Word، PowerPoint، نص، تسجيل', i: FileText },
              { id: 'image', l: 'صورة الدرس', d: 'صوّر الدرس أو كراريسك بالهاتف', i: Camera },
              { id: 'title', l: 'عنوان الدرس', d: 'اكتب العنوان فقط', i: Type },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={mode === o.id}
              onClick={() => {
                setMode(o.id);
                setFiles([]);
              }}
              className={cx('flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3.5 text-center transition cursor-pointer', mode === o.id ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25')}
            >
              <o.i className="size-5" />
              <span className="text-[0.84rem] font-bold">{o.l}</span>
              <span className={cx('hidden text-[0.68rem] leading-tight sm:block', mode === o.id ? 'opacity-70' : 'text-zinc-500')}>{o.d}</span>
            </button>
          ))}
        </div>

        <div className="mt-5">
          {mode !== 'title' ? (
            <>
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                accept={mode === 'image' ? IMAGE_ACCEPT : ACCEPT}
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (picked.length > 0) addFiles(picked);
                }}
              />
              {files.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
                  className={cx('flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition cursor-pointer', drag ? 'border-zinc-900 bg-black/[0.04] dark:border-white dark:bg-white/[0.06]' : 'border-black/15 dark:border-white/15 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]')}
                >
                  {mode === 'image' ? <Camera className="size-7 text-zinc-500" /> : <Upload className="size-7 text-zinc-500" />}
                  <span className="text-[0.92rem] font-bold">{mode === 'image' ? 'التقط صورة للدرس أو اختر صوراً' : 'اسحب ملف الدرس هنا أو اضغط للاختيار'}</span>
                  <span className="text-[0.74rem] text-zinc-500">{mode === 'image' ? 'مطبوع أو بخط اليد أو لقطة شاشة — يمكنك إضافة عدة صفحات' : 'يمكنك إضافة عدة ملفات للدرس نفسه'}</span>
                </button>
              ) : (
                <div
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
                  className={cx('flex flex-col sm:flex-row items-stretch gap-3 rounded-2xl border p-3 transition', drag ? 'border-zinc-900 bg-black/[0.04] dark:border-white dark:bg-white/[0.06]' : 'border-black/10 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02]')}
                >
                  <div className="flex flex-1 flex-col gap-2 min-w-0">
                    {files.map((f, i) => {
                      const sizeLabel = f.size >= 1024 * 1024 ? `${(f.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`;
                      return (
                        <div
                          key={`${f.name}-${i}`}
                          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.08] px-4 py-3.5 shadow-2xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-emerald-600/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                              {f.type.startsWith('image/') ? <ImageThumb file={f} /> : mode === 'image' ? <Camera className="size-5" /> : <FileText className="size-5" />}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[0.9rem] font-bold text-zinc-900 dark:text-zinc-100" dir="auto">{f.name}</div>
                              <div className="mt-0.5 flex items-center gap-2 text-[0.74rem] font-medium text-emerald-700 dark:text-emerald-300">
                                <span className="inline-flex items-center gap-1"><Check className="size-3.5" /> تمت الإضافة</span>
                                <span className="text-zinc-400">•</span>
                                <span className="text-zinc-500 dark:text-zinc-400">{sizeLabel}</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`إزالة ${f.name}`}
                            onClick={() => setFiles(files.filter((_, k) => k !== i))}
                            className="grid size-8 shrink-0 place-items-center rounded-lg border border-black/10 dark:border-white/10 bg-white/70 dark:bg-zinc-800/70 text-zinc-500 hover:text-red-600 hover:border-red-500/30 transition cursor-pointer"
                            title="إزالة الملف"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex sm:w-48 shrink-0 flex-row sm:flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-black/15 dark:border-white/15 px-4 py-4 text-center text-zinc-700 dark:text-zinc-200 hover:border-zinc-900/40 dark:hover:border-white/40 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition cursor-pointer"
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-black/5 dark:bg-white/10">
                      <Plus className="size-5" />
                    </span>
                    <span className="text-[0.84rem] font-bold">{mode === 'image' ? 'إضافة صورة أخرى' : 'إضافة ملف آخر'}</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <Notice tone="ai">سيُعدّ الذكاء الاصطناعي مادة الدرس من العنوان ويعلّمها بوضوح كمحتوى مولّد. للحصول على أدوات مطابقة لمقرر أستاذك، ارفع الملف أو الصورة.</Notice>
          )}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="wz-module">اسم المقياس (المادة) *</label>
            <input id="wz-module" list="wz-modules" className={input} value={moduleName} onChange={(e) => setModuleName(e.target.value)} placeholder="مثال: الاقتصاد الجزئي" dir="auto" />
            <datalist id="wz-modules">{store.subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          </div>
          <div>
            <label className={label} htmlFor="wz-year">السنة الجامعية *</label>
            <select id="wz-year" className={input} value={year} onChange={(e) => setYear(e.target.value)}>
              {YEARS.map((y) => <option key={y}>{y}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="wz-title">عنوان الدرس {mode === 'title' ? '*' : '(اختياري)'}</label>
            <input id="wz-title" className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: مرونة الطلب السعرية" dir="auto" />
          </div>
          <div>
            <label className={label} htmlFor="wz-lang">لغة الدرس</label>
            <select id="wz-lang" className={input} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="ar">العربية</option>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-black/10 dark:border-white/10 pt-4">
          <span className="text-[0.74rem] text-zinc-500">{!moduleName.trim() ? 'أدخل اسم المقياس' : mode === 'title' ? (title.trim().length > 2 ? 'جاهز' : 'اكتب عنوان الدرس') : files.length ? `${files.length} ملف جاهز` : 'أضف ملفاً أو صورة'}</span>
          <Button variant="primary" size="lg" disabled={!canGo} onClick={analyze} icon={<Sparkles className="size-4" />}>
            تحليل الدرس <ArrowLeft className="size-4" />
          </Button>
        </div>
      </div>

      {recent.length > 0 && (
        <div>
          <div className="mb-2 text-[0.78rem] font-bold text-zinc-500">أو تابع درساً سابقاً</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {recent.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  go('wizard', w.id);
                  onAnalyzed();
                }}
                className={cx(card, 'flex items-center gap-3 px-4 py-3 text-start transition hover:border-black/25 dark:hover:border-white/25 cursor-pointer')}
              >
                <BookOpen className="size-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.86rem] font-bold">{w.title}</span>
                  <span className="block truncate text-[0.7rem] text-zinc-500">{store.subjects.find((s) => s.id === w.subjectId)?.name} · {relTime(w.lastOpenedAt)}</span>
                </span>
                <ArrowLeft className="size-4 text-zinc-400" />
              </button>
            ))}
          </div>
        </div>
      )}

      <a
        href="https://www.instagram.com/mohamed_bel160/"
        target="_blank"
        rel="noopener noreferrer"
        className={cx(
          card,
          'group flex items-center gap-3.5 px-4 py-3.5 text-start transition hover:border-pink-500/40 hover:bg-pink-500/[0.04]'
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-white shadow-sm">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-5"
            aria-hidden="true"
          >
            <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
            <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block text-[0.88rem] font-bold text-zinc-900 dark:text-zinc-100">
            تريد دروساً وملخصات جاهزة؟
          </span>
          <span className="block text-[0.74rem] text-zinc-500">
            تجد دروساً وملخصات مفيدة في حساب إنستغرام{' '}
            <span className="font-semibold text-zinc-700 dark:text-zinc-300" dir="ltr">
              @mohamed_bel160
            </span>
          </span>
        </span>
        <ExternalLink className="size-4 shrink-0 text-zinc-400 transition group-hover:text-pink-500" />
      </a>
    </div>
  );
}

// ═════════════ الخطوة 2: نتيجة التحليل واختيار الأداة ═════════════
function StepChoose({ workspace, tool, setTool, opts, setOpts, onStart, onNewLesson }: { workspace: Workspace; tool: Tool | null; setTool: (t: Tool) => void; opts: Opts; setOpts: (o: Opts) => void; onStart: () => void; onNewLesson: () => void }) {
  const { store, upsert, ai, aiFail } = useStudy();
  const { contentSources } = useWorkspaceData(workspace.id);
  const [reanalyzing, setReanalyzing] = useState(false);
  const subject = store.subjects.find((s) => s.id === workspace.subjectId);
  const analysis = useMemo(() => workspace.analysis || analyzeOffline(contentSources, workspace.title), [workspace.analysis, contentSources, workspace.title]);
  const isQuiz = tool && TOOLS[tool].types;

  const reanalyze = async () => {
    setReanalyzing(true);
    try {
      const a = await analyzeLesson(ai, contentSources, workspace.title, workspace.lang);
      upsert('workspaces', { ...workspace, analysis: a, updatedAt: Date.now() });
    } catch (e) {
      aiFail(e);
    } finally {
      setReanalyzing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={cx(card, 'p-4 sm:p-5')}>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[0.72rem] font-semibold text-zinc-500">{subject?.name} · {subject?.year}</div>
            <h2 className="font-serif text-[1.3rem] leading-snug font-bold">{workspace.title}</h2>
          </div>
          <Pill tone={analysis.by === 'ai' ? 'ai' : 'warn'}>{analysis.by === 'ai' ? 'حلّله الذكاء الاصطناعي' : 'تحليل محلي'}</Pill>
        </div>
        <p className="mt-2 text-[0.86rem] leading-relaxed text-zinc-700 dark:text-zinc-300" dir="auto">{analysis.overview}</p>
        {analysis.notes && <p className="mt-1.5 text-[0.8rem] leading-relaxed text-zinc-500" dir="auto">{analysis.notes}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Pill>{analysis.counts.pages} صفحة</Pill>
          {analysis.counts.definitions > 0 && <Pill>{analysis.counts.definitions} تعريف</Pill>}
          {analysis.counts.formulas > 0 && <Pill>{analysis.counts.formulas} صيغة/حساب</Pill>}
          {analysis.counts.examples > 0 && <Pill>{analysis.counts.examples} مثال</Pill>}
          {analysis.counts.exercises > 0 && <Pill>{analysis.counts.exercises} تمرين</Pill>}
          <Pill>الصعوبة: {{ easy: 'سهل', medium: 'متوسط', hard: 'صعب' }[analysis.difficulty]}</Pill>
        </div>
        {analysis.concepts.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {analysis.concepts.map((c) => (
              <span key={c} className="rounded-lg border border-black/10 dark:border-white/10 px-2 py-0.5 text-[0.74rem]" dir="auto">{c}</span>
            ))}
          </div>
        )}
        {analysis.by === 'local' && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.74rem] text-zinc-500">
            التحليل المحلي تقريبي. الأدوات التالية تحتاج الذكاء الاصطناعي لإنشائها.
            <Button size="sm" loading={reanalyzing} icon={<Sparkles className="size-3.5" />} onClick={reanalyze}>تحليل بالذكاء الاصطناعي</Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4" role="radiogroup" aria-label="الأدوات">
        {TOOL_IDS.map((id) => {
          const t = TOOLS[id];
          const rec = analysis.recommended.includes(id);
          const on = tool === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTool(id)}
              className={cx('relative flex flex-col gap-2 rounded-2xl border p-3.5 text-start transition cursor-pointer', on ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900/60 hover:border-black/25 dark:hover:border-white/25')}
            >
              {rec && <span className={cx('absolute top-2.5 end-2.5 rounded-full px-1.5 py-0.5 text-[0.6rem] font-bold', on ? 'bg-white/15 dark:bg-black/10' : 'bg-black/5 dark:bg-white/10')}>مقترح</span>}
              <span className={cx('grid size-9 place-items-center rounded-xl', on ? 'bg-white/15 dark:bg-black/10' : 'bg-black/5 dark:bg-white/10')}><t.icon className="size-[18px]" /></span>
              <span className="text-[0.86rem] font-bold leading-tight">{t.label}</span>
              <span className={cx('text-[0.7rem] leading-snug', on ? 'opacity-75' : 'text-zinc-500')}>{t.desc}</span>
            </button>
          );
        })}
      </div>

      {tool && (
        <div className={cx(card, 'flex flex-wrap items-end gap-3 p-4 animate-rise')}>
          {isQuiz && (
            <>
              <div>
                <label className={label} htmlFor="wz-count">عدد الأسئلة</label>
                <select id="wz-count" className={input} value={opts.count} onChange={(e) => setOpts({ ...opts, count: Number(e.target.value) })}>
                  {[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="wz-diff">المستوى</label>
                <select id="wz-diff" className={input} value={opts.difficulty} onChange={(e) => setOpts({ ...opts, difficulty: e.target.value as Opts['difficulty'] })}>
                  <option value="beginner">مبتدئ</option>
                  <option value="intermediate">متوسط</option>
                  <option value="advanced">متقدم</option>
                  <option value="exam">مستوى الامتحان</option>
                  <option value="adaptive">تكيفي (حسب نقاط ضعفي)</option>
                </select>
              </div>
            </>
          )}
          {tool === 'summary' && (
            <div className="min-w-56">
              <label className={label} htmlFor="wz-sum">نوع الملخص</label>
              <select id="wz-sum" className={input} value={opts.summaryMode} onChange={(e) => setOpts({ ...opts, summaryMode: e.target.value as SummaryMode })}>
                {(Object.keys(SUMMARY_MODES) as SummaryMode[]).filter((m) => m !== 'lastminute').map((m) => <option key={m} value={m}>{SUMMARY_MODES[m].label} — {SUMMARY_MODES[m].hint}</option>)}
              </select>
            </div>
          )}
          {tool === 'cards' && (
            <div>
              <label className={label} htmlFor="wz-cards">عدد البطاقات</label>
              <select id="wz-cards" className={input} value={opts.count} onChange={(e) => setOpts({ ...opts, count: Number(e.target.value) })}>
                {[10, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}
          {tool === 'map' && (
            <div>
              <label className={label} htmlFor="wz-map">نوع المخطط</label>
              <select id="wz-map" className={input} value={opts.mapKind} onChange={(e) => setOpts({ ...opts, mapKind: e.target.value as MapKind })}>
                {(Object.keys(MAP_KINDS) as MapKind[]).map((k) => <option key={k} value={k}>{MAP_KINDS[k].label}</option>)}
              </select>
            </div>
          )}
          {tool === 'exam' && (
            <div>
              <label className={label} htmlFor="wz-dur">مدة الامتحان</label>
              <select id="wz-dur" className={input} value={opts.duration} onChange={(e) => setOpts({ ...opts, duration: Number(e.target.value) })}>
                {[30, 60, 90, 120].map((n) => <option key={n} value={n}>{n} دقيقة</option>)}
              </select>
            </div>
          )}
          <div className="min-w-0 flex-1 text-[0.78rem] text-zinc-500">{TOOLS[tool].desc}</div>
          <Button variant="primary" size="lg" icon={<Sparkles className="size-4" />} onClick={onStart}>
            إنشاء {TOOLS[tool].label}
          </Button>
        </div>
      )}

      <div className="flex justify-start">
        <Button variant="ghost" icon={<ArrowRight className="size-4" />} onClick={onNewLesson}>درس آخر</Button>
      </div>
    </div>
  );
}

// ═════════════ الخطوة 3: إنشاء الأداة وعرضها ═════════════
function StepRun({ workspace, tool, opts, onAnother, onNewLesson, onRetry }: { workspace: Workspace; tool: Tool; opts: Opts; onAnother: () => void; onNewLesson: () => void; onRetry: () => void }) {
  const { store, upsert, upsertMany, ai, aiFail, log, go } = useStudy();
  const ui = useUI();
  const { contentSources, pastExams, quizzes, activity, cards } = useWorkspaceData(workspace.id);
  const [status, setStatus] = useState<'gen' | 'ready' | 'error' | 'done'>(tool === 'tutor' || tool === 'teach' ? 'ready' : 'gen');
  const [error, setError] = useState('');
  const [stream, setStream] = useState('');
  const [quiz, setQuiz] = useState<QuizSet | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [deck, setDeck] = useState<Card[] | null>(null);
  const [map, setMap] = useState<MindMap | null>(null);
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [examPhase, setExamPhase] = useState<'intro' | 'run' | 'review'>('intro');
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const started = useRef(false);
  const lang = workspace.lang;
  const T = TOOLS[tool];

  useEffect(() => {
    if (started.current || status !== 'gen') return;
    started.current = true;
    (async () => {
      try {
        if (T.types) {
          const weak = conceptMastery(activity, cards).filter((c) => c.level !== 'mastered').map((c) => c.concept);
          const res = await generateQuestions(
            ai,
            contentSources,
            { count: opts.count, types: T.types, difficulty: opts.difficulty, lang, level: workspace.level, weakConcepts: opts.difficulty === 'adaptive' ? weak : undefined, avoid: quizzes.flatMap((q) => q.questions.map((x) => x.prompt)), pastExamStyle: pastExams.length ? pastExams.map((p) => p.pages.map((x) => x.text).join('\n')).join('\n---\n') : undefined },
            T.types.some((t) => t === 'mcq' || t === 'multi' || t === 'tf'),
          );
          const q: QuizSet = { id: uid('quiz'), workspaceId: workspace.id, title: `${T.label} — ${workspace.title}`, mode: 'practice', difficulty: opts.difficulty, timeLimitSec: 0, questions: res.questions, createdAt: Date.now() };
          upsert('quizzes', q);
          setQuiz(q);
        } else if (tool === 'summary' || tool === 'lastminute') {
          const mode: SummaryMode = tool === 'lastminute' ? 'lastminute' : opts.summaryMode;
          const options = { length: 'medium' as const, lang, style: 'professor' as const, examples: true, format: 'prose' as const, focus: '' };
          const { prompt } = summaryPrompt(contentSources, mode, options, workspace.level);
          setStatus('ready');
          const content = await aiText(ai, prompt, { onChunk: setStream, maxTokens: 7000, temperature: 0.3 });
          const s: Summary = { id: uid('sum'), workspaceId: workspace.id, mode, title: SUMMARY_MODES[mode].label, content, options, createdAt: Date.now(), updatedAt: Date.now() };
          upsert('summaries', s);
          log({ workspaceId: workspace.id, kind: 'summary' });
          setSummary(s);
        } else if (tool === 'cards') {
          const made = await generateCards(ai, contentSources, { count: opts.count, lang, avoid: cards.map((c) => c.front) }, workspace.id);
          upsertMany('cards', made);
          setDeck(made);
        } else if (tool === 'map') {
          const root = await generateMap(ai, contentSources, opts.mapKind, lang);
          const m: MindMap = { id: uid('map'), workspaceId: workspace.id, kind: opts.mapKind, title: root.label, root, createdAt: Date.now() };
          upsert('maps', m);
          setMap(m);
        } else if (tool === 'exam') {
          const res = await generateExam(ai, contentSources, { lang, level: workspace.level, durationMin: opts.duration, subject: workspace.title, parts: { theory: true, practice: true, essay: true, case: false, calc: (workspace.analysis?.counts.formulas || 0) > 3 }, pastExam: pastExams.length ? pastExams.map((p) => p.pages.map((x) => x.text).join('\n')).join('\n---\n') : undefined });
          const p: ExamPaper = { id: uid('exam'), workspaceId: workspace.id, title: res.title, durationMin: opts.duration, total: 20, instructions: res.instructions, questions: res.questions, createdAt: Date.now() };
          upsert('exams', p);
          setPaper(p);
        }
        const subjectName = store.subjects.find((s) => s.id === workspace.subjectId)?.name;
        trackEvent({
          event_type: 'study_generate',
          topic: `${T.label} — ${workspace.title}`,
          university: subjectName || undefined,
          pages_count: T.types ? opts.count : undefined,
        });
        setStatus('ready');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'خطأ غير متوقع');
        setStatus('error');
        if (e instanceof AiError && (e.kind === 'key' || e.kind === 'network')) aiFail(e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 dark:border-white/10 pt-4">
      <Button variant="ghost" icon={<ArrowRight className="size-4" />} onClick={onAnother}>أداة أخرى لنفس الدرس</Button>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => go('workspace', workspace.id)} icon={<BookOpen className="size-4" />}>فتح الدرس كاملاً</Button>
        <Button variant="primary" onClick={onNewLesson} icon={<FileUp className="size-4" />}>درس جديد</Button>
      </div>
    </div>
  );

  if (status === 'gen')
    return (
      <div className={cx(card, 'flex flex-col items-start gap-4 p-6 sm:p-8')} role="status" aria-live="polite">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"><T.icon className="size-5" /></span>
          <div className="text-[0.8rem] text-zinc-500">{workspace.title}</div>
        </div>
        <ThoughtLine
          label={`نُعدّ ${T.label} من درسك…`}
          doneLabel={`اكتمل إعداد ${T.label}`}
          working={true}
          steps={[
            { label: 'استرجاع مفاهيم الدرس وصفحاته المرجعية', status: 'ok' },
            {
              label: `صياغة ${T.label} بالذكاء الاصطناعي`,
              detail: T.types ? 'توليد الأسئلة من محتوى درسك والتحقق من الإجابات الصحيحة' : tool === 'exam' ? 'إعداد موضوع كامل بسلم تنقيط 20 نقطة' : 'تنظيم الأفكار مع الإحالة إلى الصفحات',
              status: 'run',
            },
            { label: 'التنسيق النهائي وتجهيز العرض التفاعلي', status: 'wait' },
          ]}
        />
      </div>
    );

  if (status === 'error')
    return (
      <div className={cx(card, 'p-6')}>
        <div className="mb-2 flex items-center gap-2 text-[1rem] font-bold"><X className="size-5 text-red-600" /> تعذّر إنشاء {T.label}</div>
        <p className="text-[0.84rem] leading-relaxed text-zinc-600 dark:text-zinc-400">{error}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" icon={<RotateCcw className="size-4" />} onClick={onRetry}>إعادة المحاولة</Button>
          <Button icon={<KeyRound className="size-4" />} onClick={() => ui.openKeyGuide('أضف مفتاح Gemini المجاني لإنشاء الكويزات والملخصات من درسك. يُحفظ على جهازك فقط.')}>إضافة مفتاح الذكاء الاصطناعي</Button>
          <Button variant="ghost" onClick={onAnother}>اختيار أداة أخرى</Button>
        </div>
        {tool !== 'cards' && <p className="mt-3 text-[0.74rem] text-zinc-500">دون مفتاح يمكنك استعمال بطاقات التعاريف المستخرجة محلياً من «فتح الدرس كاملاً» ← البطاقات.</p>}
      </div>
    );

  const doneBox = (msg: string) => (
    <div className={cx(card, 'flex flex-col gap-4 p-6')}>
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-emerald-500/15 text-emerald-600"><Check className="size-5" /></span>
        <div>
          <div className="text-[1rem] font-bold">{msg}</div>
          <div className="text-[0.78rem] text-zinc-500">محفوظ في درس «{workspace.title}»، ونتائجك أضيفت إلى خريطة الإتقان ودفتر الأخطاء.</div>
        </div>
      </div>
      {footer}
    </div>
  );

  if (status === 'done') return doneBox(`أنهيت ${T.label}`);

  return (
    <div className="flex flex-col gap-4">
      {quiz && <QuizPlayer quiz={quiz} lang={lang} onExit={() => setStatus('done')} />}
      {deck && <CardReviewer queue={deck} onDone={() => setStatus('done')} />}
      {(tool === 'summary' || tool === 'lastminute') && (
        <article className={cx(card, 'px-5 py-5 sm:px-7')}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 flex-1 text-[1rem] font-bold">{summary?.title || SUMMARY_MODES[tool === 'lastminute' ? 'lastminute' : opts.summaryMode].label}</h2>
            {summary ? (
              <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => printMarkdown(`${workspace.title} — ${summary.title}`, summary.content, lang)}>طباعة</Button>
            ) : (
              <span className="flex items-center gap-1.5 text-[0.76rem] text-zinc-500"><Loader2 className="size-3.5 animate-spin" /> يُكتب الآن…</span>
            )}
          </div>
          <Markdown text={summary?.content || stream || '…'} dir={isRtl(lang) ? 'rtl' : 'ltr'} />
        </article>
      )}
      {map && (
        <MapView
          map={map}
          onChange={(root) => {
            const m = { ...map, root, title: root.label };
            setMap(m);
            upsert('maps', m);
          }}
          onDelete={onAnother}
          onExplain={async (l, p) => (await import('../lib/generators')).explainNode(ai, contentSources, l, lang, p)}
          onAiFail={aiFail}
          onMakeCard={(front, back, concept) => {
            upsertMany('cards', [{ id: uid('card'), workspaceId: workspace.id, kind: 'basic', front, back, concept, origin: 'source', createdAt: Date.now(), state: 'new', stability: 0, difficulty: 5, due: Date.now(), lastReview: 0, reps: 0, lapses: 0 }]);
            ui.toast('أضيفت بطاقة مراجعة', { description: front });
          }}
          rtl={isRtl(lang)}
        />
      )}
      {paper && examPhase === 'intro' && (
        <div className={cx(card, 'p-6 text-center')}>
          <Timer className="mx-auto mb-2 size-8" />
          <h2 className="font-serif text-[1.3rem] font-bold">{paper.title}</h2>
          <p className="mt-1 text-[0.84rem] text-zinc-500">{paper.questions.length} أسئلة · {paper.durationMin} دقيقة · العلامة على 20 · تسليم تلقائي عند انتهاء الوقت</p>
          <p className="mt-2 text-[0.72rem] text-zinc-500">العلامة تقدير للتدريب فقط وليست علامة رسمية، ولا يُضمن ظهور هذه الأسئلة في امتحانك.</p>
          <Button variant="primary" size="lg" className="mt-4" onClick={() => setExamPhase('run')}>ابدأ الامتحان</Button>
        </div>
      )}
      {paper && examPhase === 'run' && (
        <ExamRunner
          paper={paper}
          onFinish={(a) => {
            setAttempt(a);
            setExamPhase('review');
          }}
          onCancel={() => setExamPhase('intro')}
        />
      )}
      {paper && examPhase === 'review' && attempt && <ExamReview paper={paper} attempt={attempt} onBack={() => setStatus('done')} onRef={() => {}} />}
      {tool === 'tutor' && <TutorTab />}
      {tool === 'teach' && <TeachTab />}
      {footer}
    </div>
  );
}
