import { useMemo, useState } from 'react';
import { BrainCircuit, CheckCircle2, CircleAlert, HelpCircle, Mic, MicOff, XCircle } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { evaluateTeachBack, type TeachEval } from '../../lib/generators';
import { conceptMastery } from '../../lib/mastery';
import { card, cx, input, label, Notice, Pill, Working } from '../../components/ui';

const VERDICT = { memorized: { l: 'حفظ دون فهم عميق', tone: 'warn' as const }, partial: { l: 'فهم جزئي', tone: 'warn' as const }, understood: { l: 'فهم حقيقي', tone: 'ok' as const } };

// التعرف على الكلام من المتصفح (اختياري) — لا تسجيل يُرفع، المتصفح يحوّل الصوت إلى نص مباشرة
type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void };
const getSR = (): (new () => SR) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

export default function TeachTab() {
  const { workspace, ai, aiFail, log, recordMistake } = useStudy();
  const { contentSources, cards, activity, quizzes } = useWorkspaceData(workspace!.id);
  const concepts = useMemo(() => {
    const fromCards = cards.map((c) => c.concept);
    const fromQ = quizzes.flatMap((q) => q.questions.map((x) => x.concept));
    const weakFirst = conceptMastery(activity, cards).map((c) => c.concept);
    return Array.from(new Set([...weakFirst, ...fromCards, ...fromQ].filter((c) => c && c !== 'عام'))).slice(0, 40);
  }, [cards, quizzes, activity]);
  const [concept, setConcept] = useState(concepts[0] || '');
  const [text, setText] = useState('');
  const [rounds, setRounds] = useState<{ prompt: string; answer: string; ev: TeachEval }[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState<SR | null>(null);
  const SRC = getSR();
  const followUp = rounds[rounds.length - 1]?.ev.followUp;

  const submit = async () => {
    if (text.trim().length < 20) return;
    setBusy(true);
    try {
      const ev = await evaluateTeachBack(ai, contentSources, concept, text, workspace!.lang, followUp);
      setRounds((r) => [...r, { prompt: followUp || `اشرح «${concept}» بكلماتك`, answer: text, ev }]);
      log({ workspaceId: workspace!.id, kind: 'teach', concept, correct: ev.score, ms: Math.min(text.length * 900, 10 * 60_000) });
      if (ev.misconceptions.length)
        recordMistake(workspace!.id, { id: `teach-${concept}`, type: 'open', prompt: `اشرح مفهوم «${concept}»`, model: ev.missing.join('؛ '), explanation: `تصورات خاطئة: ${ev.misconceptions.join('؛ ')}`, concept, difficulty: 'intermediate', rubric: ev.missing }, text);
      setText('');
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy(false);
    }
  };

  const toggleMic = () => {
    if (listening) {
      listening.stop();
      return;
    }
    if (!SRC) return;
    const r = new SRC();
    r.lang = workspace!.lang === 'fr' ? 'fr-FR' : workspace!.lang === 'en' ? 'en-US' : 'ar-DZ';
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      const parts = Array.from(e.results).map((x) => x[0].transcript);
      setText((t) => `${t} ${parts[parts.length - 1]}`.trim());
    };
    r.onend = () => setListening(null);
    r.start();
    setListening(r);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={cx(card, 'h-fit p-5')}>
        <div className="mb-3 flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"><BrainCircuit className="size-5" /></span>
          <div>
            <h2 className="font-serif text-[1.15rem] font-bold">اشرحها أنت (تقنية فاينمان)</h2>
            <p className="text-[0.74rem] text-zinc-500">إن استطعت شرح المفهوم ببساطة لزميل، فقد فهمته فعلاً.</p>
          </div>
        </div>
        <label className={label} htmlFor="tconcept">المفهوم</label>
        <input id="tconcept" list="tconcepts" className={input} value={concept} onChange={(e) => { setConcept(e.target.value); setRounds([]); }} placeholder="اكتب أو اختر مفهوماً من الدرس" dir="auto" />
        <datalist id="tconcepts">{concepts.map((c) => <option key={c} value={c} />)}</datalist>
        {concepts.length > 0 && <p className="mt-1 text-[0.68rem] text-zinc-500">المقترحات مرتبة من أضعف مفاهيمك حسب نشاطك.</p>}
        <div className="mt-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5 text-[0.86rem] font-semibold" dir="auto">
          {followUp ? <><HelpCircle className="me-1 inline size-4" />{followUp}</> : `اشرح «${concept || '…'}» بكلماتك الخاصة كأنك تشرحه لزميل في السنة الأولى. استعمل مثالاً.`}
        </div>
        <textarea className={cx(input, 'mt-3 min-h-44 leading-relaxed')} value={text} onChange={(e) => setText(e.target.value)} placeholder="ابدأ الشرح هنا…" dir="auto" />
        <div className="mt-3 flex items-center gap-2">
          {SRC && (
            <Button variant={listening ? 'danger' : 'secondary'} icon={listening ? <MicOff className="size-4" /> : <Mic className="size-4" />} onClick={toggleMic}>
              {listening ? 'إيقاف' : 'تحدّث'}
            </Button>
          )}
          <span className="flex-1 text-[0.7rem] text-zinc-500">{text.trim().length < 20 ? 'اكتب 20 حرفاً على الأقل' : `${text.trim().split(/\s+/).length} كلمة`}</span>
          <Button variant="primary" loading={busy} disabled={!concept.trim() || text.trim().length < 20} onClick={submit}>قيّم شرحي</Button>
        </div>
        {!SRC && <p className="mt-2 text-[0.68rem] text-zinc-500">الإدخال الصوتي غير مدعوم في هذا المتصفح؛ استعمل Chrome أو Edge للتحدث بدل الكتابة.</p>}
      </section>

      <section className="flex flex-col gap-3">
        {busy && <Working label="تحليل شرحك…" detail="مقارنة بالمصادر، كشف التصورات الخاطئة، وصياغة سؤال متابعة" />}
        {!rounds.length && !busy && <Notice>بعد كل شرح ستحصل على: ما فهمته جيداً، ما ينقصك، أي تصور خاطئ، وسؤال متابعة يكشف هل حفظت أم فهمت. التصورات الخاطئة تُضاف لدفتر الأخطاء.</Notice>}
        {[...rounds].reverse().map((r, i) => (
          <div key={rounds.length - i} className={cx(card, 'p-4 animate-rise')} dir="auto">
            <div className="mb-2 flex items-center gap-2">
              <span className="font-serif text-[1.6rem] leading-none font-bold tabular-nums">{Math.round(r.ev.score * 100)}%</span>
              <Pill tone={VERDICT[r.ev.verdict].tone}>{VERDICT[r.ev.verdict].l}</Pill>
            </div>
            <p className="mb-2 text-[0.72rem] text-zinc-500">{r.prompt}</p>
            {r.ev.understood.length > 0 && <List icon={<CheckCircle2 className="size-4 text-emerald-600" />} title="شرحته جيداً" items={r.ev.understood} />}
            {r.ev.missing.length > 0 && <List icon={<CircleAlert className="size-4 text-amber-600" />} title="ينقص شرحك" items={r.ev.missing} />}
            {r.ev.misconceptions.length > 0 && <List icon={<XCircle className="size-4 text-red-600" />} title="تصورات خاطئة" items={r.ev.misconceptions} />}
          </div>
        ))}
      </section>
    </div>
  );
}

function List({ icon, title, items }: { icon: React.ReactNode; title: string; items: string[] }) {
  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5 text-[0.8rem] font-bold">{icon}{title}</div>
      <ul className="mt-1 list-disc ps-6 text-[0.82rem] leading-relaxed text-zinc-700 dark:text-zinc-300">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}
