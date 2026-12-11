import { useMemo, useState } from 'react';
import { FileSearch, ImagePlus, Layers, Pencil, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal, ModalHeader } from '../../../components/ui/Modal';
import { useUI } from '../../../state/UIContext';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { extractDefinitionCards, generateCards } from '../../lib/generators';
import { dueQueue, newCardState, retrievability } from '../../lib/srs';
import { uid } from '../../lib/db';
import type { Card, CardKind } from '../../types';
import { CardReviewer, clozeFront } from '../../components/CardReviewer';
import { card, cx, Empty, input, label, Pill, Working } from '../../components/ui';

const KINDS: Record<CardKind, string> = { basic: 'سؤال/جواب', cloze: 'إخفاء كلمة', formula: 'صيغة', compare: 'مقارنة', image: 'صورة' };

export default function CardsTab() {
  const { workspace, upsert, upsertMany, remove, ai, aiFail } = useStudy();
  const { contentSources, cards } = useWorkspaceData(workspace!.id);
  const ui = useUI();
  const [reviewing, setReviewing] = useState<Card[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(20);
  const [focus, setFocus] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'due' | 'new' | 'weak'>('all');
  const [edit, setEdit] = useState<Card | null>(null);
  const due = useMemo(() => dueQueue(cards), [cards]);
  const now = Date.now();

  const shown = cards
    .filter((c) => (filter === 'due' ? c.state !== 'new' && c.due <= now : filter === 'new' ? c.state === 'new' : filter === 'weak' ? c.lapses > 0 || (c.state !== 'new' && retrievability(c) < 0.8) : true))
    .filter((c) => !q || `${c.front} ${c.back} ${c.concept}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.due - b.due);

  const gen = async () => {
    setBusy(true);
    try {
      const made = await generateCards(ai, contentSources, { count, lang: workspace!.lang, focus: focus || undefined, avoid: cards.map((c) => c.front) }, workspace!.id);
      upsertMany('cards', made);
      ui.toast(`أضيفت ${made.length} بطاقة`, { description: 'ابدأ المراجعة الآن؛ ستُجدول البطاقات تلقائياً حسب أدائك.' });
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy(false);
    }
  };

  const extract = () => {
    const existing = new Set(cards.map((c) => c.front.trim()));
    const made = extractDefinitionCards(contentSources, workspace!.id).filter((c) => !existing.has(c.front.trim()));
    if (!made.length) return ui.toast('لم يُعثر على تعاريف بصيغة واضحة', { tone: 'info', description: 'يبحث المستخرج عن أنماط مثل «المصطلح: التعريف» أو «X هو…». جرّب التوليد بالذكاء الاصطناعي.' });
    upsertMany('cards', made);
    ui.toast(`استُخرجت ${made.length} بطاقة تعريف من مصادرك`, { description: 'دون ذكاء اصطناعي ودون إنترنت.' });
  };

  if (reviewing) return <CardReviewer queue={reviewing} onDone={() => setReviewing(null)} />;
  if (busy) return <Working label="توليد البطاقات…" detail="بطاقة واحدة لكل معلومة، مع إحالة إلى المصدر" />;

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4">
        <div className={cx(card, 'p-4 text-center')}>
          <div className="font-serif text-[2.4rem] leading-none font-bold tabular-nums">{due.length}</div>
          <div className="mt-1 text-[0.78rem] text-zinc-500">بطاقة للمراجعة الآن (مستحقة + جديدة)</div>
          <Button variant="primary" block className="mt-4" icon={<Play className="size-4" />} disabled={!due.length} onClick={() => setReviewing(due)}>
            ابدأ المراجعة
          </Button>
          {cards.length > 0 && (
            <Button variant="ghost" block className="mt-1.5" onClick={() => setReviewing([...cards].sort(() => Math.random() - 0.5).slice(0, 30))}>
              مراجعة حرة (30 بطاقة)
            </Button>
          )}
        </div>
        <div className={cx(card, 'p-4')}>
          <div className="grid grid-cols-[1fr_90px] gap-2">
            <div>
              <label className={label} htmlFor="cfocus">التركيز (اختياري)</label>
              <input id="cfocus" className={input} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="الصيغ فقط…" dir="auto" />
            </div>
            <div>
              <label className={label} htmlFor="ccount">العدد</label>
              <select id="ccount" className={input} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[10, 20, 30, 40].map((n) => <option key={n}>{n}</option>)}
              </select>
            </div>
          </div>
          <Button variant="primary" block className="mt-3" icon={<Sparkles className="size-4" />} onClick={gen}>توليد بالذكاء الاصطناعي</Button>
          <Button block className="mt-2" icon={<FileSearch className="size-4" />} onClick={extract} disabled={!contentSources.length}>استخراج التعاريف (بلا إنترنت)</Button>
          <Button block variant="ghost" className="mt-2" icon={<Plus className="size-4" />} onClick={() => setEdit({ id: uid('card'), workspaceId: workspace!.id, kind: 'basic', front: '', back: '', concept: '', origin: 'source', createdAt: Date.now(), ...newCardState() })}>
            بطاقة يدوية
          </Button>
        </div>
      </aside>

      <section className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input className={cx(input, 'max-w-xs')} placeholder="بحث في البطاقات…" value={q} onChange={(e) => setQ(e.target.value)} />
          {(['all', 'due', 'new', 'weak'] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cx('rounded-full px-3 py-1 text-[0.74rem] font-semibold cursor-pointer', filter === f ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'bg-black/5 dark:bg-white/10')}>
              {{ all: `الكل ${cards.length}`, due: 'مستحقة', new: 'جديدة', weak: 'ضعيفة' }[f]}
            </button>
          ))}
        </div>
        {shown.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {shown.slice(0, 200).map((c) => {
              const r = retrievability(c);
              return (
                <div key={c.id} className={cx(card, 'group p-3.5')}>
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <Pill>{KINDS[c.kind]}</Pill>
                    {c.origin === 'ai' && <Pill tone="ai">مكمّلة</Pill>}
                    <span className="flex-1" />
                    <button type="button" aria-label="تعديل" onClick={() => setEdit(c)} className="grid size-7 place-items-center rounded-lg text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"><Pencil className="size-3.5" /></button>
                    <button type="button" aria-label="حذف" onClick={() => remove('cards', c.id)} className="grid size-7 place-items-center rounded-lg text-zinc-400 hover:bg-red-500/10 hover:text-red-600 cursor-pointer"><Trash2 className="size-3.5" /></button>
                  </div>
                  <div className="line-clamp-2 text-[0.86rem] font-bold" dir="auto">{c.kind === 'cloze' ? clozeFront(c.front) : c.front}</div>
                  <div className="mt-0.5 line-clamp-2 text-[0.78rem] text-zinc-500" dir="auto">{c.back}</div>
                  <div className="mt-2 flex items-center gap-2 text-[0.66rem] text-zinc-400">
                    <span>{c.state === 'new' ? 'لم تُراجع' : `تذكّر ${Math.round(r * 100)}%`}</span>
                    {c.state !== 'new' && <span>· المراجعة {new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'short' }).format(c.due)}</span>}
                    {c.lapses > 0 && <span>· نُسيت {c.lapses}×</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty icon={<Layers />} title={cards.length ? 'لا بطاقات بهذا التصفية' : 'لا بطاقات بعد'} desc="ولّد بطاقات من مصادرك، أو استخرج التعاريف، أو أنشئ بطاقاتك الخاصة (بما فيها بطاقات الصور والصيغ)." />
        )}
      </section>

      <CardEditor
        value={edit}
        onClose={() => setEdit(null)}
        onSave={(c) => {
          upsert('cards', c);
          setEdit(null);
        }}
      />
    </div>
  );
}

function CardEditor({ value, onClose, onSave }: { value: Card | null; onClose: () => void; onSave: (c: Card) => void }) {
  const [c, setC] = useState<Card | null>(value);
  const [lastId, setLastId] = useState(value?.id);
  if (value?.id !== lastId) {
    setLastId(value?.id);
    setC(value);
  }
  const pickImage = (f: File) => {
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = () => {
      // تصغير الصورة إلى 900px للحفاظ على مساحة التخزين المحلي
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = img.width * scale;
      cv.height = img.height * scale;
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      setC((x) => (x ? { ...x, kind: 'image', imageDataUrl: cv.toDataURL('image/jpeg', 0.82) } : x));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };
  return (
    <Modal open={!!value} onClose={onClose} labelledBy="card-ed">
      <ModalHeader id="card-ed" title="بطاقة" subtitle="معلومة واحدة لكل بطاقة تجعل المراجعة أكثر فعالية" icon={<Layers />} onClose={onClose} />
      {c && (
        <form
          className="flex flex-col gap-3 px-5 py-5 sm:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!c.front.trim() || (!c.back.trim() && c.kind !== 'cloze')) return;
            if (c.kind === 'cloze' && !/\{\{.+?\}\}/.test(c.front)) return alert('ضع الكلمة المخفية بين {{ و }}');
            const back = c.kind === 'cloze' ? c.front.match(/\{\{(.+?)\}\}/)?.[1] || '' : c.back;
            onSave({ ...c, back, concept: c.concept.trim() || c.front.slice(0, 40) });
          }}
        >
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(KINDS) as CardKind[]).map((k) => (
              <button key={k} type="button" aria-pressed={c.kind === k} onClick={() => setC({ ...c, kind: k })} className={cx('rounded-full px-3 py-1 text-[0.74rem] font-semibold cursor-pointer', c.kind === k ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'bg-black/5 dark:bg-white/10')}>
                {KINDS[k]}
              </button>
            ))}
          </div>
          <div>
            <label className={label} htmlFor="cfront">{c.kind === 'cloze' ? 'الجملة مع {{الكلمة المخفية}}' : c.kind === 'formula' ? 'الصيغة أو اسمها' : 'الوجه (سؤال/مصطلح)'}</label>
            <textarea id="cfront" data-autofocus className={cx(input, 'min-h-20')} value={c.front} onChange={(e) => setC({ ...c, front: e.target.value })} dir="auto" />
          </div>
          {c.kind !== 'cloze' && (
            <div>
              <label className={label} htmlFor="cback">الظهر (الإجابة)</label>
              <textarea id="cback" className={cx(input, 'min-h-20')} value={c.back} onChange={(e) => setC({ ...c, back: e.target.value })} dir="auto" />
            </div>
          )}
          <div>
            <label className={label} htmlFor="cconcept">المفهوم (لتتبع الإتقان)</label>
            <input id="cconcept" className={input} value={c.concept} onChange={(e) => setC({ ...c, concept: e.target.value })} dir="auto" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[0.8rem] font-semibold">
            <ImagePlus className="size-4" /> {c.imageDataUrl ? 'تغيير الصورة' : 'إضافة صورة (مخطط، شكل، خريطة)'}
            <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && pickImage(e.target.files[0])} />
          </label>
          {c.imageDataUrl && <img src={c.imageDataUrl} alt="" className="max-h-40 rounded-xl object-contain" />}
          <div className="flex justify-end">
            <Button type="submit" variant="primary">حفظ</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
