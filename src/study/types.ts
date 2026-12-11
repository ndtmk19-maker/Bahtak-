// نماذج بيانات «بحثك للمراجعة» — كل شيء محلي على جهاز الطالب (Local-First) في IndexedDB
import type { ResearchLanguage } from '../types';

export type Lang = ResearchLanguage;

/** أصل المعلومة: من ملفات الطالب أو مكمّلة بالذكاء الاصطناعي — لا نخلط بينهما أبداً */
export type Origin = 'source' | 'ai';

export interface Subject {
  id: string;
  name: string;
  year: string; // مثال: L2، M1
  semester: 'S1' | 'S2' | 'annual';
  coefficient: number;
  /** صعوبة يقدّرها الطالب 1..5 */
  difficulty: number;
  examDate?: string; // ISO yyyy-mm-dd
  createdAt: number;
}

export interface Workspace {
  id: string;
  subjectId: string;
  title: string;
  chapter?: string;
  lang: Lang;
  level: string; // مثال: ليسانس سنة ثانية
  notes: string; // ملاحظات الطالب الشخصية (Markdown)
  /** نتيجة تحليل الدرس في معالج المراجعة */
  analysis?: LessonAnalysis;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
}

export interface LessonAnalysis {
  title: string;
  overview: string;
  concepts: string[];
  counts: { pages: number; words: number; definitions: number; formulas: number; examples: number; exercises: number };
  difficulty: 'easy' | 'medium' | 'hard';
  recommended: string[];
  notes: string;
  /** ai = حلّله الذكاء الاصطناعي، local = تحليل محلي بديل دون إنترنت */
  by: 'ai' | 'local';
  at: number;
}

export type SourceKind = 'pdf' | 'docx' | 'pptx' | 'text' | 'image' | 'audio' | 'url' | 'topic' | 'transcript' | 'past-exam';

export interface SourcePage {
  /** رقم الصفحة/الشريحة الأصلية (1..n) */
  n: number;
  text: string;
}

export interface Source {
  id: string;
  workspaceId: string;
  kind: SourceKind;
  name: string;
  origin: Origin;
  /** النص المستخرج مقسّماً حسب الصفحات (صفحة واحدة للنصوص الملصقة) */
  pages: SourcePage[];
  /** بصمة المحتوى لتفادي معالجة الملف نفسه مرتين */
  hash: string;
  /** عدد المقاطع المشكوك فيها (⟦؟...؟⟧) التي تحتاج تصحيح الطالب */
  uncertain: number;
  sizeBytes: number;
  method: string; // طريقة الاستخراج: pdf-text، ocr-ai، ocr-local...
  createdAt: number;
}

export interface Chunk {
  id: string;
  sourceId: string;
  page: number;
  heading: string;
  text: string;
}

export type SummaryMode =
  | 'quick'
  | 'detailed'
  | 'academic'
  | 'bullets'
  | 'chapters'
  | 'simple'
  | 'exam'
  | 'lastminute'
  | 'definitions'
  | 'formulas'
  | 'concepts'
  | 'comparison'
  | 'confused';

export interface Summary {
  id: string;
  workspaceId: string;
  mode: SummaryMode;
  title: string;
  /** Markdown مع إحالات [S1:p3] إلى المصادر */
  content: string;
  options: SummaryOptions;
  createdAt: number;
  updatedAt: number;
}

export interface SummaryOptions {
  length: 'short' | 'medium' | 'long';
  lang: Lang;
  style: 'professor' | 'friend' | 'examples' | 'steps';
  examples: boolean;
  format: 'prose' | 'bullets' | 'table';
  focus?: string;
}

// ── الاختبارات ────────────────────────────────────────────
export type QuestionType =
  | 'mcq'
  | 'multi'
  | 'tf'
  | 'fill'
  | 'match'
  | 'order'
  | 'short'
  | 'open'
  | 'calc'
  | 'case';

export type Difficulty = 'beginner' | 'intermediate' | 'advanced' | 'exam' | 'adaptive';

export interface Question {
  id: string;
  type: QuestionType;
  prompt: string;
  /** خيارات الاختيار من متعدد / عناصر الترتيب */
  options?: string[];
  /** فهارس الإجابات الصحيحة (mcq/multi) */
  answer?: number[];
  /** صح/خطأ */
  truth?: boolean;
  /** إجابات مقبولة لملء الفراغ */
  accepted?: string[];
  /** أزواج التوصيل [يسار، يمين] */
  pairs?: [string, string][];
  /** إجابة نموذجية للأسئلة المفتوحة والحسابية */
  model?: string;
  /** معايير التصحيح للأسئلة المفتوحة */
  rubric?: string[];
  explanation: string;
  /** لماذا كل خيار خاطئ (بنفس ترتيب options) */
  distractorWhy?: string[];
  concept: string;
  difficulty: Exclude<Difficulty, 'adaptive'>;
  /** إحالة إلى المصدر مثل S1:p4 */
  ref?: string;
  points?: number;
}

