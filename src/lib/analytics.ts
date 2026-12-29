import { supabase, isSupabaseConfigured, getEstimatedServerNowMs } from './supabase';
import { isIOS } from './printDocument';

export type AnalyticsEventType =
  | 'visit'
  | 'generate'
  | 'export_pdf'
  | 'export_word'
  | 'export_pptx'
  | 'download_apk'
  | 'study_lesson'
  | 'study_generate';

export interface ResearchEvent {
  id?: string;
  event_type: AnalyticsEventType;
  topic?: string;
  pages_count?: number;
  university?: string;
  device?: 'iOS' | 'Android' | 'Desktop';
  created_at: string;
  /** يُفعّل وقت العرض فقط عندما يكون توقيت الحدث في السحابة متقدماً عن ساعة الخادم */
  clockSkewed?: boolean;
}

interface StoredResearchEvent extends ResearchEvent {
  synced?: boolean;
}

const LOCAL_STORAGE_KEY = 'bahtak_analytics_events';
const RECENT_LOG_LIMIT = 500;
export const FUTURE_SKEW_TOLERANCE_MS = 90_000;
export const ANALYTICS_UPDATED_EVENT = 'bahtak:analytics-updated';
let lastApkTrackAt = 0;

function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function notifyAnalyticsUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(ANALYTICS_UPDATED_EVENT));
  } catch {
    /* ignore */
  }
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return Number.NaN;
  return Date.parse(iso);
}

function stripInternalEventFields(ev: StoredResearchEvent, clockSkewed?: boolean): ResearchEvent {
  const { synced: _synced, ...clean } = ev;
  return clockSkewed ? { ...clean, clockSkewed: true } : clean;
}

export function getDeviceType(): 'iOS' | 'Android' | 'Desktop' {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'Desktop';
  if (isIOS()) return 'iOS';
  if (/Android/i.test(navigator.userAgent)) return 'Android';
  return 'Desktop';
}

/**
 * تسجيل حدث جديد (زيارة، توليد بحث، تصدير PDF، تصدير Word، PowerPoint، تحميل APK)
 * يُحفظ محلياً في الكاش ويُرسل لسحابة Supabase بتوقيت الخادم المعتمد (DEFAULT NOW())
 */
export async function trackEvent(
  event: Omit<ResearchEvent, 'id' | 'created_at' | 'device' | 'clockSkewed'> & {
    device?: 'iOS' | 'Android' | 'Desktop';
  },
): Promise<void> {
  const device = event.device || getDeviceType();
  const eventId = generateEventId();
  const fullEvent: StoredResearchEvent = {
    ...event,
    id: eventId,
    device,
    created_at: new Date(getEstimatedServerNowMs()).toISOString(),
    synced: false,
  };

  // 1. الحفظ في التخزين المحلي (Local Storage) فوراً
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      const list: StoredResearchEvent[] = raw ? JSON.parse(raw) : [];
      list.unshift(fullEvent);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list.slice(0, RECENT_LOG_LIMIT)));
      notifyAnalyticsUpdated();
    }
  } catch (err) {
    console.warn('Local analytics storage error:', err);
  }

  // 2. الإرسال إلى سحابة Supabase مع ترك created_at لتوقيت قاعدة البيانات (NOW())
  if (isSupabaseConfigured) {
    try {
      const { error } = await supabase.from('research_logs').insert([
        {
          id: eventId,
          event_type: fullEvent.event_type,
          topic: fullEvent.topic || null,
          pages_count: fullEvent.pages_count || 0,
          university: fullEvent.university || null,
          device: fullEvent.device,
        },
      ]);

      if (error) {
        // إذا كان الجدول لم ينشأ بعد في Supabase
        console.info('Supabase research_logs info:', error.message);
      } else {
        try {
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
            const list: StoredResearchEvent[] = raw ? JSON.parse(raw) : [];
            const nextList = list.map((item) =>
              item.id === eventId ? { ...item, synced: true } : item,
            );
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
          }
        } catch {
          /* ignore */
        }
        notifyAnalyticsUpdated();
      }
    } catch (err) {
      console.warn('Supabase analytics network error:', err);
    }
  }
}

/**
 * تسجيل تحميل ملف تطبيق الأندرويد (Bahtak.apk) مع منع التكرار اللحظي عند النقر المزدوج
 */
export function trackApkDownload(sourceLabel = 'تحميل تطبيق الأندرويد (APK)'): void {
  const now = Date.now();
  if (now - lastApkTrackAt < 2000) return;
  lastApkTrackAt = now;
  void trackEvent({
    event_type: 'download_apk',
    topic: sourceLabel,
  });
}

export interface AnalyticsStats {
  events: ResearchEvent[];
  isCloudSynced: boolean;
  serverNowMs: number;
  futureSkewCount: number;
  totalVisits: number;
  totalGenerations: number;
  totalPdfExports: number;
  totalWordExports: number;
  totalPptxExports: number;
  totalApkDownloads: number;
  totalDownloads: number;
  totalStudyLessons: number;
  totalStudyGenerates: number;
  devices: {
    ios: number;
    android: number;
    desktop: number;
  };
}

