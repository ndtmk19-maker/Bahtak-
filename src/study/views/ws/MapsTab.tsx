import { useMemo, useRef, useState } from 'react';
import { Download, Lightbulb, Maximize2, Minus, Network, Plus, Sparkles, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useUI } from '../../../state/UIContext';
import { useStudy, useWorkspaceData } from '../../StudyContext';
import { explainNode, generateMap, MAP_KINDS } from '../../lib/generators';
import { uid } from '../../lib/db';
import { newCardState } from '../../lib/srs';
import type { MapKind, MapNode, MindMap } from '../../types';
import { card, cx, download, Empty, input, label, Markdown, Pill, Working } from '../../components/ui';

const COL = 250;
const ROW = 48;
const nodeW = (l: string) => Math.min(210, 30 + Math.min(l.length, 30) * 7.4);

interface Laid {
  node: MapNode;
  x: number;
  y: number;
  w: number;
  depth: number;
  parent?: Laid;
  hasKids: boolean;
}

function layout(root: MapNode, collapsed: Set<string>, rtl: boolean) {
  const out: Laid[] = [];
  let leaf = 0;
  let maxDepth = 0;
  const walk = (n: MapNode, depth: number, parent?: Laid): Laid => {
    maxDepth = Math.max(maxDepth, depth);
    const self: Laid = { node: n, x: 0, y: 0, w: nodeW(n.label), depth, parent, hasKids: n.children.length > 0 };
    out.push(self);
    const kids = collapsed.has(n.id) ? [] : n.children;
    if (!kids.length) self.y = leaf++ * ROW;
    else {
      const laid = kids.map((k) => walk(k, depth + 1, self));
      self.y = (laid[0].y + laid[laid.length - 1].y) / 2;
    }
    return self;
  };
  walk(root, 0);
  const width = (maxDepth + 1) * COL;
  out.forEach((l) => (l.x = rtl ? width - l.depth * COL - l.w - 20 : l.depth * COL + 20));
  return { nodes: out, width, height: Math.max(1, leaf) * ROW + 40 };
}

const findPath = (root: MapNode, id: string, path: MapNode[] = []): MapNode[] | null => {
  if (root.id === id) return [...path, root];
  for (const c of root.children) {
    const r = findPath(c, id, [...path, root]);
    if (r) return r;
  }
  return null;
};
const mapTree = (n: MapNode, id: string, fn: (n: MapNode) => MapNode | null): MapNode | null => {
  if (n.id === id) return fn(n);
  return { ...n, children: n.children.map((c) => mapTree(c, id, fn)).filter((c): c is MapNode => !!c) };
};
const toOutline = (n: MapNode, d = 0): string => `${'  '.repeat(d)}- ${n.label}${n.note ? ` — ${n.note}` : ''}\n${n.children.map((c) => toOutline(c, d + 1)).join('')}`;

