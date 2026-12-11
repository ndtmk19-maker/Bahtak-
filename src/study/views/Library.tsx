import { useMemo, useRef, useState } from 'react';
import { BookOpen, Copy, Download, FolderPlus, MoreHorizontal, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal, ModalHeader } from '../../components/ui/Modal';
import { useUI } from '../../state/UIContext';
import { useStudy } from '../StudyContext';
import { uid } from '../lib/db';
import { readiness } from '../lib/mastery';
import type { Lang, Subject, Workspace } from '../types';
import { card, cx, download, Empty, input, label, PageHeader, Pill, relTime, Ring } from '../components/ui';

export default function Library() {
  const { store, upsert, remove, removeWorkspace, duplicateWorkspace, go, prefs, upsertMany } = useStudy();
  const ui = useUI();
  const [subjectModal, setSubjectModal] = useState<Subject | 'new' | null>(null);
  const [lessonModal, setLessonModal] = useState<{ subjectId: string; ws?: Workspace } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => {
    const m = new Map<string, Subject[]>();
    [...store.subjects]
      .sort((a, b) => a.createdAt - b.createdAt)
      .forEach((s) => {
        const k = `${s.year || 'بدون سنة'} · ${s.semester === 'S1' ? 'السداسي الأول' : s.semester === 'S2' ? 'السداسي الثاني' : 'سنوي'}`;
        m.set(k, [...(m.get(k) || []), s]);
      });
    return Array.from(m.entries());
  }, [store.subjects]);

  const exportWs = (w: Workspace) => {
    const pick = <T extends { workspaceId: string }>(a: T[]) => a.filter((x) => x.workspaceId === w.id);
    const data = {
      format: 'bahtek-study-v1',
      subject: store.subjects.find((s) => s.id === w.subjectId),
      workspace: w,
      sources: pick(store.sources),
      summaries: pick(store.summaries),
      quizzes: pick(store.quizzes),
      cards: pick(store.cards),
      maps: pick(store.maps),
      exams: pick(store.exams),
    };
    download(`${w.title}.bahtek-study.json`, JSON.stringify(data), 'application/json');
  };

  const importWs = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (data?.format !== 'bahtek-study-v1' || !data.workspace) throw new Error('ملف غير متوافق');
      let subjectId = data.subject?.id as string | undefined;
      if (!subjectId || !store.subjects.some((s) => s.id === subjectId)) {
        const s: Subject = data.subject ? { ...data.subject, id: uid('sub') } : { id: uid('sub'), name: 'مادة مستوردة', year: '', semester: 'S1', coefficient: 1, difficulty: 3, createdAt: Date.now() };
        upsert('subjects', s);
        subjectId = s.id;
      }
      const wsId = uid('ws');
      const remap = <T extends { id: string; workspaceId: string }>(arr: T[] = []) => arr.map((x) => ({ ...x, id: uid(), workspaceId: wsId }));
      upsert('workspaces', { ...data.workspace, id: wsId, subjectId, lastOpenedAt: Date.now() });
      upsertMany('sources', remap(data.sources));
      upsertMany('summaries', remap(data.summaries));
      upsertMany('quizzes', remap(data.quizzes));
      upsertMany('cards', remap(data.cards));
      upsertMany('maps', remap(data.maps));
      upsertMany('exams', remap(data.exams));
      ui.toast('تم استيراد الدرس', { description: data.workspace.title });
    } catch (e) {
      ui.toast('تعذر استيراد الملف', { tone: 'error', description: e instanceof Error ? e.message : undefined });
    }
  };

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="السنة ← السداسي ← المادة ← الدرس"
        title="دروسي"
        desc="نظّم موادك حسب السنة والسداسي، ولكل درس فضاء عمل خاص به: المصادر، الملخصات، الاختبارات، البطاقات، الخرائط، والمعلم."
        actions={
          <>
            <input ref={fileRef} type="file" accept=".json" hidden onChange={(e) => e.target.files?.[0] && importWs(e.target.files[0])} />
            <Button icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>
              استيراد درس
            </Button>
            <Button variant="primary" icon={<FolderPlus className="size-4" />} onClick={() => setSubjectModal('new')}>
              مادة جديدة
            </Button>
          </>
        }
      />

      {!store.subjects.length ? (
        <Empty
          icon={<BookOpen />}
          title="ابدأ بإضافة مادة"
          desc="مثال: «محاسبة عامة» — السنة الأولى ليسانس، السداسي الأول، المعامل 3، مع تاريخ الامتحان لتفعيل المخطط ووضع ليلة الامتحان."
          action={
            <Button variant="primary" icon={<FolderPlus className="size-4" />} onClick={() => setSubjectModal('new')}>
              إضافة مادة
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          {groups.map(([group, subjects]) => (
            <section key={group}>
              <h2 className="mb-3 text-[0.78rem] font-bold tracking-wide text-zinc-500">{group}</h2>
              <div className="flex flex-col gap-4">
                {subjects.map((s) => {
                  const lessons = store.workspaces.filter((w) => w.subjectId === s.id).sort((a, b) => b.updatedAt - a.updatedAt);
                  const r = readiness(store, lessons.map((l) => l.id));
                  return (
                    <div key={s.id} className={cx(card, 'p-4 sm:p-5')}>
                      <div className="flex flex-wrap items-center gap-3">
                        <Ring value={r.score} size={46} stroke={5} label={`جاهزية ${s.name}`} />
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-serif text-[1.2rem] font-bold">{s.name}</h3>
                          <div className="mt-0.5 flex flex-wrap gap-1.5">
                            <Pill>المعامل {s.coefficient}</Pill>
                            <Pill>الصعوبة {s.difficulty}/5</Pill>
                            {s.examDate && <Pill tone="solid">الامتحان {s.examDate}</Pill>}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setSubjectModal(s)}>
                            تعديل
                          </Button>
                          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setLessonModal({ subjectId: s.id })}>
                            درس
                          </Button>
                        </div>
                      </div>
                      {lessons.length ? (
                        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {lessons.map((w) => (
                            <LessonCard
                              key={w.id}
                              w={w}
                              sources={store.sources.filter((x) => x.workspaceId === w.id).length}
                              cards={store.cards.filter((x) => x.workspaceId === w.id).length}
                              onOpen={() => go('workspace', w.id, 'sources')}
                              onRename={() => setLessonModal({ subjectId: s.id, ws: w })}
                              onDuplicate={() => {
                                duplicateWorkspace(w.id);
                                ui.toast('تم نسخ الدرس', { description: 'نُسخت المصادر والملخصات والخرائط.' });
                              }}
                              onExport={() => exportWs(w)}
                              onDelete={async () => {
                                if (await ui.confirm({ title: `حذف «${w.title}»؟`, message: 'ستحذف المصادر والاختبارات والبطاقات المرتبطة به نهائياً من هذا الجهاز.', confirmLabel: 'حذف', tone: 'danger' })) removeWorkspace(w.id);
                              }}
                            />
                          ))}
                        </div>
                      ) : (
                        <button type="button" onClick={() => setLessonModal({ subjectId: s.id })} className="mt-4 w-full rounded-xl border border-dashed border-black/15 dark:border-white/15 py-4 text-[0.8rem] font-semibold text-zinc-500 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-pointer">
                          + أضف أول درس في هذه المادة
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <SubjectModal
        value={subjectModal}
        onClose={() => setSubjectModal(null)}
        onSave={(s) => {
          upsert('subjects', s);
          setSubjectModal(null);
        }}
        onDelete={async (s) => {
          const n = store.workspaces.filter((w) => w.subjectId === s.id).length;
          if (await ui.confirm({ title: `حذف مادة «${s.name}»؟`, message: n ? `ستحذف معها ${n} دروس وكل محتواها.` : undefined, confirmLabel: 'حذف', tone: 'danger' })) {
            store.workspaces.filter((w) => w.subjectId === s.id).forEach((w) => removeWorkspace(w.id));
            remove('subjects', s.id);
            setSubjectModal(null);
          }
        }}
      />
      <LessonModal
        value={lessonModal}
        defaultLang={prefs.defaultLang}
        defaultLevel={prefs.level}
        onClose={() => setLessonModal(null)}
        onSave={(w, isNew) => {
          upsert('workspaces', w);
          setLessonModal(null);
          if (isNew) go('workspace', w.id, 'sources');
        }}
      />
    </div>
  );
}

function LessonCard(p: { w: Workspace; sources: number; cards: number; onOpen: () => void; onRename: () => void; onDuplicate: () => void; onExport: () => void; onDelete: () => void }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="group relative rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02] transition hover:border-black/25 dark:hover:border-white/25">
      <button type="button" onClick={p.onOpen} className="block w-full px-3.5 py-3 text-start cursor-pointer">
        {p.w.chapter && <div className="truncate text-[0.68rem] font-semibold text-zinc-500">{p.w.chapter}</div>}
        <div className="truncate pe-7 text-[0.88rem] font-bold">{p.w.title}</div>
        <div className="mt-1.5 flex items-center gap-1.5 text-[0.68rem] text-zinc-500">
          <span>{p.sources} مصدر</span>·<span>{p.cards} بطاقة</span>·<span>{relTime(p.w.updatedAt)}</span>
        </div>
      </button>
      <button type="button" aria-label="خيارات الدرس" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="absolute top-2 end-2 grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
        <MoreHorizontal className="size-4" />
      </button>
      {menu && (
        <div className="absolute top-10 end-2 z-20 w-44 animate-rise rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900 p-1 shadow-pop" role="menu" onMouseLeave={() => setMenu(false)}>
          {[
            { l: 'إعادة تسمية', i: <Pencil />, f: p.onRename },
            { l: 'نسخ الدرس', i: <Copy />, f: p.onDuplicate },
            { l: 'تصدير (JSON)', i: <Download />, f: p.onExport },
            { l: 'حذف', i: <Trash2 />, f: p.onDelete, danger: true },
          ].map((it) => (
            <button
              key={it.l}
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                it.f();
              }}
              className={cx('flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[0.8rem] font-semibold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer [&>svg]:size-3.5', it.danger && 'text-red-600 dark:text-red-400')}
            >
              {it.i}
              {it.l}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SubjectModal({ value, onClose, onSave, onDelete }: { value: Subject | 'new' | null; onClose: () => void; onSave: (s: Subject) => void; onDelete: (s: Subject) => void }) {
  const isNew = value === 'new';
  const base: Subject = isNew || !value ? { id: uid('sub'), name: '', year: 'L1', semester: 'S1', coefficient: 2, difficulty: 3, createdAt: Date.now() } : value;
  const [s, setS] = useState<Subject>(base);
  const key = value === null ? 'closed' : isNew ? 'new' : value.id;
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setS(base);
  }
  return (
    <Modal open={value !== null} onClose={onClose} labelledBy="subj-title">
      <ModalHeader id="subj-title" title={isNew ? 'مادة جديدة' : 'تعديل المادة'} subtitle="المعامل وتاريخ الامتحان يستعملان في المخطط ووضع ليلة الامتحان" icon={<FolderPlus />} onClose={onClose} />
      <form
        className="flex flex-col gap-3.5 px-5 py-5 sm:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (s.name.trim()) onSave({ ...s, name: s.name.trim() });
        }}
      >
        <div>
          <label className={label} htmlFor="sname">اسم المادة (المقياس)</label>
          <input id="sname" data-autofocus className={input} value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="مثال: الاقتصاد الجزئي" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="syear">السنة</label>
            <select id="syear" className={input} value={s.year} onChange={(e) => setS({ ...s, year: e.target.value })}>
              {['L1', 'L2', 'L3', 'M1', 'M2', 'سنة أولى جذع مشترك', 'دكتوراه', 'أخرى'].map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="ssem">السداسي</label>
            <select id="ssem" className={input} value={s.semester} onChange={(e) => setS({ ...s, semester: e.target.value as Subject['semester'] })}>
              <option value="S1">الأول</option>
              <option value="S2">الثاني</option>
              <option value="annual">سنوي</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="scoef">المعامل</label>
            <input id="scoef" type="number" min={1} max={10} className={input} value={s.coefficient} onChange={(e) => setS({ ...s, coefficient: Math.max(1, Number(e.target.value) || 1) })} />
          </div>
          <div>
            <label className={label} htmlFor="sdiff">الصعوبة بالنسبة لك: {s.difficulty}/5</label>
            <input id="sdiff" type="range" min={1} max={5} className="w-full accent-zinc-900 dark:accent-white" value={s.difficulty} onChange={(e) => setS({ ...s, difficulty: Number(e.target.value) })} />
          </div>
        </div>
        <div>
          <label className={label} htmlFor="sdate">تاريخ الامتحان (اختياري)</label>
          <input id="sdate" type="date" className={input} value={s.examDate || ''} onChange={(e) => setS({ ...s, examDate: e.target.value || undefined })} />
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          {!isNew && value ? (
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => onDelete(value)}>
              حذف
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary">حفظ</Button>
        </div>
      </form>
    </Modal>
  );
}

function LessonModal({ value, onClose, onSave, defaultLang, defaultLevel }: { value: { subjectId: string; ws?: Workspace } | null; onClose: () => void; onSave: (w: Workspace, isNew: boolean) => void; defaultLang: Lang; defaultLevel: string }) {
  const fresh = (): Workspace => {
    const now = Date.now();
    return { id: uid('ws'), subjectId: value?.subjectId || '', title: '', chapter: '', lang: defaultLang, level: defaultLevel, notes: '', createdAt: now, updatedAt: now, lastOpenedAt: now };
  };
  const [w, setW] = useState<Workspace>(value?.ws || fresh());
  const key = value ? value.ws?.id || `new-${value.subjectId}` : 'closed';
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setW(value?.ws || fresh());
  }
  return (
    <Modal open={!!value} onClose={onClose} labelledBy="ws-title">
      <ModalHeader id="ws-title" title={value?.ws ? 'تعديل الدرس' : 'درس جديد'} subtitle="بعد الإنشاء ارفع ملفات الدرس أو اكتب عنوانه فقط" icon={<BookOpen />} onClose={onClose} />
      <form
        className="flex flex-col gap-3.5 px-5 py-5 sm:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (w.title.trim()) onSave({ ...w, title: w.title.trim(), updatedAt: Date.now() }, !value?.ws);
        }}
      >
        <div>
          <label className={label} htmlFor="wtitle">عنوان الدرس</label>
          <input id="wtitle" data-autofocus className={input} value={w.title} onChange={(e) => setW({ ...w, title: e.target.value })} placeholder="مثال: مرونة الطلب السعرية" required />
        </div>
        <div>
          <label className={label} htmlFor="wchap">الفصل / المحور (اختياري)</label>
          <input id="wchap" className={input} value={w.chapter || ''} onChange={(e) => setW({ ...w, chapter: e.target.value })} placeholder="المحور الثاني: نظرية الطلب" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="wlang">لغة المحتوى المولد</label>
            <select id="wlang" className={input} value={w.lang} onChange={(e) => setW({ ...w, lang: e.target.value as Lang })}>
              <option value="ar">العربية</option>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="wlevel">المستوى</label>
            <input id="wlevel" className={input} value={w.level} onChange={(e) => setW({ ...w, level: e.target.value })} placeholder="ليسانس سنة ثانية" />
          </div>
        </div>
        <div className="mt-1 flex justify-end">
          <Button type="submit" variant="primary">{value?.ws ? 'حفظ' : 'إنشاء وفتح'}</Button>
        </div>
      </form>
    </Modal>
  );
}
