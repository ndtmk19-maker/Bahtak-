// طبقة تخزين IndexedDB خفيفة بدون مكتبات: كل مجموعة في مخزن مستقل، والمفتاح هو id
import type { CollectionName, StudyPlan, StudyPrefs } from '../types';

const DB_NAME = 'bahtak_study';
const DB_VERSION = 1;
export const COLLECTIONS: CollectionName[] = [
  'subjects',
  'workspaces',
  'sources',
  'summaries',
  'quizzes',
  'attempts',
  'cards',
  'maps',
  'chats',
  'exams',
  'examAttempts',
  'activity',
  'mistakes',
];
const EXTRA = ['meta', 'aiCache'] as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [...COLLECTIONS, ...EXTRA]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const req = fn(s);
        t.oncomplete = () => resolve(req ? (req.result as T) : (undefined as T));
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const db = {
  getAll<T>(store: string) {
    return tx<T[]>(store, 'readonly', (s) => s.getAll());
  },
  get<T>(store: string, id: string) {
    return tx<T | undefined>(store, 'readonly', (s) => s.get(id));
  },
  put<T extends { id: string }>(store: string, value: T) {
    return tx<IDBValidKey>(store, 'readwrite', (s) => s.put(value)).then(() => undefined);
  },
  putMany<T extends { id: string }>(store: string, values: T[]) {
    return tx<void>(store, 'readwrite', (s) => {
      values.forEach((v) => s.put(v));
    });
  },
  delete(store: string, id: string) {
    return tx<undefined>(store, 'readwrite', (s) => s.delete(id)).then(() => undefined);
  },
  deleteMany(store: string, ids: string[]) {
    return tx<void>(store, 'readwrite', (s) => {
      ids.forEach((id) => s.delete(id));
    });
  },
  clear(store: string) {
    return tx<undefined>(store, 'readwrite', (s) => s.clear()).then(() => undefined);
  },
};

export function loadPlan() {
  return db.get<StudyPlan>('meta', 'current');
}
export function loadPrefs() {
  return db.get<StudyPrefs>('meta', 'prefs');
}

export function uid(prefix = '') {
  const rnd = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}${Date.now().toString(36)}${rnd[0].toString(36)}${rnd[1].toString(36).slice(0, 4)}`;
}

/** بصمة SHA-256 مختصرة لمحتوى نصي أو ثنائي */
export async function hashOf(data: string | ArrayBuffer): Promise<string> {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest).slice(0, 12))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const todayISO = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