interface AdminStatsPayload {
  ok: boolean;
  events?: ResearchEvent[];
  counts?: Record<string, number>;
  devices?: Record<string, number>;
}

export type AdminAccess = 'ok' | 'denied' | 'not_ready' | 'offline';

/** القراءة تمر عبر دالة في قاعدة البيانات تتحقق من كلمة السر؛ الجدول نفسه مغلق أمام الزوار */
async function fetchAdminStats(
  password: string,
): Promise<{ access: AdminAccess; payload: AdminStatsPayload | null }> {
  if (!isSupabaseConfigured) return { access: 'offline', payload: null };
  try {
    const { data, error } = await supabase.rpc('admin_research_stats', { p_password: password });
    if (error) {
      // PGRST202: لم يُشغَّل ملف supabase/secure-research-logs.sql بعد
      return { access: error.code === 'PGRST202' ? 'not_ready' : 'offline', payload: null };
    }
    const payload = data as AdminStatsPayload | null;
    return payload?.ok ? { access: 'ok', payload } : { access: 'denied', payload: null };
  } catch {
    return { access: 'offline', payload: null };
  }
}

export async function checkAdminPassword(password: string): Promise<AdminAccess> {
  return (await fetchAdminStats(password)).access;
}

/**
 * جلب جميع الإحصائيات المسجلة من Supabase (إجماليات دقيقة عبر كل السجلات) مع فرز زمني مضبوط بتوقيت الخادم
 */
