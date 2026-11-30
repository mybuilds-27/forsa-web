import { deleteDoc, doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { deleteToken, getMessaging, getToken, type Messaging } from "firebase/messaging";
import { app, db } from "./firebase";

// بيتفحص قبل أي استخدام لأي API خاص بالـPush — متصفحات قديمة أو WebViews معينة (زي WebView
// فيسبوك اللي شفناها قبل كده في RegisterForm.tsx) ممكن ميدعموش الـAPIs دي خالص.
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

// Safari بتاع iOS بيدعم Web Push بس لو الموقع متثبّت فعليًا (إضافة للشاشة الرئيسية)، مش من
// تاب عادي — الفحصين دول (matchMedia وnavigator.standalone القديمة بتاعة iOS) مع بعض
// بيغطوا كل حالات "مثبّت" الممكنة.
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// الـtoken نفسه document id عشان تسجيل نفس الجهاز تاني (بعد مسح بيانات المتصفح مثلًا) يبقى
// idempotent (setDoc) من غير ما يتكرر نفس الجهاز أكتر من مرة في users/{uid}/fcmTokens.
async function saveTokenToFirestore(uid: string, token: string) {
  await setDoc(
    doc(db, "users", uid, "fcmTokens", token),
    {
      token,
      userAgent: navigator.userAgent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  rememberDeviceToken(uid, token);
}

// آخر توكن اتحفظ للجهاز ده ولمين — عشان تسجيل الخروج يعرف يمسحه من غير ما يطلبه من FCM.
const DEVICE_TOKEN_KEY = "elshoghl_push_token";

function rememberDeviceToken(uid: string, token: string) {
  try {
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify({ uid, token }));
  } catch {
    // localStorage مقفول — الخروج هيعتمد على getToken بس
  }
}

function readDeviceToken(uid: string): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DEVICE_TOKEN_KEY) || "null");
    return saved?.uid === uid && typeof saved.token === "string" ? saved.token : null;
  } catch {
    return null;
  }
}

// حقل بسيط على users/{uid} بيتحدّث لما تسجيل التوكن ينجح فعليًا — لوحة الأدمن بتعدّه بـ
// getCountFromServer (استعلام رخيص، مفيش قراءة مستندات) بدل collectionGroup على fcmTokens
// (اللي كانت هتحتاج قراءة كل توكن لكل جهاز لكل مستخدم بس عشان نعدّ المستخدمين الفريدين).
// معزولة بـtry/catch خاص بيها — فشلها ميأثرش على نجاح تفعيل التنبيهات نفسه (best-effort).
async function markPushEnabledOnUser(uid: string) {
  try {
    await updateDoc(doc(db, "users", uid), { pushEnabled: true });
  } catch (err) {
    console.error("[pushNotifications] فشل تسجيل pushEnabled", err);
  }
}

export type EnablePushResult = {
  // القرار الحقيقي من المتصفح — لازم نرجّعه دايمًا بمجرد ما يتحدد، حتى لو حصل فشل فني
  // بعد كده (تسجيل الـService Worker أو الحصول على توكن). لو رجّعنا null في الحالة دي
  // (زي ما كان بيحصل قبل كده)، الكومبوننت بيفقد معرفته إن الإذن اتوافق عليه فعلًا (حاجة
  // مبترجعش تاني أبدًا)، وبيفضل يتصرف كإنه لسه معلّق — ده اللي كان بيخلي الزرار يفضل ظاهر
  // حتى بعد موافقة حقيقية.
  permission: NotificationPermission;
  // false يعني الإذن اتوافق عليه لكن تسجيل الجهاز فعليًا فشل (SW أو getToken أو Firestore) —
  // حالة مختلفة عن رفض الإذن نفسه، والكومبوننت بيقرر يوري رسالة خطأ بناءً عليها لوحدها.
  tokenSaved: boolean;
  // مؤقتة للتشخيص (زي مشكلة عدم تسجيل التوكن على الموبايل) — تفاصيل الخطأ الحقيقي عشان
  // تتعرض على الشاشة مباشرة، بما إن مفيش DevTools Console سهلة الوصول على الموبايل.
  // تتشال بعد ما نلاقي السبب ونصلحه.
  errorDetail?: string;
};

// بيستخرج نص مفيد من أي خطأ — FirebaseError عندها code (زي messaging/token-subscribe-failed)،
// DOMException عندها name (زي NotAllowedError)، وأي Error عادي عنده message بس.
function describeError(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; name?: unknown; message?: unknown };
    const codeOrName = e.code ?? e.name;
    if (codeOrName && e.message) return `${codeOrName}: ${e.message}`;
    if (codeOrName) return String(codeOrName);
    if (e.message) return String(e.message);
  }
  return String(err);
}

const SW_READY_TIMEOUT_MS = 10000;

// navigator.serviceWorker.ready بترجع Promise ميتحلّش غير لما يبقى فيه Service Worker نشط
// فعليًا (activated) لنفس الـscope — register() لوحدها بترجع بمجرد قبول التسجيل، مش بالضرورة
// لما يبقى جاهز للاستخدام، وده كان بيسبب فشل getToken على أجهزة/شبكات أبطأ (خطأ حقيقي شفناه
// على الموبايل: "Subscription failed - no active Service Worker"). بنحط مهلة قصوى (10 ثواني)
// عشان الزرار ميفضلش "جاري التنفيذ..." للأبد لو حصل عطل نادر يمنع الـSW من الوصول لـactivated خالص.
async function waitForActiveServiceWorker(): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("انتهت مهلة انتظار تفعيل Service Worker (10 ثواني)")), SW_READY_TIMEOUT_MS);
  });
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

