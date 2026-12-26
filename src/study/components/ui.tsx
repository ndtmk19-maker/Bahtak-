import { Fragment, type ReactNode, useState } from 'react';
import { AlertTriangle, Info, Loader2, Sparkles } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const card = 'rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900/60';
export const input =
  'w-full rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2 text-[0.88rem] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none transition focus:border-zinc-900 dark:focus:border-white focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-white/15';
export const label = 'mb-1.5 block text-[0.76rem] font-bold text-zinc-700 dark:text-zinc-300';

export function PageHeader({ eyebrow, title, desc, actions }: { eyebrow?: string; title: string; desc?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 text-[0.72rem] font-bold tracking-wide text-zinc-500 dark:text-zinc-400">{eyebrow}</div>}
        <h1 className="font-serif text-[1.75rem] leading-tight font-bold text-zinc-950 dark:text-zinc-50 sm:text-[2rem]">{title}</h1>
        {desc && <p className="mt-1.5 max-w-[62ch] text-[0.86rem] leading-relaxed text-zinc-600 dark:text-zinc-400">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[0.95rem] font-bold text-zinc-900 dark:text-zinc-100">{children}</h2>
      {extra}
    </div>
  );
}

export function Empty({ icon, title, desc, action }: { icon: ReactNode; title: string; desc?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 dark:border-white/15 px-6 py-12 text-center">
      <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-black/5 dark:bg-white/10 text-zinc-700 dark:text-zinc-300 [&>svg]:size-6">{icon}</span>
      <h3 className="text-[0.95rem] font-bold text-zinc-900 dark:text-zinc-100">{title}</h3>
      {desc && <p className="mt-1 max-w-[46ch] text-[0.82rem] leading-relaxed text-zinc-500 dark:text-zinc-400">{desc}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ai'; children: ReactNode }) {
  const styles = {
    info: 'border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] text-zinc-700 dark:text-zinc-300',
    warn: 'border-amber-500/25 bg-amber-500/[0.07] text-amber-900 dark:text-amber-200',
    ai: 'border-violet-500/25 bg-violet-500/[0.06] text-violet-900 dark:text-violet-200',
  };
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'ai' ? Sparkles : Info;
  return (
    <div className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[0.8rem] leading-relaxed', styles[tone])}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Working({ label, detail }: { label: string; detail?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] px-4 py-3" role="status" aria-live="polite">
      <Loader2 className="size-4 animate-spin text-zinc-700 dark:text-zinc-300" />
      <div className="min-w-0">
        <div className="text-[0.84rem] font-semibold text-zinc-900 dark:text-zinc-100">{label}</div>
        {detail && <div className="truncate text-[0.74rem] text-zinc-500">{detail}</div>}
      </div>
    </div>
  );
}

export function Ring({ value, size = 64, stroke = 6, label: l }: { value: number | null; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={l ? `${l}: ${value == null ? 'غير متوفر' : `${Math.round(v)}%`}` : undefined}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-black/[0.07] dark:stroke-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          className="stroke-zinc-900 dark:stroke-white transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute text-[0.8rem] font-bold tabular-nums text-zinc-900 dark:text-white">{value == null ? '—' : `${Math.round(v)}`}</span>
    </div>
  );
}

export function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10', className)}>
      <div className="h-full rounded-full bg-zinc-900 dark:bg-white transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export function Pill({ children, tone = 'neutral', title }: { children: ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'ai' | 'solid'; title?: string }) {
  const t = {
    neutral: 'bg-black/5 text-zinc-700 dark:bg-white/10 dark:text-zinc-300',
    ok: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
    warn: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
    bad: 'bg-red-500/10 text-red-700 dark:text-red-300',
    ai: 'bg-violet-500/10 text-violet-800 dark:text-violet-300',
    solid: 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950',
  };
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.68rem] font-bold tabular-nums', t[tone])}>
      {children}
    </span>
  );
}

