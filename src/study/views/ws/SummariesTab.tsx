import { useMemo, useState } from 'react';
import { Copy, Download, PenLine, Printer, RefreshCw, ScrollText, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Switch } from '../../../components/ui/Controls';
import { useUI } from '../../../state/UIContext';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { useWs } from '../WorkspaceView';
import { SUMMARY_MODES, summaryPrompt } from '../../lib/generators';
import { aiText } from '../../lib/ai';
import { uid } from '../../lib/db';
import type { Summary, SummaryMode, SummaryOptions } from '../../types';
import { card, cx, download, Empty, input, isRtl, label, Markdown, Notice, Pill, printMarkdown, relTime } from '../../components/ui';

export default function SummariesTab() {
  const { workspace, upsert, remove, ai, aiFail, log } = useStudy();
  const { contentSources, summaries } = useWorkspaceData(workspace!.id);
  const { openRef } = useWs();
  const ui = useUI();
  const [mode, setMode] = useState<SummaryMode>('exam');
  const [opts, setOpts] = useState<SummaryOptions>({ length: 'medium', lang: workspace!.lang, style: 'professor', examples: true, format: 'prose', focus: '' });
  const [stream, setStream] = useState('');
  const [running, setRunning] = useState(false);
  const [selId, setSelId] = useState<string | null>(summaries[0]?.id || null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [sectionBusy, setSectionBusy] = useState<string | null>(null);
  const sel = summaries.find((s) => s.id === selId) || null;
  const sections = useMemo(() => (sel ? Array.from(sel.content.matchAll(/^##\s+(.+)$/gm)).map((m) => m[1].trim()) : []), [sel]);

  const generate = async () => {
    setRunning(true);
    setStream('');
    setEditing(false);
    try {
      const { prompt } = summaryPrompt(contentSources, mode, opts, workspace!.level);
      const content = await aiText(ai, prompt, { onChunk: setStream, maxTokens: opts.length === 'long' ? 9000 : 6000, temperature: 0.3 });
      const s: Summary = { id: uid('sum'), workspaceId: workspace!.id, mode, title: SUMMARY_MODES[mode].label, content, options: opts, createdAt: Date.now(), updatedAt: Date.now() };
      upsert('summaries', s);
      log({ workspaceId: workspace!.id, kind: 'summary' });
      setSelId(s.id);
      setStream('');
    } catch (e) {
      aiFail(e);
    } finally {
      setRunning(false);
    }
  };

  const regenSection = async (title: string) => {
    if (!sel) return;
    setSectionBusy(title);
    try {
      const { prompt } = summaryPrompt(contentSources, sel.mode, sel.options, workspace!.level, title);
      const fresh = (await aiText(ai, `${prompt}\n\nابدأ مباشرة بالعنوان «## ${title}» ثم محتواه فقط، دون أقسام أخرى.`, { maxTokens: 2500, temperature: 0.5 })).trim();
      const body = fresh.replace(/^##\s+.+\n?/, '');
      const lines = sel.content.split('\n');
      const start = lines.findIndex((l) => /^##\s+/.test(l) && l.replace(/^##\s+/, '').trim() === title);
      if (start < 0) return;
      let end = lines.findIndex((l, i) => i > start && /^#{1,2}\s+/.test(l));
      if (end < 0) end = lines.length;
      const next = [...lines.slice(0, start + 1), body.trim(), '', ...lines.slice(end)].join('\n');
      upsert('summaries', { ...sel, content: next, updatedAt: Date.now() });
      ui.toast('أعيد توليد القسم', { description: title });
    } catch (e) {
      aiFail(e);
    } finally {
      setSectionBusy(null);
    }
  };

  const rtl = isRtl(opts.lang);

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4">
        <div className={cx(card, 'p-4')}>
          <div className={label}>نوع الملخص</div>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="نوع الملخص">
            {(Object.keys(SUMMARY_MODES) as SummaryMode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cx('rounded-xl border px-2.5 py-2 text-start transition cursor-pointer', mode === m ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25')}
              >
                <span className="block text-[0.76rem] font-bold leading-tight">{SUMMARY_MODES[m].label}</span>
                <span className={cx('block text-[0.64rem] leading-tight', mode === m ? 'opacity-70' : 'text-zinc-500')}>{SUMMARY_MODES[m].hint}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div>
              <label className={label} htmlFor="slen">الطول</label>
              <select id="slen" className={input} value={opts.length} onChange={(e) => setOpts({ ...opts, length: e.target.value as SummaryOptions['length'] })}>
                <option value="short">مختصر</option>
                <option value="medium">متوسط</option>
                <option value="long">مفصل</option>
              </select>
            </div>
            <div>
              <label className={label} htmlFor="slang">اللغة</label>
              <select id="slang" className={input} value={opts.lang} onChange={(e) => setOpts({ ...opts, lang: e.target.value as SummaryOptions['lang'] })}>
                <option value="ar">العربية</option>
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className={label} htmlFor="sstyle">أسلوب الشرح</label>
              <select id="sstyle" className={input} value={opts.style} onChange={(e) => setOpts({ ...opts, style: e.target.value as SummaryOptions['style'] })}>
                <option value="professor">أستاذ جامعي</option>
                <option value="friend">صديق</option>
                <option value="examples">بالأمثلة</option>
                <option value="steps">خطوة بخطوة</option>
              </select>
            </div>
            <div>
              <label className={label} htmlFor="sfmt">الشكل</label>
              <select id="sfmt" className={input} value={opts.format} onChange={(e) => setOpts({ ...opts, format: e.target.value as SummaryOptions['format'] })}>
                <option value="prose">فقرات</option>
                <option value="bullets">نقاط</option>
                <option value="table">جداول</option>
              </select>
            </div>
          </div>
          <div className="mt-2.5">
            <label className={label} htmlFor="sfocus">التركيز على أقسام معينة (اختياري)</label>
            <input id="sfocus" className={input} value={opts.focus} onChange={(e) => setOpts({ ...opts, focus: e.target.value })} placeholder="مثال: المرونة التقاطعية فقط" dir="auto" />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-[0.8rem] font-semibold">أمثلة توضيحية</span>
            <Switch checked={opts.examples} onChange={(v) => setOpts({ ...opts, examples: v })} label="أمثلة توضيحية" />
          </div>
          {!contentSources.length && <div className="mt-3"><Notice tone="warn">لا توجد مصادر في هذا الدرس؛ سيكون الملخص من المعرفة العامة للنموذج دون إحالات.</Notice></div>}
          <Button variant="primary" block className="mt-4" loading={running} icon={<Sparkles className="size-4" />} onClick={generate}>
            إنشاء الملخص
          </Button>
        </div>

        {summaries.length > 0 && (
          <div className={cx(card, 'divide-y divide-black/5 dark:divide-white/5')}>
            {summaries.map((s) => (
              <button key={s.id} type="button" onClick={() => { setSelId(s.id); setEditing(false); }} className={cx('flex w-full items-center gap-2 px-4 py-2.5 text-start cursor-pointer', selId === s.id ? 'bg-black/[0.04] dark:bg-white/[0.06]' : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]')}>
                <ScrollText className="size-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 truncate text-[0.82rem] font-semibold">{s.title}</span>
                <span className="text-[0.66rem] text-zinc-400">{relTime(s.updatedAt)}</span>
              </button>
            ))}
          </div>
        )}
      </aside>

      <section className="min-w-0">
        {running || stream ? (
          <article className={cx(card, 'px-5 py-5 sm:px-7')} aria-busy={running}>
            <div className="mb-3 flex items-center gap-2 text-[0.78rem] font-semibold text-zinc-500">
              <RefreshCw className="size-3.5 animate-spin" /> يُكتب الآن: {SUMMARY_MODES[mode].label}
            </div>
            <Markdown text={stream || '…'} dir={rtl ? 'rtl' : 'ltr'} onRef={openRef} />
          </article>
        ) : sel ? (
          <article className={cx(card, 'overflow-hidden')}>
            <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 dark:border-white/10 px-4 py-2.5">
              <h2 className="min-w-0 flex-1 truncate text-[0.95rem] font-bold">{sel.title}</h2>
              {editing ? (
                <>
                  <Button size="sm" variant="primary" onClick={() => { upsert('summaries', { ...sel, content: draft, updatedAt: Date.now() }); setEditing(false); }}>حفظ</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>إلغاء</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="ghost" icon={<PenLine className="size-3.5" />} onClick={() => { setDraft(sel.content); setEditing(true); }}>تحرير</Button>
                  <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => navigator.clipboard.writeText(sel.content).then(() => ui.toast('تم النسخ'))}>نسخ</Button>
                  <Button size="sm" variant="ghost" icon={<Printer className="size-3.5" />} onClick={() => printMarkdown(`${workspace!.title} — ${sel.title}`, sel.content, sel.options.lang)}>طباعة</Button>
                  <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => download(`${workspace!.title} - ${sel.title}.md`, sel.content)}>.md</Button>
                  <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={async () => { if (await ui.confirm({ title: 'حذف الملخص؟', confirmLabel: 'حذف', tone: 'danger' })) { remove('summaries', sel.id); setSelId(null); } }} />
                </>
              )}
            </div>
            {sections.length > 0 && !editing && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-black/5 dark:border-white/5 px-4 py-2">
                <span className="text-[0.7rem] font-semibold text-zinc-500">إعادة توليد قسم:</span>
                {sections.map((t) => (
                  <button key={t} type="button" disabled={!!sectionBusy} onClick={() => regenSection(t)} className="inline-flex items-center gap-1 rounded-full border border-black/10 dark:border-white/10 px-2 py-0.5 text-[0.68rem] font-semibold hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer">
                    <RefreshCw className={cx('size-3', sectionBusy === t && 'animate-spin')} />
                    <span className="max-w-[16ch] truncate">{t}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="px-5 py-4 sm:px-7">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {contentSources.length ? <Pill>مؤرض بـ {contentSources.length} مصدر</Pill> : <Pill tone="ai">من المعرفة العامة</Pill>}
                <Pill tone="ai">⟨إضافة⟩ = معلومة تكميلية ليست من مصادرك</Pill>
              </div>
              {editing ? (
                <textarea className={cx(input, 'min-h-[60vh] font-mono text-[0.84rem] leading-relaxed')} value={draft} onChange={(e) => setDraft(e.target.value)} dir="auto" />
              ) : (
                <Markdown text={sel.content} dir={isRtl(sel.options.lang) ? 'rtl' : 'ltr'} onRef={openRef} />
              )}
            </div>
          </article>
        ) : (
          <Empty icon={<ScrollText />} title="لا ملخصات بعد" desc="اختر نوع الملخص واضبط الخيارات ثم اضغط «إنشاء الملخص». كل معلومة من مصادرك تحمل إحالة إلى صفحتها." />
        )}
      </section>
    </div>
  );
}