export type QuizMode = 'practice' | 'exam' | 'speed' | 'mistakes' | 'weak' | 'mixed';

export interface QuizSet {
  id: string;
  workspaceId: string;
  title: string;
  mode: QuizMode;
  difficulty: Difficulty;
  timeLimitSec: number; // 0 = بدون حد
  questions: Question[];
  createdAt: number;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  workspaceId: string;
  answers: Record<string, unknown>;
  results: Record<string, { score: number; max: number; feedback?: string }>;
  score: number;
  max: number;
  durationSec: number;
  finishedAt: number;
}

// ── البطاقات والتكرار المتباعد (FSRS) ─────────────────────
export type CardKind = 'basic' | 'cloze' | 'formula' | 'compare' | 'image';
export type Rating = 1 | 2 | 3 | 4; // مجدداً، صعب، جيد، سهل

export interface Card {
  id: string;
  workspaceId: string;
  kind: CardKind;
  front: string;
  back: string;
  imageDataUrl?: string;
  concept: string;
  origin: Origin;
  ref?: string;
  // حالة FSRS
  state: 'new' | 'learning' | 'review' | 'relearning';
  stability: number;
  difficulty: number;
  due: number;
  lastReview: number;
  reps: number;
  lapses: number;
  createdAt: number;
}

// ── الخرائط الذهنية ───────────────────────────────────────
export interface MapNode {
  id: string;
  label: string;
  note?: string;
  children: MapNode[];
}

export type MapKind = 'mind' | 'concept' | 'timeline' | 'process' | 'compare' | 'hierarchy';

export interface MindMap {
  id: string;
  workspaceId: string;
  kind: MapKind;
  title: string;
  root: MapNode;
  createdAt: number;
}

// ── المعلم والمحادثات ─────────────────────────────────────
export type TutorStyle = 'professor' | 'friend' | 'realworld' | 'steps' | 'simple-ar' | 'darija' | 'fr' | 'en';

export interface ChatMessage {
  role: 'user' | 'tutor';
  text: string;
  at: number;
}

export interface Chat {
  id: string;
  workspaceId: string;
  title: string;
  style: TutorStyle;
  socratic: boolean;
  messages: ChatMessage[];
  updatedAt: number;
}

// ── الامتحانات التجريبية ──────────────────────────────────
export interface ExamPaper {
  id: string;
  workspaceId: string;
  title: string;
  durationMin: number;
  total: number; // 20 افتراضياً
  instructions: string;
  questions: Question[];
  createdAt: number;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  workspaceId: string;
  answers: Record<string, unknown>;
  results: Record<string, { score: number; max: number; feedback: string }>;
  score: number;
  total: number;
  autoSubmitted: boolean;
  startedAt: number;
  finishedAt: number;
}

// ── سجل النشاط: مصدر كل مؤشرات الإتقان والإحصائيات ───────
export type ActivityKind = 'answer' | 'review' | 'teach' | 'exam' | 'study' | 'summary' | 'import';

export interface Activity {
  id: string;
  workspaceId: string;
  subjectId: string;
  kind: ActivityKind;
  concept?: string;
  /** نسبة النجاح 0..1 لهذه المحاولة */
  correct?: number;
  ms?: number;
  at: number;
}

export interface Mistake {
  id: string;
  workspaceId: string;
  question: Question;
  given: string;
  concept: string;
  count: number;
  resolved: boolean;
  lastAt: number;
}

export interface PlanSession {
  id: string;
  date: string; // yyyy-mm-dd
  subjectId: string;
  kind: 'learn' | 'review' | 'mock' | 'cards' | 'light';
  minutes: number;
  label: string;
  status: 'todo' | 'done' | 'missed';
}

export interface StudyPlan {
  id: 'current';
  dailyMinutes: Record<number, number>; // 0=الأحد..6
  goals: string;
  sessions: PlanSession[];
  generatedAt: number;
}

export interface StudyPrefs {
  id: 'prefs';
  dailyGoalMin: number;
  gamification: boolean;
  defaultLang: Lang;
  level: string;
}

export interface StudyStore {
  subjects: Subject[];
  workspaces: Workspace[];
  sources: Source[];
  summaries: Summary[];
  quizzes: QuizSet[];
  attempts: QuizAttempt[];
  cards: Card[];
  maps: MindMap[];
  chats: Chat[];
  exams: ExamPaper[];
  examAttempts: ExamAttempt[];
  activity: Activity[];
  mistakes: Mistake[];
}

export type CollectionName = keyof StudyStore;
