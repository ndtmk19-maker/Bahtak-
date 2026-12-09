// نظام إدارة وتدوير مفاتيح Google Gemini عبر وسيط الخادم الآمن (/api/gemini)
// لا تُخزَّن أي مفاتيح سرية داخل كود الواجهة الأمامية أو GitHub لحمايتها من التعطيل التلقائي.

export const SYSTEM_PROXY_SENTINEL = '__SERVER_PROXY__';

let activeKeyOffset = Math.floor(Math.random() * 7);

/**
 * الحصول على المفتاح الفعّال: مفتاح المستخدم إن وُجد، وإلا معرّف وسيط الخادم الآمن
 */
export function getEffectiveGeminiKey(userKey?: string): string {
  if (userKey && userKey.trim() && userKey.trim() !== SYSTEM_PROXY_SENTINEL) {
    return userKey.trim();
  }
  return SYSTEM_PROXY_SENTINEL;
}

/**
 * تدوير مؤشر المفتاح على الخادم (مفيد عند الضغط 429 أو انتهاء الحصة)
 */
export function rotateSystemGeminiKey(): string {
  activeKeyOffset = (activeKeyOffset + 1) % 1000;
  return SYSTEM_PROXY_SENTINEL;
}

export function getSystemKeyOffset(): number {
  return activeKeyOffset;
}

/**
 * توزيع الطلبات المتوازية بالتناوب على المفاتيح السبعة لتفادي الضغط على مفتاح واحد
 */
export function nextSystemKeyOffset(): number {
  activeKeyOffset = (activeKeyOffset + 1) % 1000;
  return activeKeyOffset;
}

/**
 * عدد المفاتيح النشطة في النظام على الخادم
 */
export function getSystemKeysCount(): number {
  return 7;
}

/**
 * هل توجد مفاتيح نظام افتراضية جاهزة للعمل؟
 */
export function hasSystemGeminiKey(): boolean {
  return true;
}

/**
 * هل التوليد يعمل بالمفتاح الافتراضي للمنصة عبر الخادم وليس بمفتاح مخصص من المستخدم؟
 */
export function isUsingSystemKey(userKey?: string): boolean {
  return !userKey || !userKey.trim() || userKey.trim() === SYSTEM_PROXY_SENTINEL;
}