export default function MapsTab() {
  const { workspace, upsert, upsertMany, remove, ai, aiFail } = useStudy();
  const { contentSources, maps } = useWorkspaceData(workspace!.id);
  const ui = useUI();
  const [kind, setKind] = useState<MapKind>('mind');
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [selId, setSelId] = useState<string | null>(maps[0]?.id || null);
  const sel = maps.find((m) => m.id === selId) || null;

  const create = async () => {
    setBusy(true);
    try {
      const root = await generateMap(ai, contentSources, kind, workspace!.lang, focus || undefined);
      const m: MindMap = { id: uid('map'), workspaceId: workspace!.id, kind, title: root.label, root, createdAt: Date.now() };
      upsert('maps', m);
      setSelId(m.id);
    } catch (e) {
      aiFail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={cx(card, 'flex flex-wrap items-end gap-3 p-4')}>
        <div className="min-w-40">
          <label className={label} htmlFor="mkind">نوع المخطط</label>
          <select id="mkind" className={input} value={kind} onChange={(e) => setKind(e.target.value as MapKind)}>
            {(Object.keys(MAP_KINDS) as MapKind[]).map((k) => <option key={k} value={k}>{MAP_KINDS[k].label}</option>)}
          </select>
        </div>
        <div className="min-w-48 flex-1">
          <label className={label} htmlFor="mfocus">التركيز (اختياري)</label>
          <input id="mfocus" className={input} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="مثال: مراحل إعداد الميزانية" dir="auto" />
        </div>
        <Button variant="primary" loading={busy} icon={<Sparkles className="size-4" />} onClick={create}>إنشاء</Button>
        {maps.length > 0 && (
          <select aria-label="المخططات المحفوظة" className={cx(input, 'max-w-60')} value={selId || ''} onChange={(e) => setSelId(e.target.value)}>
            {maps.map((m) => <option key={m.id} value={m.id}>{MAP_KINDS[m.kind].label}: {m.title}</option>)}
          </select>
        )}
      </div>
      {busy ? (
        <Working label="رسم المخطط من مصادرك…" />
      ) : sel ? (
        <MapView
          key={sel.id}
          map={sel}
          onChange={(root) => upsert('maps', { ...sel, root, title: root.label })}
          onDelete={async () => {
            if (await ui.confirm({ title: 'حذف المخطط؟', confirmLabel: 'حذف', tone: 'danger' })) {
              remove('maps', sel.id);
              setSelId(null);
            }
          }}
          onExplain={(label2, path) => explainNode(ai, contentSources, label2, workspace!.lang, path)}
          onAiFail={aiFail}
          onMakeCard={(front, back, concept) => {
            upsertMany('cards', [{ id: uid('card'), workspaceId: workspace!.id, kind: 'basic', front, back, concept, origin: contentSources.length ? 'source' : 'ai', createdAt: Date.now(), ...newCardState() }]);
            ui.toast('أضيفت بطاقة', { description: front });
          }}
          rtl={workspace!.lang === 'ar'}
        />
      ) : (
        <Empty icon={<Network />} title="لا مخططات بعد" desc="خريطة ذهنية، خريطة مفاهيم، خط زمني، مراحل، تصنيف هرمي، أو مقارنة — كلها تفاعلية: افتح وأغلق الفروع، كبّر، عدّل، واطلب شرح أي مفهوم." />
      )}
    </div>
  );
}

type Explained = Awaited<ReturnType<typeof explainNode>>;

export function MapView({ map, onChange, onDelete, onExplain, onAiFail, onMakeCard, rtl }: { map: MindMap; onChange: (r: MapNode) => void; onDelete: () => void; onExplain: (l: string, p: string[]) => Promise<Explained>; onAiFail: (e: unknown) => void; onMakeCard: (f: string, b: string, c: string) => void; rtl: boolean }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState<string | null>(map.root.id);
  const [explained, setExplained] = useState<Record<string, Explained>>({});
  const [explaining, setExplaining] = useState(false);
  const [showAns, setShowAns] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const L = useMemo(() => layout(map.root, collapsed, rtl), [map.root, collapsed, rtl]);
  const path = active ? findPath(map.root, active) : null;
  const node = path?.[path.length - 1] || null;

  const toggle = (id: string) => setCollapsed((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const exportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(L.width + 40));
    clone.setAttribute('height', String(L.height + 40));
    clone.querySelector('g')?.setAttribute('transform', 'translate(20,20)');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = 'text{font-family:"IBM Plex Sans Arabic",sans-serif;font-size:13px;fill:#18181b}rect{fill:#fff;stroke:#d4d4d8}path{stroke:#a1a1aa;fill:none}';
    clone.insertBefore(style, clone.firstChild);
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = (L.width + 40) * 2;
      c.height = (L.height + 40) * 2;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0);
      c.toBlob((b) => b && download(`${map.title}.png`, b));
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };

  const explain = async () => {
    if (!node || !path) return;
    setExplaining(true);
    setShowAns(false);
    try {
      const r = await onExplain(node.label, path.slice(0, -1).map((p) => p.label));
      setExplained((s) => ({ ...s, [node.id]: r }));
    } catch (e) {
      onAiFail(e);
    } finally {
      setExplaining(false);
    }
  };

  const ex = node ? explained[node.id] : undefined;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className={cx(card, 'relative h-[62vh] min-h-96 overflow-hidden')}>
        <div className="absolute top-2 start-2 z-10 flex gap-1 rounded-xl border border-black/10 dark:border-white/10 bg-white/90 dark:bg-zinc-900/90 p-1 backdrop-blur">
          {[
            { l: 'تكبير', i: <ZoomIn />, f: () => setScale((s) => Math.min(2.5, s * 1.2)) },
            { l: 'تصغير', i: <ZoomOut />, f: () => setScale((s) => Math.max(0.3, s / 1.2)) },
            { l: 'ملاءمة', i: <Maximize2 />, f: () => { setScale(1); setPan({ x: 0, y: 0 }); } },
            { l: 'طي الكل', i: <Minus />, f: () => setCollapsed(new Set(map.root.children.map((c) => c.id))) },
            { l: 'فتح الكل', i: <Plus />, f: () => setCollapsed(new Set()) },
          ].map((b) => (
            <button key={b.l} type="button" title={b.l} aria-label={b.l} onClick={b.f} className="grid size-8 place-items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer [&>svg]:size-4">{b.i}</button>
          ))}
        </div>
        <div className="absolute top-2 end-2 z-10 flex gap-1">
          <Button size="sm" icon={<Download className="size-3.5" />} onClick={exportPng}>PNG</Button>
          <Button size="sm" onClick={() => download(`${map.title}.md`, toOutline(map.root))}>مخطط نصي</Button>
          <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} aria-label="حذف" onClick={onDelete} />
        </div>
        <svg
          ref={svgRef}
          className="size-full touch-none select-none cursor-grab active:cursor-grabbing"
          role="tree"
          aria-label={map.title}
          onPointerDown={(e) => {
            if ((e.target as Element).closest('[data-node]')) return;
            drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
            (e.target as Element).setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => drag.current && setPan({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y })}
          onPointerUp={() => (drag.current = null)}
          onWheel={(e) => setScale((s) => Math.min(2.5, Math.max(0.3, s * (e.deltaY < 0 ? 1.08 : 0.92))))}
        >
          <g transform={`translate(${pan.x + 20},${pan.y + 30}) scale(${scale})`}>
            {L.nodes.map((l) =>
              l.parent ? (
                <path
                  key={`e-${l.node.id}`}
                  d={rtl
                    ? `M${l.parent.x},${l.parent.y + 16} C${l.parent.x - 40},${l.parent.y + 16} ${l.x + l.w + 40},${l.y + 16} ${l.x + l.w},${l.y + 16}`
                    : `M${l.parent.x + l.parent.w},${l.parent.y + 16} C${l.parent.x + l.parent.w + 40},${l.parent.y + 16} ${l.x - 40},${l.y + 16} ${l.x},${l.y + 16}`}
                  className="fill-none stroke-zinc-300 dark:stroke-zinc-700"
                  strokeWidth={1.5}
                />
              ) : null,
            )}
            {L.nodes.map((l) => {
              const on = active === l.node.id;
              const label2 = l.node.label.length > 30 ? `${l.node.label.slice(0, 29)}…` : l.node.label;
              return (
                <g
                  key={l.node.id}
                  data-node
                  role="treeitem"
                  aria-expanded={l.hasKids ? !collapsed.has(l.node.id) : undefined}
                  aria-selected={on}
                  tabIndex={0}
                  transform={`translate(${l.x},${l.y})`}
                  className="cursor-pointer outline-none"
                  onClick={() => setActive(l.node.id)}
                  onDoubleClick={() => l.hasKids && toggle(l.node.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setActive(l.node.id);
                    if (e.key === ' ' && l.hasKids) {
                      e.preventDefault();
                      toggle(l.node.id);
                    }
                  }}
                >
                  <title>{l.node.label}{l.node.note ? ` — ${l.node.note}` : ''}</title>
                  <rect width={l.w} height={32} rx={10} className={cx(on ? 'fill-zinc-900 stroke-zinc-900 dark:fill-white dark:stroke-white' : l.depth === 0 ? 'fill-zinc-100 stroke-zinc-900 dark:fill-zinc-800 dark:stroke-white' : 'fill-white stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700')} strokeWidth={l.depth === 0 ? 2 : 1} />
                  <text x={l.w / 2} y={20.5} textAnchor="middle" className={cx('text-[12.5px] font-semibold', on ? 'fill-white dark:fill-zinc-950' : 'fill-zinc-800 dark:fill-zinc-100')}>{label2}</text>
                  {l.hasKids && (
                    <g transform={`translate(${rtl ? -9 : l.w + 9},16)`} onClick={(e) => { e.stopPropagation(); toggle(l.node.id); }}>
                      <circle r={8} className="fill-white stroke-zinc-400 dark:fill-zinc-900 dark:stroke-zinc-600" />
                      <text y={4} textAnchor="middle" className="fill-zinc-600 dark:fill-zinc-300 text-[11px] font-bold">{collapsed.has(l.node.id) ? '+' : '−'}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
        <p className="pointer-events-none absolute bottom-2 start-3 text-[0.66rem] text-zinc-400">اسحب للتحريك · عجلة الفأرة للتكبير · نقرتان أو مسافة لطي الفرع</p>
      </div>

      <aside className={cx(card, 'h-fit p-4')}>
        {node && path ? (
          <>
            <div className="mb-1 truncate text-[0.68rem] font-semibold text-zinc-500">{path.slice(0, -1).map((p) => p.label).join(' ← ') || 'الجذر'}</div>
            <input aria-label="عنوان العقدة" className={cx(input, 'font-bold')} value={node.label} onChange={(e) => onChange(mapTree(map.root, node.id, (n) => ({ ...n, label: e.target.value }))!)} dir="auto" />
            <textarea aria-label="ملاحظة العقدة" className={cx(input, 'mt-2 min-h-20 text-[0.82rem]')} value={node.note || ''} placeholder="تعريف أو ملاحظة…" onChange={(e) => onChange(mapTree(map.root, node.id, (n) => ({ ...n, note: e.target.value }))!)} dir="auto" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => { const id = uid('n'); onChange(mapTree(map.root, node.id, (n) => ({ ...n, children: [...n.children, { id, label: 'فكرة جديدة', children: [] }] }))!); setActive(id); setCollapsed((s) => { const x = new Set(s); x.delete(node.id); return x; }); }}>فرع</Button>
              {path.length > 1 && <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => { onChange(mapTree(map.root, node.id, () => null)!); setActive(path[path.length - 2].id); }}>حذف</Button>}
              <Button size="sm" variant="primary" loading={explaining} icon={<Lightbulb className="size-3.5" />} onClick={explain}>اشرح</Button>
            </div>
            {ex && (
              <div className="mt-4 flex flex-col gap-2.5 border-t border-black/10 dark:border-white/10 pt-3 text-[0.82rem] leading-relaxed animate-rise" dir="auto">
                {ex.definition && <div><b>التعريف: </b><Markdown text={ex.definition} className="inline text-[0.82rem]" /></div>}
                {ex.explanation && <Markdown text={ex.explanation} className="text-[0.82rem]" />}
                {ex.example && <div><b>مثال: </b>{ex.example}</div>}
                {ex.related.length > 0 && <div className="flex flex-wrap gap-1">{ex.related.map((r) => <Pill key={r}>{r}</Pill>)}</div>}
                {ex.question.prompt && (
                  <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.05] p-3">
                    <div className="font-bold">سؤال تدريبي</div>
                    <p className="mt-1">{ex.question.prompt}</p>
                    {showAns ? <p className="mt-1.5 text-emerald-700 dark:text-emerald-300">{ex.question.answer}</p> : <button type="button" onClick={() => setShowAns(true)} className="mt-1.5 text-[0.76rem] font-bold underline cursor-pointer">إظهار الإجابة</button>}
                  </div>
                )}
                <Button size="sm" onClick={() => onMakeCard(node.label, ex.definition || ex.explanation, node.label)}>حفظ كبطاقة مراجعة</Button>
              </div>
            )}
          </>
        ) : (
          <p className="text-[0.8rem] text-zinc-500">اختر عقدة لعرض تفاصيلها.</p>
        )}
      </aside>
    </div>
  );
}
