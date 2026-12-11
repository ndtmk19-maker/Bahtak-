import { useEffect, useRef, useState } from 'react';
import { Download, Eye, PenLine, Printer } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useStudy } from '../../StudyContext';
import { card, cx, download, input, Markdown, printMarkdown } from '../../components/ui';

export default function NotesTab() {
  const { workspace, upsert } = useStudy();
  const [text, setText] = useState(workspace!.notes || '');
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState(true);
  const wsRef = useRef(workspace!);
  wsRef.current = workspace!;

  // حفظ تلقائي بعد توقف الكتابة
  useEffect(() => {
    if (text === wsRef.current.notes) return;
    setSaved(false);
    const t = setTimeout(() => {
      upsert('workspaces', { ...wsRef.current, notes: text, updatedAt: Date.now() });
      setSaved(true);
    }, 600);
    return () => clearTimeout(t);
  }, [text, upsert]);

  return (
    <div className={cx(card, 'overflow-hidden')}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 dark:border-white/10 px-4 py-2.5">
        <span className="flex-1 text-[0.74rem] text-zinc-500">{saved ? 'محفوظ على جهازك' : 'جارٍ الحفظ…'} · Markdown مدعوم (## عنوان، - نقطة، **غامق**)</span>
        <Button size="sm" variant="ghost" icon={preview ? <PenLine className="size-3.5" /> : <Eye className="size-3.5" />} onClick={() => setPreview((v) => !v)}>{preview ? 'تحرير' : 'معاينة'}</Button>
        <Button size="sm" variant="ghost" icon={<Printer className="size-3.5" />} onClick={() => printMarkdown(`ملاحظات: ${workspace!.title}`, text, workspace!.lang)}>طباعة</Button>
        <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => download(`ملاحظات - ${workspace!.title}.md`, text)}>.md</Button>
      </div>
      {preview ? (
        <div className="min-h-[60vh] px-6 py-5">{text.trim() ? <Markdown text={text} dir="auto" /> : <p className="text-[0.84rem] text-zinc-500">لا ملاحظات بعد.</p>}</div>
      ) : (
        <textarea aria-label="ملاحظاتي" className={cx(input, 'min-h-[60vh] rounded-none border-0 px-6 py-5 leading-[1.9] focus:ring-0')} value={text} onChange={(e) => setText(e.target.value)} placeholder="دوّن ملاحظاتك الشخصية، أسئلة الأستاذ في الحصة، وما تريد تذكره…" dir="auto" />
      )}
    </div>
  );
}