export async function getAnalyticsStats(password: string): Promise<AnalyticsStats> {
  let events: ResearchEvent[] = [];
  let isCloudSynced = false;
  let cloudCounts: {
    visit: number | null;
    generate: number | null;
    export_pdf: number | null;
    export_word: number | null;
    export_pptx: number | null;
    download_apk: number | null;
    study_lesson: number | null;
    study_generate: number | null;
    ios: number | null;
    android: number | null;
    desktop: number | null;
  } | null = null;

  // 1. جلب آخر السجلات والإجماليات الدقيقة بعد التحقق من كلمة السر في قاعدة البيانات
  const { payload } = await fetchAdminStats(password);
  if (payload) {
    const counts = payload.counts ?? {};
    const deviceCounts = payload.devices ?? {};
    events = payload.events ?? [];
    isCloudSynced = true;
    cloudCounts = {
      visit: counts.visit ?? 0,
      generate: counts.generate ?? 0,
      export_pdf: counts.export_pdf ?? 0,
      export_word: counts.export_word ?? 0,
      export_pptx: counts.export_pptx ?? 0,
      download_apk: counts.download_apk ?? 0,
      study_lesson: counts.study_lesson ?? 0,
      study_generate: counts.study_generate ?? 0,
      ios: deviceCounts.iOS ?? 0,
      android: deviceCounts.Android ?? 0,
      desktop: deviceCounts.Desktop ?? 0,
    };
  }

  const referenceNowMs = getEstimatedServerNowMs();
  const futureCutoffMs = referenceNowMs + FUTURE_SKEW_TOLERANCE_MS;

  // 2. الدمج مع الأحداث المحلية غير المتزامنة أو الرجوع للتخزين المحلي عند عدم الاتصال
  let unsyncedLocal: ResearchEvent[] = [];
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const localEvents: StoredResearchEvent[] = JSON.parse(raw);
        if (!isCloudSynced) {
          events = localEvents.map((e) => stripInternalEventFields(e));
        } else {
          const existingIds = new Set(events.map((e) => e.id).filter(Boolean));
          const validCloudMs = events
            .map((e) => parseTimestampMs(e.created_at))
            .filter((ms) => Number.isFinite(ms) && ms <= futureCutoffMs);
          const isTruncated = events.length >= RECENT_LOG_LIMIT;
          const oldestCloudMs = isTruncated && validCloudMs.length > 0 ? Math.min(...validCloudMs) : 0;

          unsyncedLocal = localEvents
            .filter((e) => {
              if (e.synced === true) return false;
              if (e.id && existingIds.has(e.id)) return false;

              const localMs = parseTimestampMs(e.created_at);
              // منع تكرار الأحداث المحلية القديمة التي لم تكن تحمل معرّفاً (Z مقابل +00:00)
              if (!e.id) {
                const matchesCloudByFields = events.some((cloudEv) => {
                  if (cloudEv.event_type !== e.event_type) return false;
                  if ((cloudEv.topic || null) !== (e.topic || null)) return false;
                  const cloudMs = parseTimestampMs(cloudEv.created_at);
                  return (
                    Number.isFinite(localMs) &&
                    Number.isFinite(cloudMs) &&
                    Math.abs(cloudMs - localMs) <= 5000
                  );
                });
                if (matchesCloudByFields) return false;

                if (events.length > 0 && Number.isFinite(localMs) && localMs < referenceNowMs - 120_000) {
                  return false;
                }
              }
              if (!isTruncated || !Number.isFinite(localMs)) return true;
              return localMs >= oldestCloudMs;
            })
            .map((e) => stripInternalEventFields(e));

          if (unsyncedLocal.length > 0) {
            events = [...events, ...unsyncedLocal];
          }
        }
      }
    }
  } catch (err) {
    console.warn('Error reading local events:', err);
  }

  // 3. فصل الأحداث ذات الساعة المستقبلية المختلة حتى لا تحجب التحديثات الحقيقية في أعلى القائمة
  const validEvents: ResearchEvent[] = [];
  const skewedEvents: ResearchEvent[] = [];
  for (const ev of events) {
    const ms = parseTimestampMs(ev.created_at);
    if (Number.isFinite(ms) && ms > futureCutoffMs) {
      skewedEvents.push({ ...ev, clockSkewed: true });
    } else {
      validEvents.push({ ...ev, clockSkewed: false });
    }
  }

  const sortDesc = (a: ResearchEvent, b: ResearchEvent) => {
    const msA = parseTimestampMs(a.created_at);
    const msB = parseTimestampMs(b.created_at);
    return (Number.isFinite(msB) ? msB : 0) - (Number.isFinite(msA) ? msA : 0);
  };
  validEvents.sort(sortDesc);
  skewedEvents.sort(sortDesc);
  events = [...validEvents, ...skewedEvents];

  const countFromList = (list: ResearchEvent[], type: AnalyticsEventType) =>
    list.filter((e) => e.event_type === type).length;

  const totalVisits =
    cloudCounts?.visit != null
      ? cloudCounts.visit + countFromList(unsyncedLocal, 'visit')
      : countFromList(events, 'visit');
  const totalGenerations =
    cloudCounts?.generate != null
      ? cloudCounts.generate + countFromList(unsyncedLocal, 'generate')
      : countFromList(events, 'generate');
  const totalPdfExports =
    cloudCounts?.export_pdf != null
      ? cloudCounts.export_pdf + countFromList(unsyncedLocal, 'export_pdf')
      : countFromList(events, 'export_pdf');
  const totalWordExports =
    cloudCounts?.export_word != null
      ? cloudCounts.export_word + countFromList(unsyncedLocal, 'export_word')
      : countFromList(events, 'export_word');
  const totalPptxExports =
    cloudCounts?.export_pptx != null
      ? cloudCounts.export_pptx + countFromList(unsyncedLocal, 'export_pptx')
      : countFromList(events, 'export_pptx');
  const totalApkDownloads =
    cloudCounts?.download_apk != null
      ? cloudCounts.download_apk + countFromList(unsyncedLocal, 'download_apk')
      : countFromList(events, 'download_apk');
  const totalStudyLessons =
    cloudCounts?.study_lesson != null
      ? cloudCounts.study_lesson + countFromList(unsyncedLocal, 'study_lesson')
      : countFromList(events, 'study_lesson');
  const totalStudyGenerates =
    cloudCounts?.study_generate != null
      ? cloudCounts.study_generate + countFromList(unsyncedLocal, 'study_generate')
      : countFromList(events, 'study_generate');

  const totalDownloads = totalPdfExports + totalWordExports + totalPptxExports;

  const devices = {
    ios:
      cloudCounts?.ios != null
        ? cloudCounts.ios + unsyncedLocal.filter((e) => e.device === 'iOS').length
        : events.filter((e) => e.device === 'iOS').length,
    android:
      cloudCounts?.android != null
        ? cloudCounts.android + unsyncedLocal.filter((e) => e.device === 'Android').length
        : events.filter((e) => e.device === 'Android').length,
    desktop:
      cloudCounts?.desktop != null
        ? cloudCounts.desktop + unsyncedLocal.filter((e) => e.device === 'Desktop').length
        : events.filter((e) => e.device === 'Desktop').length,
  };

  return {
    events,
    isCloudSynced,
    serverNowMs: referenceNowMs,
    futureSkewCount: skewedEvents.length,
    totalVisits,
    totalGenerations,
    totalPdfExports,
    totalWordExports,
    totalPptxExports,
    totalApkDownloads,
    totalDownloads,
    totalStudyLessons,
    totalStudyGenerates,
    devices,
  };
}

/**
 * الاشتراك في تحديثات هذا المتصفح. أحداث بقية الزوار تصل مع التحديث الدوري للوحة
 */
export function subscribeToAnalyticsUpdates(onChange: () => void): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof window !== 'undefined') {
    const handleLocalUpdate = () => onChange();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_STORAGE_KEY) onChange();
    };
    window.addEventListener(ANALYTICS_UPDATED_EVENT, handleLocalUpdate);
    window.addEventListener('storage', handleStorage);
    cleanups.push(() => {
      window.removeEventListener(ANALYTICS_UPDATED_EVENT, handleLocalUpdate);
      window.removeEventListener('storage', handleStorage);
    });
  }

  return () => {
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  };
}
