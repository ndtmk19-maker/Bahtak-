import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCirclePlus, SendHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Switch } from '../../../components/ui/Controls';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { useWs } from '../WorkspaceView';
import { aiText } from '../../lib/ai';
import { TUTOR_STYLES, tutorPrompt } from '../../lib/generators';
import { conceptMastery, frequentMistakes } from '../../lib/mastery';
import { uid } from '../../lib/db';
import type { Chat, TutorStyle } from '../../types';
import { card, cx, input, Markdown, relTime } from '../../components/ui';

const QUICK = ['اشرح لي الفكرة الأساسية لهذا الدرس ببساطة', 'أعطني مثالاً واقعياً من الجزائر', 'اختبرني بثلاثة أسئلة قصيرة واحداً تلو الآخر', 'ما الذي يجب أن أراجعه بعد ذلك؟', 'اشرح الصيغة الأهم خطوة بخطوة'];

export default function TutorTab() {
  const { workspace, upsert, remove, ai, aiFail, log } = useStudy();
  const { contentSources, chats, activity, cards, mistakes } = useWorkspaceData(workspace!.id);
  const { openRef } = useWs();
  const [chatId, setChatId] = useState<string | null>(chats[0]?.id || null);
  const [style, setStyle] = useState<TutorStyle>(workspace!.lang === 'fr' ? 'fr' : workspace!.lang === 'en' ? 'en' : 'friend');
  const [socratic, setSocratic] = useState(false);
  const [text, setText] = useState('');
  const [stream, setStream] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const lastAt = useRef(Date.now());
  const chat = chats.find((c) => c.id === chatId) || null;
  const weak = useMemo(() => conceptMastery(activity, cards).filter((c) => c.level === 'practice').slice(0, 6).map((c) => c.concept), [activity, cards]);
  const mist = useMemo(() => frequentMistakes(mistakes, 4).map((m) => `${m.concept} (×${m.count})`), [mistakes]);

  useEffect(() => {
    if (chat) {
      setStyle(chat.style);
      setSocratic(chat.socratic);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);
  // الأقواس ضرورية: scrollIntoView تعيد Promise في المتصفحات الحديثة، وReact يعامل القيمة المُعادة كدالة تنظيف فينهار
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chat?.messages.length, stream]);

  const send = async (q: string) => {
    if (!q.trim() || busy) return;
    const base: Chat = chat || { id: uid('chat'), workspaceId: workspace!.id, title: q.slice(0, 50), style, socratic, messages: [], updatedAt: Date.now() };
    const withUser: Chat = { ...base, style, socratic, messages: [...base.messages, { role: 'user', text: q.trim(), at: Date.now() }], updatedAt: Date.now() };
    upsert('chats', withUser);
    setChatId(withUser.id);
    setText('');
    setBusy(true);
    setStream('');
    try {
      const prompt = tutorPrompt({ sources: contentSources, history: base.messages, question: q, style, socratic, level: workspace!.level, weak, mistakes: mist });
      const reply = await aiText(ai, prompt, { onChunk: setStream, maxTokens: 2500, temperature: 0.5 });
      upsert('chats', { ...withUser, messages: [...withUser.messages, { role: 'tutor', text: reply, at: Date.now() }], updatedAt: Date.now() });
      log({ workspaceId: workspace!.id, kind: 'study', ms: Math.min(Date.now() - lastAt.current, 5 * 60_000) });
      lastAt.current = Date.now();
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy(false);
      setStream('');
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-2">
        <Button variant="primary" icon={<MessageCirclePlus className="size-4" />} onClick={() => setChatId(null)}>محادثة جديدة</Button>
        <div className="flex flex-col gap-1">
          {chats.map((c) => (
            <div key={c.id} className={cx('group flex items-center rounded-xl', chatId === c.id ? 'bg-black/[0.05] dark:bg-white/[0.07]' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]')}>
              <button type="button" onClick={() => setChatId(c.id)} className="min-w-0 flex-1 px-3 py-2 text-start cursor-pointer">
                <div className="truncate text-[0.8rem] font-semibold">{c.title}</div>
                <div className="text-[0.66rem] text-zinc-400">{relTime(c.updatedAt)}</div>
              </button>
              <button type="button" aria-label="حذف المحادثة" onClick={() => { remove('chats', c.id); if (chatId === c.id) setChatId(null); }} className="me-1 grid size-7 place-items-center rounded-lg text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-600 cursor-pointer"><Trash2 className="size-3.5" /></button>
            </div>
          ))}
        </div>
      </aside>

      <section className={cx(card, 'flex h-[70vh] min-h-[28rem] flex-col overflow-hidden')}>
        <div className="flex flex-wrap items-center gap-2 border-b border-black/10 dark:border-white/10 px-4 py-2.5">
          <select aria-label="أسلوب الشرح" className={cx(input, 'w-auto py-1.5 text-[0.78rem]')} value={style} onChange={(e) => setStyle(e.target.value as TutorStyle)}>
            {(Object.keys(TUTOR_STYLES) as TutorStyle[]).map((s) => <option key={s} value={s}>{TUTOR_STYLES[s].label}</option>)}
          </select>
          <label className="flex items-center gap-2 text-[0.78rem] font-semibold">
            <Switch checked={socratic} onChange={setSocratic} label="الوضع السقراطي" />
            الوضع السقراطي
          </label>
          <span className="flex-1" />
          <span className="text-[0.68rem] text-zinc-500">{contentSources.length ? `يعتمد على ${contentSources.length} مصدر` : 'بدون مصادر — معرفة عامة'}</span>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
          {!chat?.messages.length && !stream && (
            <div className="mx-auto max-w-md py-6 text-center">
              <span className="mx-auto mb-3 grid size-11 place-items-center rounded-2xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"><Sparkles className="size-5" /></span>
              <h3 className="text-[1rem] font-bold">معلمك الشخصي لهذا الدرس</h3>
              <p className="mt-1 text-[0.8rem] leading-relaxed text-zinc-500">
                يعرف مصادرك{weak.length ? ` ونقاط ضعفك (${weak.slice(0, 3).join('، ')})` : ''}. فعّل الوضع السقراطي ليقودك إلى الإجابة بأسئلة بدل إعطائها مباشرة.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {QUICK.map((q) => (
                  <button key={q} type="button" onClick={() => send(q)} className="rounded-full border border-black/10 dark:border-white/10 px-3 py-1.5 text-[0.74rem] font-semibold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">{q}</button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-3">
            {chat?.messages.map((m, i) => <Bubble key={i} role={m.role} text={m.text} onRef={openRef} />)}
            {busy && <Bubble role="tutor" text={stream || '…'} onRef={openRef} />}
          </div>
          <div ref={endRef} />
        </div>
        <form
          className="flex items-end gap-2 border-t border-black/10 dark:border-white/10 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <textarea
            aria-label="رسالتك"
            className={cx(input, 'max-h-40 min-h-11 resize-none')}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(text);
              }
            }}
            placeholder={socratic ? 'اطرح سؤالك وسأقودك للإجابة…' : 'اسأل عن أي نقطة في الدرس…'}
            dir="auto"
          />
          <Button type="submit" variant="primary" loading={busy} disabled={!text.trim()} aria-label="إرسال" icon={<SendHorizontal className="size-4 rtl:rotate-180" />} />
        </form>
      </section>
    </div>
  );
}

function Bubble({ role, text, onRef }: { role: 'user' | 'tutor'; text: string; onRef: (r: string) => void }) {
  return (
    <div className={cx('flex', role === 'user' ? 'justify-start' : 'justify-end')}>
      <div className={cx('max-w-[88%] rounded-2xl px-4 py-2.5', role === 'user' ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03]')}>
        {role === 'user' ? <p className="whitespace-pre-wrap text-[0.88rem] leading-relaxed" dir="auto">{text}</p> : <Markdown text={text} dir="auto" onRef={onRef} className="text-[0.88rem]" />}
      </div>
    </div>
  );
}