export function Tabs<T extends string>({ value, onChange, items, label: l }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; icon?: ReactNode; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={l} className="scroll-thin -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {items.map((it) => {
        const active = it.id === value;
        return (
          <button
            key={it.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(it.id)}
            className={cx(
              'flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[0.8rem] font-semibold transition cursor-pointer [&>svg]:size-4',
              active ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-xs' : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white',
            )}
          >
            {it.icon}
            {it.label}
            {it.count != null && it.count > 0 && <span className={cx('rounded-full px-1.5 text-[0.64rem] tabular-nums', active ? 'bg-white/20 dark:bg-black/10' : 'bg-black/5 dark:bg-white/10')}>{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export const isRtl = (lang?: string) => !lang || lang === 'ar';

// ── عارض Markdown آمن (عناصر React فقط، بلا HTML خام) ──
type RefClick = (ref: string) => void;

function inline(text: string, onRef?: RefClick, keyBase = ''): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[S\d+:p\d+\]|⟨إضافة⟩|⟦؟[^⟧]*?؟⟧|\{\{[^}]+\}\})/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={k} className="font-bold text-zinc-950 dark:text-white">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={k} className="rounded bg-black/5 dark:bg-white/10 px-1 font-mono text-[0.85em]">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('[S')) {
      const ref = tok.slice(1, -1);
      out.push(
        <button
          key={k}
          type="button"
          onClick={() => onRef?.(ref)}
          title="فتح الموضع في المصدر الأصلي"
          className="mx-0.5 inline-flex items-center rounded-md border border-black/10 dark:border-white/15 bg-black/[0.04] dark:bg-white/[0.06] px-1.5 align-middle font-mono text-[0.68rem] font-bold text-zinc-700 dark:text-zinc-300 hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
          dir="ltr"
        >
          {ref}
        </button>,
      );
    } else if (tok === '⟨إضافة⟩')
      out.push(
        <span key={k} title="معلومة تكميلية من الذكاء الاصطناعي — ليست من مصادرك" className="mx-0.5 inline-flex items-center gap-0.5 rounded-md bg-violet-500/10 px-1.5 align-middle text-[0.68rem] font-bold text-violet-700 dark:text-violet-300">
          <Sparkles className="size-3" /> إضافة
        </span>,
      );
    else if (tok.startsWith('⟦'))
      out.push(
        <mark key={k} title="مقطع غير مؤكد من قراءة الصورة/الخط — صححه في المصدر" className="rounded bg-amber-300/40 dark:bg-amber-400/25 px-0.5 text-inherit underline decoration-amber-600 decoration-dotted">
          {tok.slice(2, -2)}
        </mark>,
      );
    else if (tok.startsWith('{{')) out.push(<span key={k} className="rounded bg-zinc-900/10 dark:bg-white/15 px-1 font-bold">{tok.slice(2, -2)}</span>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, onRef, className, dir }: { text: string; onRef?: RefClick; className?: string; dir?: 'rtl' | 'ltr' | 'auto' }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      i++;
      continue;
    }
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length;
      const cls =
        lvl === 1
          ? 'mt-5 mb-2 font-serif text-[1.4rem] font-bold text-zinc-950 dark:text-white'
          : lvl === 2
            ? 'mt-5 mb-2 text-[1.05rem] font-bold text-zinc-950 dark:text-white border-b border-black/10 dark:border-white/10 pb-1.5'
            : 'mt-3 mb-1.5 text-[0.95rem] font-bold text-zinc-900 dark:text-zinc-100';
      blocks.push(
        <div key={key++} role="heading" aria-level={lvl} className={cls}>
          {inline(h[2], onRef, `h${key}`)}
        </div>,
      );
      i++;
      continue;
    }
    if (/^\|.*\|$/.test(t)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) {
        const r = lines[i].trim();
        if (!/^\|[\s:|-]+\|$/.test(r)) rows.push(r.slice(1, -1).split('|').map((c) => c.trim()));
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={key++} className="my-3 overflow-x-auto rounded-xl border border-black/10 dark:border-white/10">
          <table className="w-full border-collapse text-[0.82rem]">
            {head && (
              <thead className="bg-black/[0.04] dark:bg-white/[0.05]">
                <tr>{head.map((c, j) => <th key={j} className="border-b border-black/10 dark:border-white/10 px-3 py-2 text-start font-bold">{inline(c, onRef, `th${key}${j}`)}</th>)}</tr>
              </thead>
            )}
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-b border-black/5 dark:border-white/5 last:border-0">
                  {r.map((c, j) => <td key={j} className="px-3 py-2 align-top">{inline(c, onRef, `td${key}${ri}${j}`)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^([-*•]|\d+[.)])\s+/.test(t)) {
      const items: { depth: number; text: string; ordered: boolean }[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        const raw = lines[i];
        const depth = Math.min(3, Math.floor((raw.match(/^\s*/)?.[0].length || 0) / 2));
        items.push({ depth, ordered: /^\s*\d/.test(raw), text: raw.replace(/^\s*([-*•]|\d+[.)])\s+/, '') });
        i++;
      }
      const ordered = items[0]?.ordered;
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={key++} className={cx('my-2 space-y-1 ps-5', ordered ? 'list-decimal' : 'list-disc', 'marker:text-zinc-400')}>
          {items.map((it, j) => (
            <li key={j} style={{ marginInlineStart: it.depth * 16 }} className="leading-relaxed">
              {inline(it.text, onRef, `li${key}${j}`)}
            </li>
          ))}
        </List>,
      );
      continue;
    }
    // السطر الأول يُستهلك دائماً: صف جدول لم يكتمل بثّه بعد (يبدأ بـ | ولا ينتهي بها) كان يوقف التقدم ويجمّد الصفحة
    const para: string[] = [t];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\||\s*([-*•]|\d+[.)])\s)/.test(lines[i].trim())) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={key++} className="my-2 leading-[1.9]">
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(p, onRef, `p${key}${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return (
    <div dir={dir} className={cx('text-[0.9rem] text-zinc-800 dark:text-zinc-200', className)}>
      {blocks}
    </div>
  );
}

export function Disclosure({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-black/10 dark:border-white/10">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-start text-[0.82rem] font-bold cursor-pointer">
        {title}
        <span className={cx('text-zinc-400 transition', open && 'rotate-180')}>⌄</span>
      </button>
      {open && <div className="border-t border-black/10 dark:border-white/10 px-3.5 py-3">{children}</div>}
    </div>
  );
}

export function download(name: string, content: string | Blob, mime = 'text/plain;charset=utf-8') {
  const blob = typeof content === 'string' ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** طباعة محتوى Markdown في نافذة مستقلة بخطوط الهوية */
export function printMarkdown(title: string, md: string, lang = 'ar') {
  const w = window.open('', '_blank');
  if (!w) return false;
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const html = esc(md)
    .replace(/^### (.*)$/gm, '<h3>$1</h3>')
    .replace(/^## (.*)$/gm, '<h2>$1</h2>')
    .replace(/^# (.*)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/^\s*[-*•] (.*)$/gm, '<li>$1</li>')
    .replace(/⟨إضافة⟩/g, '<span class="ai">[إضافة]</span>')
    .replace(/\n{2,}/g, '<br/><br/>');
  w.document.write(
    `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(title)}</title><link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet"><style>body{font-family:'IBM Plex Sans Arabic',sans-serif;max-width:780px;margin:32px auto;padding:0 24px;line-height:1.9;color:#18181b}h1,h2{font-family:Amiri,serif}h2{border-bottom:1px solid #e4e4e7;padding-bottom:4px}.ai{color:#6d28d9;font-size:.8em}li{margin:2px 0}</style></head><body><h1>${esc(title)}</h1>${html}<script>setTimeout(()=>print(),600)</script></body></html>`,
  );
  w.document.close();
  return true;
}

export function fmtDate(ts: number) {
  return new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'short' }).format(ts);
}
export function relTime(ts: number) {
  const d = Math.round((Date.now() - ts) / 60000);
  if (d < 1) return 'الآن';
  if (d < 60) return `قبل ${d} د`;
  const h = Math.round(d / 60);
  if (h < 24) return `قبل ${h} سا`;
  const days = Math.round(h / 24);
  return days < 30 ? `قبل ${days} يوم` : fmtDate(ts);
}
