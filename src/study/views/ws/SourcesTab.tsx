import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, FileAudio, FileImage, FileText, Globe, Link2, Loader2, PenLine, RotateCcw, ScrollText, Sparkles, Trash2, Type, Upload, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useUI } from '../../../state/UIContext';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { useWs } from '../WorkspaceView';
import { ACCEPT, countUncertain, detectKind, ingestFile, ingestText, ingestTopic, ingestUrl, UNCERTAIN_RE } from '../../lib/ingest';
import { sourceLabels } from '../../lib/retrieval';
import type { Source } from '../../types';
import { card, cx, Empty, input, isRtl, label, Markdown, Notice, Pill, Tabs } from '../../components/ui';

type Mode = 'files' | 'paste' | 'url' | 'topic' | 'past';
interface Job {
  id: string;
  name: string;
  status: 'queued' | 'working' | 'done' | 'error' | 'dup';
  msg: string;
  pct?: number;
  file?: File;
}

const KIND_LABEL: Record<Source['kind'], string> = {
  pdf: 'PDF',
  docx: 'Word',
  pptx: 'PowerPoint',
  text: 'نص',
  image: 'صورة',
  audio: 'تسجيل',
  url: 'صفحة ويب',
  topic: 'مولّد',
  transcript: 'تفريغ',
  'past-exam': 'امتحان سابق',
};