const GET_TOKEN_TIMEOUT_MS = 15000;

// getToken() (FCM SDK) بتعمل داخليًا PushManager.subscribe() وتسجّل الاشتراك مع سيرفرات FCM —
// طلب شبكة حقيقي لسيرفرات جوجل، من غير أي مهلة زمنية مدمجة في الـSDK نفسها. لوحظ إنها ممكن
// تفضل معلّقة بلا رد (لا نجاح ولا فشل) لدقايق على شبكات موبايل معينة أو مشاكل عابرة في FCM
// backend — نفس فئة المشكلة اللي اتصلحت في waitForActiveServiceWorker فوق، بنفس الحل
// (Promise.race بمهلة قصوى) عشان الزرار ميفضلش "جاري التفعيل..." للأبد.
async function getTokenWithTimeout(messaging: Messaging, options: Parameters<typeof getToken>[1]): Promise<string> {
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("انتهت مهلة انتظار توكن الإشعارات (15 ثانية)")), GET_TOKEN_TIMEOUT_MS);
  });
  return Promise.race([getToken(messaging, options), timeout]);
}

// تسجيل الـService Worker والحصول على التوكن وحفظه — مشترك بين التفعيل (بعد موافقة المستخدم) والتجديد.
async function registerDevice(uid: string): Promise<boolean> {
  await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  const registration = await waitForActiveServiceWorker();
  const messaging = getMessaging(app);
  const token = await getTokenWithTimeout(messaging, {
    vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });

  if (token) {
    await saveTokenToFirestore(uid, token);
    await markPushEnabledOnUser(uid);
  }
  return Boolean(token);
}

const REFRESHED_KEY_PREFIX = "elshoghl_push_refreshed_";

// تجديد صامت لتوكن مستخدم مسجّل دخول وموافق أصلًا (مبيطلبش إذن أبدًا) — مرة واحدة في الجلسة لكل حساب.
// الإشارة بتتكتب قبل المحاولة عشان نداءين ورا بعض ميعملوش تجديدين. لو sessionStorage مقفول مبيجددش.
export async function refreshPushToken(uid: string): Promise<void> {
  try {
    if (!isPushSupported() || Notification.permission !== "granted") return;
    if (sessionStorage.getItem(REFRESHED_KEY_PREFIX + uid)) return;
    sessionStorage.setItem(REFRESHED_KEY_PREFIX + uid, "1");
    await registerDevice(uid);
  } catch (err) {
    console.error("[pushNotifications] فشل تجديد التوكن", err);
  }
}

const SIGN_OUT_CLEANUP_TIMEOUT_MS = 5000;

// getToken قبل deleteToken مقصود: بيربط الـmessaging بالـService Worker بتاعنا. من غيره الـSDK بيسجّل
// واحد تاني بـscope مختلف، ومبيلغيش اشتراك الجهاز الحقيقي.
async function unregisterDevice(uid: string): Promise<void> {
  const known = readDeviceToken(uid);
  if (known) await deleteDoc(doc(db, "users", uid, "fcmTokens", known));
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscribed = registration ? await registration.pushManager.getSubscription() : null;
  if (!registration || !subscribed || Notification.permission !== "granted") return;
  const messaging = getMessaging(app);
  const token = await getTokenWithTimeout(messaging, {
    vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });
  if (token && token !== known) await deleteDoc(doc(db, "users", uid, "fcmTokens", token));
  await deleteToken(messaging);
}

// بيتنادى قبل signOut (الحذف محتاج المستخدم لسه مسجّل دخول) عشان الجهاز ميفضلش يستقبل إشعارات الحساب بعد
// الخروج. best-effort: أي فشل أو تأخير أكتر من 5 ثواني مبيمنعش الخروج.
export async function removePushTokenOnSignOut(uid: string): Promise<void> {
  try {
    if (!isPushSupported()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("انتهت مهلة مسح توكن الإشعارات (5 ثواني)")), SIGN_OUT_CLEANUP_TIMEOUT_MS);
    });
    try {
      await Promise.race([unregisterDevice(uid), timeout]);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.error("[pushNotifications] فشل مسح التوكن وقت الخروج", err);
  } finally {
    try {
      localStorage.removeItem(DEVICE_TOKEN_KEY);
      // لو دخل تاني في نفس التاب لازم يتجدد
      sessionStorage.removeItem(REFRESHED_KEY_PREFIX + uid);
    } catch {
      // متجاهلينها
    }
  }
}

// بيتنادى فقط كرد فعل مباشر لدوسة زرار من المستخدم (مش تلقائي أبدًا) — إذن الإشعارات
// one-shot في المتصفح، فلازم نحافظ على الفرصة الوحيدة دي لتوقيت مقصود من المستخدم نفسه.
// بيرجّع null بس لو محتاجناش نطلب الإذن أصلًا (isPushSupported=false) أو الطلب نفسه فشل
// (نادر جدًا) — أي حالة تانية بترجّع الإذن الحقيقي مضمون، بغض النظر عن نجاح تسجيل التوكن.
export async function enablePushNotifications(uid: string): Promise<EnablePushResult | null> {
  if (!isPushSupported()) return null;

  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch (err) {
    console.error("[pushNotifications] فشل طلب إذن الإشعارات", err);
    return null;
  }

  if (permission !== "granted") return { permission, tokenSaved: false };

  try {
    return { permission, tokenSaved: await registerDevice(uid) };
  } catch (err) {
    console.error("[pushNotifications] فشل تسجيل التوكن", err);
    return { permission, tokenSaved: false, errorDetail: describeError(err) };
  }
}
