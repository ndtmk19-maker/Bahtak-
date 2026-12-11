// تحليل الدرس في معالج المراجعة: بالذكاء الاصطناعي، مع بديل محلي يعمل دون مفتاح
import type { Lang, LessonAnalysis, Source } from '../types';
import { aiJson, groundingRules, LANG_NAME, V, wrapSources, type AiConfig } from './ai';
import { buildContext } from './retrieval';
import { extractDefinitionCards } from './generators';

const FORMULA_RE = /[=≈≤≥∑∏√Δ∫]|[a-zA-Z]\s*[\^²³]|\d+\s*[×÷%]/;
const EXAMPLE_RE = /(مثال|أمثلة|exemple|example|e\.g\.)/i;
const EXERCISE_RE = /(تمرين|تطبيق|exercice|exercise|problème|problem)/i;
export const TOOL_IDS = ['quiz', 'tf', 'mixed', 'fill', 'open', 'summary', 'lastminute', 'cards', 'map', 'exam', 'tutor', 'teach'] as const;

function countsOf(sources: Source[]) {
  const lines = sources.flatMap((s) => s.pages.flatMap((p) => p.text.split('\n')));
  return {
    pages: sources.reduce((n, s) => n + s.pages.length, 0),
    words: lines.join(' ').split(/\s+/).filter(Boolean).length,
    definitions: extractDefinitionCards(sources, 'x').filter((c) => !STRUCTURAL.test(c.front.trim())).length,
    formulas: lines.filter((l) => FORMULA_RE.test(l)).length,
    examples: lines.filter((l) => EXAMPLE_RE.test(l)).length,
    exercises: lines.filter((l) => EXERCISE_RE.test(l)).length,
  };
}

function headings(sources: Source[]) {
  return sources
    .flatMap((s) => s.pages.flatMap((p) => p.text.split('\n')))
    .filter((l) => /^#{1,3}\s+/.test(l) || /^(المحور|الفصل|المبحث|المطلب|أولا|ثانيا|chapitre|chapter|partie)/i.test(l.trim()))
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[^:：]{0,25}[:：]\s*/, '').trim())
    .filter((l) => l.length > 2 && l.length < 70);
}

// كلمات بنيوية ليست مفاهيم (عناوين الفصول، «مثال»، «صيغة»...)
const STRUCTURAL = /^(chap(itre|ter)?|section|partie|part|lesson|le[cç]on|exemple|example|exercice|exercise|formule|formula|remarque|note|المحور|الفصل|المبحث|المطلب|الدرس|مثال|أمثلة|تمرين|صيغة|ملاحظة|القانون)(\s|$|\d)/i;
const isConcept = (t: string) => t.length > 2 && !STRUCTURAL.test(t.trim()) && !/^[\d\s.:-]+$/.test(t);

export function analyzeOffline(sources: Source[], title: string): LessonAnalysis {
  const counts = countsOf(sources);
  const defs = extractDefinitionCards(sources, 'x').map((c) => c.front).filter(isConcept);
  const concepts = Array.from(new Set([...defs, ...headings(sources).filter(isConcept)])).slice(0, 12);
  const recommended =
    counts.formulas > 3 || counts.exercises > 1 ? ['open', 'exam', 'cards'] : counts.definitions > 4 ? ['cards', 'quiz', 'summary'] : ['summary', 'quiz', 'map'];
  return {
    title,
    overview: `درس من ${counts.pages} صفحة (حوالي ${counts.words} كلمة)${counts.definitions ? ` يتضمن ${counts.definitions} تعريفاً` : ''}${counts.formulas ? ` و${counts.formulas} سطراً بصيغ أو حسابات` : ''}.`,
    concepts,
    counts,
    difficulty: counts.words > 5000 || counts.formulas > 10 ? 'hard' : counts.words > 1500 ? 'medium' : 'easy',
    recommended,
    notes: '',
    by: 'local',
    at: Date.now(),
  };
}

export async function analyzeLesson(cfg: AiConfig, sources: Source[], title: string, lang: Lang): Promise<LessonAnalysis> {
  const ctx = buildContext(sources, { budget: 20000 });
  const counts = countsOf(sources);
  return aiJson(
    cfg,
    [
      'حلّل هذا الدرس الجامعي لتحضير مراجعة الطالب.',
      groundingRules(ctx.hasSources),
      wrapSources(ctx.text),
      `عنوان الدرس كما أدخله الطالب: ${title}`,
      `اكتب بـ${LANG_NAME[lang]}. أعد JSON فقط:`,
      '{"title":"عنوان دقيق للدرس","overview":"خلاصة الدرس في 2-3 جمل","concepts":["8 إلى 14 مفهوماً أساسياً قصيراً"],"examples":0,"exercises":0,"difficulty":"easy|medium|hard","recommended":["3 أدوات من: quiz,tf,mixed,fill,open,summary,lastminute,cards,map,exam,tutor,teach"],"notes":"ملاحظة قصيرة: طبيعة الدرس (نظري/حسابي/تاريخي...) وأفضل طريقة لمراجعته"}',
      'مثال: درس حسابي ← open وexam؛ درس مليء بالتعاريف ← cards وquiz؛ درس مراحل أو تاريخ ← map.',
    ].join('\n\n'),
    (v) => {
      const o = V.obj(v);
      const recommended = V.strs(o.recommended).filter((t) => (TOOL_IDS as readonly string[]).includes(t)).slice(0, 3);
      return {
        title: V.optStr(o.title) || title,
        overview: V.str(o.overview, 'overview'),
        concepts: V.strs(o.concepts).slice(0, 14),
        counts: { ...counts, examples: Number(o.examples) || counts.examples, exercises: Number(o.exercises) || counts.exercises },
        difficulty: (['easy', 'medium', 'hard'].includes(String(o.difficulty)) ? o.difficulty : 'medium') as LessonAnalysis['difficulty'],
        recommended: recommended.length ? recommended : ['quiz', 'summary', 'cards'],
        notes: V.optStr(o.notes) || '',
        by: 'ai' as const,
        at: Date.now(),
      };
    },
    { temperature: 0.2, maxTokens: 2500, cache: true },
  );
}