export default function SourcesTab() {
  const { workspace, store, upsert, remove, ai, aiFail, log } = useStudy();
  const { sources } = useWorkspaceData(workspace!.id);
  const { focusRef, clearRef } = useWs();
  const ui = useUI();
  const [mode, setMode] = useState<Mode>('files');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState({ name: '', text: '' });
  const [url, setUrl] = useState('');
  const [topic, setTopic] = useState(workspace!.title);
  const [topicStream, setTopicStream] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusPage, setFocusPage] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pastRef = useRef<HTMLInputElement>(null);
  const labels = useMemo(() => sourceLabels(sources.filter((s) => s.kind !== 'past-exam')), [sources]);

  useEffect(() => {
    if (!focusRef) return;
    const m = focusRef.match(/^S(\d+):p(\d+)$/);
    if (m) {
      const src = sources.filter((s) => s.kind !== 'past-exam')[Number(m[1]) - 1];
      if (src) {
        setOpenId(src.id);
        setFocusPage(Number(m[2]));
      } else ui.toast('الإحالة تشير إلى مصدر غير موجود', { tone: 'error', description: focusRef });
    }
    clearRef();
  }, [focusRef, sources, clearRef, ui]);

  const setJob = (id: string, p: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j)));

  const runFiles = async (files: File[], asPastExam = false) => {
    const queued: Job[] = files.map((f) => ({ id: `${f.name}-${f.size}-${Math.random()}`, name: f.name, status: 'queued', msg: detectKind(f) ? 'في الانتظار' : 'صيغة غير مدعومة', file: f }));
    setJobs((js) => [...queued, ...js].slice(0, 20));
    let existing = [...store.sources];
    for (const job of queued) {
      const f = job.file!;
      setJob(job.id, { status: 'working', msg: 'بدء المعالجة…' });
      try {
        const res = await ingestFile(f, { workspaceId: workspace!.id, cfg: ai, lang: workspace!.lang, existing, asPastExam }, (msg, pct) => setJob(job.id, { msg, pct }));
        if (res.duplicateOf) {
          setJob(job.id, { status: 'dup', msg: 'الملف نفسه موجود مسبقاً في هذا الدرس — لم تتم معالجته مرة أخرى' });
          continue;
        }
        upsert('sources', res.source);
        existing = [...existing, res.source];
        log({ workspaceId: workspace!.id, kind: 'import' });
        setJob(job.id, {
          status: 'done',
          msg: `${res.source.pages.length} صفحة · ${res.source.uncertain ? `${res.source.uncertain} مقطع غير مؤكد يحتاج مراجعتك` : 'جاهز'}`,
          pct: 100,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'خطأ غير معروف';
        setJob(job.id, { status: 'error', msg });
        if (/مفتاح|Gemini|الوصول إلى خدمة/.test(msg)) aiFail(e);
      }
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) runFiles(files, mode === 'past');
  };

  const addPaste = async () => {
    if (paste.text.trim().length < 20) return ui.toast('النص قصير جداً', { tone: 'error' });
    const src = await ingestText(paste.text, paste.name || (mode === 'past' ? 'امتحان سابق' : 'نص ملصق'), workspace!.id, mode === 'past');
    if (sources.some((s) => s.hash === src.hash)) return ui.toast('هذا النص موجود مسبقاً', { tone: 'info' });
    upsert('sources', src);
    log({ workspaceId: workspace!.id, kind: 'import' });
    setPaste({ name: '', text: '' });
    ui.toast('تمت إضافة المصدر', { description: `${src.pages.length} جزء` });
  };

  const addUrl = async () => {
    setBusy(true);
    const id = `url-${Date.now()}`;
    setJobs((js) => [{ id, name: url, status: 'working', msg: 'جلب الصفحة…' }, ...js]);
    try {
      const src = await ingestUrl(url, workspace!.id, (msg) => setJob(id, { msg }));
      if (sources.some((s) => s.hash === src.hash)) setJob(id, { status: 'dup', msg: 'المحتوى نفسه موجود مسبقاً' });
      else {
        upsert('sources', src);
        log({ workspaceId: workspace!.id, kind: 'import' });
        setJob(id, { status: 'done', msg: `${src.pages.length} جزء` });
        setUrl('');
      }
    } catch (e) {
      setJob(id, { status: 'error', msg: e instanceof Error ? e.message : 'تعذر الجلب' });
    } finally {
      setBusy(false);
    }
  };

  const addTopic = async () => {
    if (!topic.trim()) return;
    setBusy(true);
    setTopicStream('');
    try {
      const src = await ingestTopic(topic.trim(), { workspaceId: workspace!.id, cfg: ai, lang: workspace!.lang, level: workspace!.level }, setTopicStream);
      upsert('sources', src);
      log({ workspaceId: workspace!.id, kind: 'import' });
      ui.toast('تم توليد مادة الدرس', { description: 'معلّمة بوضوح كمحتوى مولد بالذكاء الاصطناعي، وليست من ملفاتك.' });
      setTopicStream('');
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy(false);
    }
  };

  const open = sources.find((s) => s.id === openId) || null;
  const totalUncertain = sources.reduce((n, s) => n + s.uncertain, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <section className="flex flex-col gap-4">
        <div className={cx(card, 'p-4')}>
          <Tabs
            value={mode}
            onChange={setMode}
            label="طريقة الإضافة"
            items={[
              { id: 'files', label: 'ملفات', icon: <Upload /> },
              { id: 'paste', label: 'لصق نص', icon: <Type /> },
              { id: 'url', label: 'رابط', icon: <Link2 /> },
              { id: 'topic', label: 'العنوان فقط', icon: <Sparkles /> },
              { id: 'past', label: 'امتحان سابق', icon: <ScrollText /> },
            ]}
          />
          <div className="mt-4">
            {(mode === 'files' || mode === 'past') && (
              <>
                <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => e.target.files && runFiles(Array.from(e.target.files), mode === 'past')} />
                <input ref={pastRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => e.target.files && runFiles(Array.from(e.target.files), true)} />
                <button
                  type="button"
                  onClick={() => (mode === 'past' ? pastRef : fileRef).current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={onDrop}
                  className={cx(
                    'flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-9 text-center transition cursor-pointer',
                    drag ? 'border-zinc-900 bg-black/[0.04] dark:border-white dark:bg-white/[0.06]' : 'border-black/15 dark:border-white/15 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]',
                  )}
                >
                  <Upload className="size-6 text-zinc-500" />
                  <span className="text-[0.9rem] font-bold">{mode === 'past' ? 'ارفع امتحانات سابقة للمقياس' : 'اسحب ملفاتك هنا أو اضغط للاختيار'}</span>
                  <span className="max-w-[44ch] text-[0.74rem] leading-relaxed text-zinc-500">
                    {mode === 'past'
                      ? 'تُستعمل بنيتها وأسلوبها فقط لتوليد امتحانات تدريبية جديدة، ولا تدخل في ملخصات الدرس.'
                      : 'PDF (بما فيها الممسوحة ضوئياً)، Word، PowerPoint، TXT/Markdown، ترجمات SRT/VTT، صور الدروس والمطبوعات وخط اليد، وتسجيلات المحاضرات — عدة ملفات معاً.'}
                  </span>
                </button>
                {mode === 'past' && <p className="mt-2 text-[0.72rem] text-zinc-500">أو الصق نص الامتحان من تبويب «لصق نص» بعد اختيار «امتحان سابق».</p>}
              </>
            )}
            {(mode === 'paste' || mode === 'past') && (
              <div className={cx('flex flex-col gap-2.5', mode === 'past' && 'mt-4')}>
                <input className={input} placeholder={mode === 'past' ? 'عنوان الامتحان (مثال: امتحان جانفي 2024)' : 'اسم المصدر (اختياري)'} value={paste.name} onChange={(e) => setPaste({ ...paste, name: e.target.value })} />
                <textarea className={cx(input, 'min-h-40 leading-relaxed')} placeholder={mode === 'past' ? 'الصق نص الامتحان السابق هنا…' : 'الصق نص الدرس أو المحاضرة أو تفريغ فيديو هنا…'} value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} dir="auto" />
                <Button variant="primary" onClick={addPaste} disabled={!paste.text.trim()}>
                  إضافة {mode === 'past' ? 'الامتحان' : 'النص'}
                </Button>
              </div>
            )}
            {mode === 'url' && (
              <div className="flex flex-col gap-2.5">
                <label className={label} htmlFor="srcurl">رابط صفحة تعليمية (ويكيبيديا، درس منشور، مقال…)</label>
                <div className="flex gap-2">
                  <input id="srcurl" dir="ltr" className={input} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
                  <Button variant="primary" loading={busy} onClick={addUrl} disabled={!url.trim()} icon={<Globe className="size-4" />}>
                    جلب
                  </Button>
                </div>
                <p className="text-[0.72rem] leading-relaxed text-zinc-500">تُقرأ الصفحات العامة عبر قارئ Jina Reader المجاني. لا تُقرأ الصفحات المحمية بكلمة سر. لفيديوهات يوتيوب: انسخ التفريغ (Transcript) والصقه، أو ارفع ملف الترجمة SRT/VTT.</p>
              </div>
            )}
            {mode === 'topic' && (
              <div className="flex flex-col gap-2.5">
                <label className={label} htmlFor="srctopic">عنوان الدرس فقط</label>
                <input id="srctopic" className={input} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="مثال: الميزانية الافتتاحية في المحاسبة العامة" dir="auto" />
                <Notice tone="ai">سيُولَّد محتوى الدرس من المعرفة العامة للنموذج ويُعلَّم بوضوح كـ«مولّد بالذكاء الاصطناعي». قارنه دائماً بمقرر أستاذك، فقد يختلف عنه.</Notice>
                <Button variant="primary" loading={busy} onClick={addTopic} icon={<Sparkles className="size-4" />}>
                  توليد مادة الدرس
                </Button>
                {topicStream && (
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-black/10 dark:border-white/10 p-3 scroll-thin">
                    <Markdown text={topicStream} dir="auto" />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {jobs.length > 0 && (
          <div className={cx(card, 'divide-y divide-black/5 dark:divide-white/5')} aria-live="polite">
            {jobs.map((j) => (
              <div key={j.id} className="flex items-start gap-3 px-4 py-2.5">
                <span className="mt-0.5">
                  {j.status === 'working' ? <Loader2 className="size-4 animate-spin" /> : j.status === 'done' ? <Check className="size-4 text-emerald-600" /> : j.status === 'error' ? <AlertTriangle className="size-4 text-red-600" /> : j.status === 'dup' ? <Check className="size-4 text-zinc-400" /> : <span className="block size-4 rounded-full border-2 border-zinc-300" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[0.82rem] font-semibold">{j.name}</div>
                  <div className={cx('text-[0.72rem]', j.status === 'error' ? 'text-red-600 dark:text-red-400' : 'text-zinc-500')}>{j.msg}</div>
                  {j.status === 'working' && j.pct != null && <div className="mt-1 h-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10"><div className="h-full bg-zinc-900 dark:bg-white transition-[width]" style={{ width: `${j.pct}%` }} /></div>}
                </div>
                {j.status === 'error' && j.file && (
                  <button type="button" title="إعادة المحاولة" onClick={() => { setJobs((js) => js.filter((x) => x.id !== j.id)); runFiles([j.file!]); }} className="grid size-7 place-items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
                    <RotateCcw className="size-3.5" />
                  </button>
                )}
                {j.status !== 'working' && (
                  <button type="button" aria-label="إخفاء" onClick={() => setJobs((js) => js.filter((x) => x.id !== j.id))} className="grid size-7 place-items-center rounded-lg text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {totalUncertain > 0 && <Notice tone="warn">يوجد {totalUncertain} مقطعاً غير مؤكد من قراءة الصور أو الخط اليدوي (مظلل بالأصفر). صححها حتى تكون الملخصات والأسئلة دقيقة.</Notice>}

        <div className="flex flex-col gap-2">
          {sources.length === 0 ? (
            <Empty icon={<FileText />} title="لا مصادر بعد" desc="ارفع ملفات الدرس، الصق النص، أو اكتب العنوان فقط. يمكنك الجمع بين عدة مصادر في الدرس نفسه." />
          ) : (
            sources.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setOpenId(s.id);
                  setFocusPage(null);
                }}
                className={cx(card, 'flex items-center gap-3 px-3.5 py-3 text-start transition cursor-pointer', openId === s.id ? 'border-zinc-900 dark:border-white' : 'hover:border-black/25 dark:hover:border-white/25')}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-black/5 dark:bg-white/10 [&>svg]:size-4">
                  {s.kind === 'image' ? <FileImage /> : s.kind === 'audio' ? <FileAudio /> : s.kind === 'url' ? <Globe /> : s.kind === 'topic' ? <Sparkles /> : s.kind === 'past-exam' ? <ScrollText /> : <FileText />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    {labels.get(s.id) && <span className="font-mono text-[0.68rem] font-bold text-zinc-500" dir="ltr">{labels.get(s.id)}</span>}
                    <span className="truncate text-[0.84rem] font-bold">{s.name}</span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <Pill>{KIND_LABEL[s.kind]}</Pill>
                    <Pill>{s.pages.length} ص</Pill>
                    {s.origin === 'ai' && <Pill tone="ai">ذكاء اصطناعي</Pill>}
                    {s.uncertain > 0 && <Pill tone="warn">{s.uncertain} غير مؤكد</Pill>}
                    <span className="text-[0.66rem] text-zinc-400" dir="ltr">{s.method}</span>
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <section className="min-w-0">
        {open ? (
          <SourceViewer
            key={open.id}
            source={open}
            label={labels.get(open.id)}
            focusPage={focusPage}
            onSave={(pages) => upsert('sources', { ...open, pages, uncertain: countUncertain(pages) })}
            onDelete={async () => {
              if (await ui.confirm({ title: `حذف «${open.name}»؟`, confirmLabel: 'حذف', tone: 'danger' })) {
                remove('sources', open.id);
                setOpenId(null);
              }
            }}
            rtl={isRtl(workspace!.lang)}
          />
        ) : (
          <div className="hidden lg:block">
            <Empty icon={<FileText />} title="اختر مصدراً لمعاينته" desc="يمكنك قراءة النص المستخرج صفحة بصفحة، وتصحيح المقاطع غير المؤكدة، والوصول إلى أي إحالة [S1:p3] من الملخصات." />
          </div>
        )}
      </section>
    </div>
  );
}

function SourceViewer({ source, label: lbl, focusPage, onSave, onDelete }: { source: Source; label?: string; focusPage: number | null; onSave: (pages: Source['pages']) => void; onDelete: () => void; rtl: boolean }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const refs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (focusPage == null) return;
    const el = refs.current[focusPage];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.remove('page-flash');
      void el.offsetWidth;
      el.classList.add('page-flash');
    }
  }, [focusPage]);

  const save = (n: number) => {
    onSave(source.pages.map((p) => (p.n === n ? { ...p, text: draft } : p)));
    setEditing(null);
  };
  const acceptAll = (n: number) => onSave(source.pages.map((p) => (p.n === n ? { ...p, text: p.text.replace(UNCERTAIN_RE, '$1') } : p)));

  return (
    <div className={cx(card, 'flex max-h-[calc(100dvh-220px)] min-h-80 flex-col overflow-hidden lg:sticky lg:top-16')}>
      <div className="flex items-center gap-2 border-b border-black/10 dark:border-white/10 px-4 py-3">
        {lbl && <span className="font-mono text-[0.72rem] font-bold text-zinc-500" dir="ltr">{lbl}</span>}
        <h3 className="min-w-0 flex-1 truncate text-[0.9rem] font-bold">{source.name}</h3>
        <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={onDelete}>
          حذف
        </Button>
      </div>
      {source.origin === 'ai' && (
        <div className="px-4 pt-3">
          <Notice tone="ai">هذا المصدر مولّد بالذكاء الاصطناعي من عنوان الدرس، وليس من ملفاتك. تحقق منه مع مقررك.</Notice>
        </div>
      )}
      <div className="scroll-thin flex-1 overflow-y-auto px-4 py-3">
        {source.pages.map((p) => {
          const unc = p.text.match(UNCERTAIN_RE)?.length || 0;
          return (
            <div key={p.n} ref={(el) => { refs.current[p.n] = el; }} className="mb-4 scroll-mt-4 rounded-xl border border-black/[0.06] dark:border-white/[0.06] p-3">
              <div className="mb-2 flex items-center gap-2">
                <Pill>{source.kind === 'pptx' ? 'شريحة' : 'صفحة'} {p.n}</Pill>
                {unc > 0 && <Pill tone="warn">{unc} غير مؤكد</Pill>}
                <span className="flex-1" />
                {editing === p.n ? (
                  <>
                    <Button size="sm" variant="primary" onClick={() => save(p.n)}>حفظ</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>إلغاء</Button>
                  </>
                ) : (
                  <>
                    {unc > 0 && (
                      <Button size="sm" variant="ghost" icon={<Check className="size-3.5" />} onClick={() => acceptAll(p.n)} title="اعتماد كل المقاطع المظللة كما هي">
                        اعتماد
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<PenLine className="size-3.5" />}
                      onClick={() => {
                        setEditing(p.n);
                        setDraft(p.text);
                      }}
                    >
                      تصحيح
                    </Button>
                  </>
                )}
              </div>
              {editing === p.n ? (
                <>
                  <textarea className={cx(input, 'min-h-60 font-mono text-[0.82rem] leading-relaxed')} value={draft} onChange={(e) => setDraft(e.target.value)} dir="auto" autoFocus />
                  <p className="mt-1 text-[0.7rem] text-zinc-500">المقاطع غير المؤكدة مكتوبة بين ⟦؟ و ؟⟧ — صحح النص ثم احذف العلامتين.</p>
                </>
              ) : (
                <Markdown text={p.text} dir="auto" className="text-[0.86rem]" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
