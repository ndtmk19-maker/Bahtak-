import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useConverter } from '../state/ConverterContext';
import { useUI } from '../state/UIContext';
import { COLLECTIONS, db, loadPlan, loadPrefs, uid } from './lib/db';
import { AiError, type AiConfig } from './lib/ai';
import { conceptKey } from './lib/mastery';
import type { Activity, CollectionName, Mistake, Question, StudyPlan, StudyPrefs, StudyStore, Workspace } from './types';

export type StudyView = 'wizard' | 'dashboard' | 'library' | 'workspace' | 'review' | 'planner' | 'mistakes' | 'night' | 'progress';
export type WorkspaceTab = 'sources' | 'summaries' | 'quizzes' | 'cards' | 'exam' | 'maps' | 'tutor' | 'teach' | 'notes' | 'progress';

const EMPTY: StudyStore = {
  subjects: [],
  workspaces: [],
  sources: [],
  summaries: [],
  quizzes: [],
  attempts: [],
  cards: [],
  maps: [],
  chats: [],
  exams: [],
  examAttempts: [],
  activity: [],
  mistakes: [],
};

const DEFAULT_PREFS: StudyPrefs = { id: 'prefs', dailyGoalMin: 60, gamification: true, defaultLang: 'ar', level: 'ليسانس' };

type Item<K extends CollectionName> = StudyStore[K][number];

interface StudyApi {
  ready: boolean;
  store: StudyStore;
  prefs: StudyPrefs;
  setPrefs: (p: Partial<StudyPrefs>) => void;
  plan: StudyPlan | null;
  savePlan: (p: StudyPlan) => void;
  upsert: <K extends CollectionName>(name: K, item: Item<K>) => void;
  upsertMany: <K extends CollectionName>(name: K, items: Item<K>[]) => void;
  remove: (name: CollectionName, ids: string | string[]) => void;
  removeWorkspace: (id: string) => void;
  duplicateWorkspace: (id: string) => string | null;
  log: (a: Omit<Activity, 'id' | 'at' | 'subjectId'> & { at?: number }) => void;
  recordMistake: (workspaceId: string, q: Question, given: string) => void;
  resolveConcept: (workspaceId: string, concept: string) => void;
  ai: AiConfig;
  /** يعالج أخطاء الذكاء الاصطناعي بإظهار رسالة واضحة وفتح دليل المفتاح عند الحاجة */
  aiFail: (e: unknown) => void;
  view: StudyView;
  go: (v: StudyView, workspaceId?: string, tab?: WorkspaceTab) => void;
  workspaceId: string | null;
  tab: WorkspaceTab;
  setTab: (t: WorkspaceTab) => void;
  workspace: Workspace | null;
}

const Ctx = createContext<StudyApi | null>(null);

export function StudyProvider({ children }: { children: ReactNode }) {
  const { apiKey, form } = useConverter();
  const ui = useUI();
  const [ready, setReady] = useState(false);
  const [store, setStore] = useState<StudyStore>(EMPTY);
  const storeRef = useRef(store);
  storeRef.current = store;
  const [prefs, setPrefsState] = useState<StudyPrefs>(DEFAULT_PREFS);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [view, setView] = useState<StudyView>('wizard');
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [tab, setTab] = useState<WorkspaceTab>('sources');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const entries = await Promise.all(COLLECTIONS.map(async (c) => [c, await db.getAll(c)] as const));
        const [p, pr] = await Promise.all([loadPlan(), loadPrefs()]);
        if (!alive) return;
        setStore(Object.fromEntries(entries) as unknown as StudyStore);
        if (p) setPlan(p);
        if (pr) setPrefsState({ ...DEFAULT_PREFS, ...pr });
      } catch (e) {
        console.error('study db load failed', e);
        ui.toast('تعذر فتح التخزين المحلي للمراجعة', { tone: 'error', description: 'قد يكون المتصفح في وضع التصفح الخاص أو التخزين ممتلئاً.' });
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistFail = useCallback(() => ui.toast('تعذر الحفظ محلياً', { tone: 'error', description: 'قد تكون مساحة التخزين ممتلئة.' }), [ui]);

  // نحدّث المرجع فوراً مع الحالة: من يقرأه بعد الحفظ مباشرة (مثل go بعد تحليل الدرس) يجب ألا يرى نسخة قديمة فيكتب فوق الجديدة
  const applyStore = useCallback((fn: (s: StudyStore) => StudyStore) => {
    storeRef.current = fn(storeRef.current);
    setStore(storeRef.current);
  }, []);

  const upsertMany = useCallback(
    <K extends CollectionName>(name: K, items: Item<K>[]) => {
      if (!items.length) return;
      applyStore((s) => {
        const ids = new Set(items.map((i) => (i as { id: string }).id));
        return { ...s, [name]: [...(s[name] as Item<K>[]).filter((x) => !ids.has((x as { id: string }).id)), ...items] };
      });
      db.putMany(name, items as unknown as { id: string }[]).catch(persistFail);
    },
    [applyStore, persistFail],
  );
  const upsert = useCallback(<K extends CollectionName>(name: K, item: Item<K>) => upsertMany(name, [item]), [upsertMany]);

  const remove = useCallback(
    (name: CollectionName, ids: string | string[]) => {
      const list = Array.isArray(ids) ? ids : [ids];
      const set = new Set(list);
      applyStore((s) => ({ ...s, [name]: (s[name] as { id: string }[]).filter((x) => !set.has(x.id)) }));
      db.deleteMany(name, list).catch(persistFail);
    },
    [applyStore, persistFail],
  );

  const removeWorkspace = useCallback(
    (id: string) => {
      const s = storeRef.current;
      (['sources', 'summaries', 'quizzes', 'attempts', 'cards', 'maps', 'chats', 'exams', 'examAttempts', 'mistakes'] as CollectionName[]).forEach((c) => {
        const ids = (s[c] as { id: string; workspaceId: string }[]).filter((x) => x.workspaceId === id).map((x) => x.id);
        if (ids.length) remove(c, ids);
      });
      remove('workspaces', id);
      if (workspaceId === id) {
        setWorkspaceId(null);
        setView('library');
      }
    },
    [remove, workspaceId],
  );

  const duplicateWorkspace = useCallback(
    (id: string) => {
      const s = storeRef.current;
      const w = s.workspaces.find((x) => x.id === id);
      if (!w) return null;
      const nid = uid('ws');
      const now = Date.now();
      upsert('workspaces', { ...w, id: nid, title: `${w.title} (نسخة)`, createdAt: now, updatedAt: now, lastOpenedAt: now });
      (['sources', 'summaries', 'maps'] as const).forEach((c) => {
        const items = (s[c] as { id: string; workspaceId: string }[]).filter((x) => x.workspaceId === id).map((x) => ({ ...x, id: uid(), workspaceId: nid }));
        upsertMany(c, items as never);
      });
      return nid;
    },
    [upsert, upsertMany],
  );

  const log = useCallback(
    (a: Omit<Activity, 'id' | 'at' | 'subjectId'> & { at?: number }) => {
      const w = storeRef.current.workspaces.find((x) => x.id === a.workspaceId);
      upsert('activity', { ...a, id: uid('a'), at: a.at ?? Date.now(), subjectId: w?.subjectId || '' });
    },
    [upsert],
  );

  const recordMistake = useCallback(
    (wsId: string, q: Question, given: string) => {
      const existing = storeRef.current.mistakes.find((m) => m.workspaceId === wsId && m.question.prompt === q.prompt);
      const m: Mistake = existing
        ? { ...existing, count: existing.count + 1, given, resolved: false, lastAt: Date.now() }
        : { id: uid('m'), workspaceId: wsId, question: q, given, concept: q.concept, count: 1, resolved: false, lastAt: Date.now() };
      upsert('mistakes', m);
    },
    [upsert],
  );

  /** عند إجابة صحيحة على مفهوم سبق الخطأ فيه: يُعلَّم الخطأ كمعالَج */
  const resolveConcept = useCallback(
    (wsId: string, concept: string) => {
      const k = conceptKey(concept);
      const hits = storeRef.current.mistakes.filter((m) => m.workspaceId === wsId && !m.resolved && conceptKey(m.concept) === k);
      if (hits.length) upsertMany('mistakes', hits.map((m) => ({ ...m, resolved: true })));
    },
    [upsertMany],
  );

  const setPrefs = useCallback((p: Partial<StudyPrefs>) => {
    setPrefsState((cur) => {
      const next = { ...cur, ...p };
      db.put('meta', next).catch(() => {});
      return next;
    });
  }, []);

  const savePlan = useCallback((p: StudyPlan) => {
    setPlan(p);
    db.put('meta', p).catch(() => {});
  }, []);

  const ai = useMemo<AiConfig>(
    () => ({ provider: form.provider, apiKey, customUrl: form.customUrl, customModel: form.customModel }),
    [form.provider, apiKey, form.customUrl, form.customModel],
  );

  const aiFail = useCallback(
    (e: unknown) => {
      const err = e instanceof AiError ? e : null;
      const msg = e instanceof Error ? e.message : 'خطأ غير متوقع';
      ui.toast(err?.kind === 'rate' ? 'تمهّل قليلاً' : 'تعذر إكمال طلب الذكاء الاصطناعي', { tone: 'error', description: msg });
      if (err && (err.kind === 'key' || err.kind === 'network')) {
        ui.openKeyGuide('لتفعيل ميزات الذكاء الاصطناعي في فضاء المراجعة، أضف مفتاح Gemini المجاني الخاص بك (يُحفظ على جهازك فقط).');
      }
    },
    [ui],
  );

  const go = useCallback(
    (v: StudyView, wsId?: string, t?: WorkspaceTab) => {
      setView(v);
      if (wsId) {
        setWorkspaceId(wsId);
        const w = storeRef.current.workspaces.find((x) => x.id === wsId);
        if (w) upsert('workspaces', { ...w, lastOpenedAt: Date.now() });
      }
      if (t) setTab(t);
    },
    [upsert],
  );

  const workspace = useMemo(() => store.workspaces.find((w) => w.id === workspaceId) || null, [store.workspaces, workspaceId]);

  const api = useMemo<StudyApi>(
    () => ({
      ready,
      store,
      prefs,
      setPrefs,
      plan,
      savePlan,
      upsert,
      upsertMany,
      remove,
      removeWorkspace,
      duplicateWorkspace,
      log,
      recordMistake,
      resolveConcept,
      ai,
      aiFail,
      view,
      go,
      workspaceId,
      tab,
      setTab,
      workspace,
    }),
    [ready, store, prefs, setPrefs, plan, savePlan, upsert, upsertMany, remove, removeWorkspace, duplicateWorkspace, log, recordMistake, resolveConcept, ai, aiFail, view, go, workspaceId, tab, workspace],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStudy() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStudy must be used inside StudyProvider');
  return v;
}

/** مصادر ومجموعات مساحة العمل الحالية */
export function useWorkspaceData(id: string | null) {
  const { store } = useStudy();
  return useMemo(() => {
    const by = <T extends { workspaceId: string }>(arr: T[]) => arr.filter((x) => x.workspaceId === id);
    return {
      sources: by(store.sources),
      contentSources: by(store.sources).filter((s) => s.kind !== 'past-exam'),
      pastExams: by(store.sources).filter((s) => s.kind === 'past-exam'),
      summaries: by(store.summaries).sort((a, b) => b.updatedAt - a.updatedAt),
      quizzes: by(store.quizzes).sort((a, b) => b.createdAt - a.createdAt),
      attempts: by(store.attempts),
      cards: by(store.cards),
      maps: by(store.maps).sort((a, b) => b.createdAt - a.createdAt),
      chats: by(store.chats).sort((a, b) => b.updatedAt - a.updatedAt),
      exams: by(store.exams).sort((a, b) => b.createdAt - a.createdAt),
      examAttempts: by(store.examAttempts),
      mistakes: by(store.mistakes),
      activity: by(store.activity),
    };
  }, [store, id]);
}
