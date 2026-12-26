"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  getAdditionalUserInfo,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  EmailAuthProvider,
  linkWithCredential,
  updatePassword,
  type UserCredential,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "@/lib/firebase";
import { normalizeEgyptianPhone } from "@/lib/phoneAuth";
import { normalizeEmail } from "@/lib/normalizeInput";
import { authErrorMessage } from "@/lib/errorMessages";
import { logClientError } from "@/lib/errorLog";
import { logFunnelEvent } from "@/lib/registrationFunnel";
import { sendVerificationEmailWithContinue } from "@/lib/emailVerificationGate";
import { FREE_JOBS_ACC, FREE_PLAN_LIMITS } from "@/lib/planLimits";
import { completeSignIn } from "@/lib/accountType";
import { clearGoogleAccountPicker, shouldPickGoogleAccount } from "@/lib/googleAccountPicker";
import { trackSignupCompleted } from "@/lib/analyticsEvents";

export type Role = "job_seeker" | "employer";

// بيتخزّن قبل signInWithRedirect عشان نعرف نكمّل التسجيل بيه لما المستخدم يرجع من جوجل —
// آمن لأن فلو واحد بس بيكون شغال في نفس الوقت لكل تاب، بغض النظر عن مين مستخدم الكومبوننت
// ده (صفحة /register أو مودال التقديم على وظيفة).
const PENDING_ROLE_STORAGE_KEY = "elshoghl_pending_auth_role";

// نفس القايمة المستخدمة في Navbar.tsx وpage.tsx وadmin/page.tsx لتحديد حساب الأدمن
const ADMIN_EMAILS = ["elshoghl27@gmail.com", "mohamedzakaria2727@gmail.com"];

// 20 ثانية بدل 15 المستخدمة في GET_TOKEN_TIMEOUT_MS بتاع pushNotifications.ts — تحدي
// reCAPTCHA + إرسال SMS عادة بياخد وقت أطول من مجرد جلب توكن FCM، وده بالظبط السيناريو
// اللي بنحاول نديله مهلة كافية قبل ما نعتبره تعليق (شوف sendCodeTimeout تحت).
const SEND_CODE_TIMEOUT_MS = 20000;
// كود داخلي لخطأ المهلة (مش من فايربيز) عشان phoneAuthErrorMessage تعرض رسالته العربية بدل
// الرسالة العامة "حصلت مشكلة غير متوقعة (كود: unknown)".
const SEND_CODE_TIMEOUT_CODE = "app/send-code-timeout";

const COLORS = {
  ink: "#14213D",
  inkSoft: "#4A5568",
  stamp: "#B03A14",
  success: "#2F6F4E",
};

// جوجل بيرفض/بيعقّد الـOAuth من جوه WebViews بتاعة فيسبوك/إنستجرام، فبنحذّر المستخدم
// يفتح الرابط في متصفح حقيقي بدل ما يتفاجئ بفشل صامت.
function isInAppWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|Instagram/i.test(navigator.userAgent || "");
}

// فايربيز مالوش "دخول بتليفون + باسورد" كطريقة مصادقة مستقلة — الحل الشائع إننا نربط
// (link) بيانات دخول إيميل/باسورد بنفس حساب التليفون، بإيميل داخلي وهمي مبني من الرقم
// نفسه، من غير ما المستخدم يشوفه أو يتفاعل معاه خالص. e164Phone هنا بصيغة زي +201012345678.
function phoneToSyntheticEmail(e164Phone: string): string {
  return `phone+${e164Phone.replace(/^\+/, "")}@elshoghl.internal`;
}

// جوجل والتليفون بيدخّلوا حساب موجود أو بيعملوا حساب جديد من نفس الخطوة — isNewUser من فايربيز هو اللي بيفرّق بينهم.
// بيتنادى فورًا بعد نجاح المصادقة (قبل routeAfterAuth)، لأن isNewUser بتبقى false في أي دخول بعد كده.
function trackIfNewAccount(cred: UserCredential, role: Role) {
  if (getAdditionalUserInfo(cred)?.isNewUser) trackSignupCompleted(cred.user.uid, role);
}

// رسالة auth/email-already-in-use في compact (صفحة /register) — نفس النص بيتقارن بيه في صندوق
// الخطأ عشان يظهر لينك "سجّل دخول" جنبها بس في الحالة دي (من غير state زيادة).
const EMAIL_EXISTS_MESSAGE = "الإيميل ده عنده حساب بالفعل —";

// checkPhoneAlreadyRegistered رجّعت true: الرقم ده رقم تواصل في بروفايل حساب تاني اتعمل بجوجل أو
// بالإيميل. بيظهر في التسجيل الجديد بالتليفون والدخول بالكود، ومعاه زرار "تسجيل الدخول" (نفس فكرة
// EMAIL_EXISTS_MESSAGE: بنقارن النص في صندوق الخطأ عشان نعرض الزرار).
const PHONE_OTHER_METHOD_MESSAGE = "الرقم ده متسجل بحساب تاني اتعمل بجوجل أو بالإيميل. سجّل دخولك بنفس الطريقة اللي استخدمتها أول مرة.";
const PHONE_LOGIN_HINT = "لو كنت سجّلت برقم الموبايل، اكتب رقمك بدل الإيميل، أو جرّب الدخول بجوجل.";
const MIN_PASSWORD_LENGTH = 6;

type Props = {
  role: Role;
  onRoleChange?: (role: Role) => void;
  // مودال التقديم على وظيفة بيستخدم الفورم دي بدور "باحث عن شغل" ثابت من غير توجل خالص —
  // showRoleToggle=false في الحالة دي.
  showRoleToggle?: boolean;
  // بيتنادى بعد ما الحساب يتأكد إنه موجود (سواء اتعمله إنشاء أو دخول) ومش حساب أدمن —
  // الصفحة بتستخدمه للتوجيه لـ/seeker أو /employer، والمودال بيستخدمه عشان يكمّل التقديم
  // على الوظيفة فورًا من غير ما يحتاج المستخدم يدوس "قدم الآن" تاني.
  // role = نوع الحساب المحفوظ، وselectedRole = الدور اللي كان مختار في الفورم وقت الدخول (ممكن يختلفوا).
  onSuccess: (role: Role, selectedRole: Role) => void;
  // بيتغيّر (counter) كل ما لينك "عندك حساب بالفعل؟" فوق اللوجو في register/page.tsx يتدوس
  // عليه — بيفتح فورم الإيميل في وضع "دخول" مباشرة. undefined يعني معندناش زرار خارجي بيطلب
  // كده (زي مودال التقديم على وظيفة).
  openLoginSignal?: number;
  // بيتنادى كل ما phoneLoading يتغيّر — المودالات اللي بتلف الفورم دي (RegisterModal.tsx)
  // بتستخدمه عشان تمنع قفل نفسها وقت طلب كود تحقق شغال، عشان متعملش unmount للفورم أثناء
  // ما clearRecaptchaVerifier() لسه مستخدم من جوه signInWithPhoneNumber المعلّق (شوف تعليق
  // getRecaptchaVerifier تحت). undefined يعني معندناش حد محتاج يعرف (زي /register نفسها).
  onBusyChange?: (busy: boolean) => void;
  // true بس لصفحة /register (خصوصًا لما بتتفتح كصفحة هبوط من إعلان فيسبوك) — بيقصّر فقرة
  // المزايا لسطر واحد (بدون تفاصيل حد الوظائف/الدعوات الشهري) وبيشيل تحذير "لو سجّلت قبل
  // كده بجوجل أو الإيميل"، وبيضيف سطر "عندك حساب؟ سجّل دخول". شاشة البداية نفسها (3 زراير
  // متساوية) زي المودالات بالظبط. افتراضيًا false، فمفيش أي تأثير على المودالات التلاتة
  // (ApplyButton.tsx، PublicJobsList.tsx، ContactReveal.tsx) اللي بتستخدم الفورم دي بردو.
  compact?: boolean;
};

export default function RegisterForm({
  role,
  onRoleChange,
  showRoleToggle = true,
  onSuccess,
  openLoginSignal,
  onBusyChange,
  compact = false,
}: Props) {
  const router = useRouter();

  const [isWebView, setIsWebView] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  // true بس أثناء معالجة عودة فعلية من signInWithRedirect بتاع جوجل (getRedirectResult رجعت
  // نتيجة حقيقية) — لغاية دلوقتي الصفحة كانت بترجع تعرض الفورم عادي وتفاعلي بالكامل من غير
  // أي مؤشر إن في حاجة بتحصل في الخلفية (قراءة/كتابة Firestore في routeAfterAuth)، وده كان
  // بيدي انطباع "الصفحة واقفة" لدقيقة-دقيقتين لحد ما ينجح تسجيل الدخول لوحده.
  const [processingRedirect, setProcessingRedirect] = useState(false);

  useEffect(() => {
    setIsWebView(isInAppWebView());
  }, []);

  // بيفتح فورم الإيميل في وضع "دخول" مباشرة كل ما openLoginSignal يتغيّر — أول render بيه
  // undefined أو 0 فمبيعملش حاجة، وبعدين أي زيادة (دوسة على اللينك) بتفتح الفورم.
  useEffect(() => {
    if (!openLoginSignal) return;
    setEmailPanelOpen(true);
    setLoginMode(true);
    setSelectedMethod("email");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLoginSignal]);

  // بتحدد أنهي قسم ظاهر تحت اختيار الدور: null يعني لسه في شاشة اختيار الطريقة (3 زراير)،
  // "phone"/"email" يعني المستخدم اختار الطريقة دي وحقولها ظاهرة تحتها. خطوة كود التحقق
  // (phoneStep === "enter-code") مستقلة تمامًا عن الـstate ده عمدًا — شوف التعليق فوق قسمها
  // في الـJSX تحت لسبب كده.
  // كل الأماكن (صفحة /register والمودالات التلاتة) بتبدأ على شاشة الاختيار (3 زراير متساوية).
  const [selectedMethod, setSelectedMethod] = useState<"phone" | "email" | null>(null);
  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  // في compact فورم الإيميل ممكن يتفتح من غير ضغطة على "التسجيل بالإيميل" (لينك "سجّل دخول")،
  // فبنسجّل method_selected مرة واحدة بس: يا إما عند الضغط على الزرار (openEmailAuth) يا إما
  // عند أول focus على حقل الإيميل (شوف handleEmailFieldFocus).
  const emailMethodLoggedRef = useRef(false);
  const [loginMode, setLoginMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailSaving, setEmailSaving] = useState(false);
  const [error, setError] = useState("");
  const [errorColor, setErrorColor] = useState(COLORS.stamp);
  const [googleLoading, setGoogleLoading] = useState(false);

  // مفيش خطوة "idle" — حقول الاسم ورقم الموبايل ظاهرة على طول تحت "أو" من غير ما يحتاج
  // المستخدم يدوس على أي رابط الأول.
  const [phoneStep, setPhoneStep] = useState<"enter-phone" | "enter-code">("enter-phone");
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phonePassword, setPhonePassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);

  useEffect(() => {
    onBusyChange?.(phoneLoading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneLoading]);
  // otpContext بيفرّق بين خطوة الكود بتاعة تسجيل جديد بالتليفون، وخطوة الكود بتاعة استرجاع
  // دخول مستخدم قديم اتسجل بالتليفون قبل ما يبقى عندنا باسورد (شوف handleOtpFallback تحت).
  const [otpContext, setOtpContext] = useState<"signup" | "login-fallback">("signup");
  // بيظهر لما مستخدم يجرب يدخل برقم تليفون + باسورد ويفشل — يديله فرصة يدخل بكود التحقق
  // القديم بدل ما يتقفل برّه، وبعدين نربطله الباسورد اللي كتبه عشان يستخدمه المرة الجاية.
  const [showOtpFallback, setShowOtpFallback] = useState(false);
  const [pendingLoginPhone, setPendingLoginPhone] = useState<string | null>(null);
  // نص الخطأ اللي اتعرض بعد فشل دخول بإيميل وباسورد — سطر PHONE_LOGIN_HINT بيظهر تحته بس طول ما
  // نفس الخطأ ده لسه معروض (أي setError تاني بيخفيه تلقائيًا من غير state زيادة).
  const [loginHintFor, setLoginHintFor] = useState("");
  // صندوق "تعيين باسورد جديد" الاختياري بعد دخول ناجح بالكود (صفحة /register بس، شوف handleVerifyCode).
  // newPasswordPhone = الرقم اللي اتأكد بالكود، للإيميل الداخلي لو الحساب لسه معندوش باسورد خالص.
  const [newPasswordPhone, setNewPasswordPhone] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [newPasswordSaving, setNewPasswordSaving] = useState(false);
  const [newPasswordDone, setNewPasswordDone] = useState(false);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  // عنصر DOM خاص بهذا الـmount بس (بدل id ثابت زي "recaptcha-container") — الفورم دي بتتحط
  // جوه أكتر من مكان (صفحة /register، مودال التقديم في ApplyButton.tsx، مودال حفظ الوظيفة
  // في PublicJobsList.tsx)، وكل واحد بيتفتح ويتقفل بشكل مستقل، فمينفعش نعتمد على id string
  // عام ممكن يتكرر لو أكتر من نسخة اتحطت في الصفحة في نفس الوقت.
  const recaptchaContainerRef = useRef<HTMLDivElement>(null);
  // محاولة إرسال كود واحدة في نفس الوقت: phoneLoading (state) مبيتحدّثش لحظيًا، فضغطتين ورا بعض
  // (أو Enter + ضغطة) كانوا ممكن يدخلوا الاتنين، والتانية تنضّف verifier الأولى وهي لسه شغالة.
  const sendCodeInFlightRef = useRef(false);
  // true من لحظة ما أي محاولة تسجيل جديدة تبدأ لحد ما routeAfterAuth بتاعتها يخلص أو يفشل.
  const authInProgressRef = useRef(false);

  // لما signInWithPopup يفشل (شائع جوه WebView) بنعمل fallback لـsignInWithRedirect، اللي
  // بيودّي المستخدم لجوجل وبيرجّعه لنفس الصفحة بعد ما يسجّل دخول. ملحوظة: لو ده حصل من
  // جوه مودال التقديم على وظيفة، الصفحة بترجع بالكامل (redirect = navigation حقيقي) وبالتالي
  // المودال مش هيفضل مفتوح — تسجيل الدخول هيتم فعليًا بس المستخدم هيحتاج يدوس "قدم الآن"
  // تاني. حالة نادرة (WebView + جوجل تحديدًا)، والمودال أصلًا بينصح باستخدام الإيميل أو
  // التليفون بدلها في الحالة دي.
  useEffect(() => {
    (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!result) return;
        // من هنا وبس من هنا — عودة فعلية من redirect جوجل (نتيجة حقيقية مش null). زائر
        // عادي للصفحة (مفيش redirect خالص) ماكانش هيشوف أي مؤشر تحميل، لأن processingRedirect
        // بيتفعّل بعد التأكد من النتيجة مباشرة مش قبل استدعاء getRedirectResult نفسها.
        setProcessingRedirect(true);
        try {
          const storedRole = localStorage.getItem(PENDING_ROLE_STORAGE_KEY) as Role | null;
          localStorage.removeItem(PENDING_ROLE_STORAGE_KEY);
          if (storedRole) {
            trackIfNewAccount(result, storedRole);
            await routeAfterAuth(storedRole);
          }
        } finally {
          setProcessingRedirect(false);
        }
      } catch (err: any) {
        console.error("Google redirect result failed", err);
        logClientError("google_redirect_result", err);
        setErrorColor(COLORS.stamp);
        setError(authErrorMessage(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // displayNameOverride بيتبعت بس من فلو التليفون — مصادقة فايربيز بالتليفون معندهاش
  // displayName خالص، فبنستخدم اسم كتبه المستخدم بنفسه في حقل "الاسم بالكامل" بدلًا منه.
  // requiresEmailVerification بيتبعت true بس من handleEmailSignUp (تسجيل جديد بإيميل/باسورد)
  // — أي مسار تاني (تليفون/جوجل) أو حساب موجود بالفعل مبيبعتوش خالص، فالحقل فاضل undefined
  // في مستنداتهم، وده اللي بيخلي فحص التأكيد في lib/emailVerificationGate.ts يستثنيهم تلقائيًا.
  async function routeAfterAuth(selectedRole: Role, displayNameOverride?: string, requiresEmailVerification?: boolean) {
    const user = auth.currentUser;
    if (!user) return;
    // هنا مش وقت الضغطة: لو المستخدم قفل نافذة جوجل وجرب تاني، اختيار الحساب لازم يظهر برضه
    clearGoogleAccountPicker();

    // لازم نفحص الأدمن هنا قبل أي حاجة — routeAfterAuth هي أول حاجة بتتنفذ فورًا بعد أي
    // تسجيل دخول جديد، بغض النظر عن السياق (صفحة أو مودال).
    if (ADMIN_EMAILS.includes(user.email || "")) {
      router.push("/admin");
      return;
    }

    // تسجيل الدخول لحساب موجود عمره ما يغيّر users/{uid}.userType (المودال دايمًا بيبعت "job_seeker"،
    // وتوجل /register ممكن يفضل على الافتراضي). المستند الجديد بس بياخد نوع، مستنتج من employers/job_seekers
    // قبل selectedRole، ودور onSuccess هو النوع المحفوظ/المستنتج مش اختيار الفورم. شوف lib/accountType.ts.
    const result = await completeSignIn({
      user,
      selectedRole,
      adminEmails: ADMIN_EMAILS,
      displayNameOverride,
      requiresEmailVerification,
    });
    if (result.admin) {
      router.push("/admin");
      return;
    }

    onSuccess(result.role, selectedRole);
  }

  async function handleGoogleSignIn() {
    setError("");
    setGoogleLoading(true);
    authInProgressRef.current = true;
    (window as any).fbq?.("trackCustom", "SelectSignupMethod", { method: "google" });
    logFunnelEvent("method_selected", role, "google");
    const provider = new GoogleAuthProvider();
    // نفس الـprovider بيتستخدم في الـpopup وفي الـredirect تحت
    if (shouldPickGoogleAccount()) provider.setCustomParameters({ prompt: "select_account" });
    try {
      const cred = await signInWithPopup(auth, provider);
      trackIfNewAccount(cred, role);
      await routeAfterAuth(role);
      authInProgressRef.current = false;
    } catch (err: any) {
      console.warn("popup failed, falling back to redirect", err);
      logClientError("google_popup_signin", err);

      // المستخدم قفل نافذة جوجل بنفسه (أو فيه محاولة تانية شغالة بالفعل) — مش خطأ تقني
      // نحتاج نعمله fallback بـsignInWithRedirect (اللي هيودّيه لجوجل تاني فورًا في نفس
      // التاب من غير ما يطلب)، إحنا بس بنوريه رسالة واضحة ونسيبه يجرب تاني لما يكون جاهز.
      if (err?.code === "auth/popup-closed-by-user" || err?.code === "auth/cancelled-popup-request") {
        authInProgressRef.current = false;
        setError(authErrorMessage(err));
        setGoogleLoading(false);
        return;
      }

      try {
        localStorage.setItem(PENDING_ROLE_STORAGE_KEY, role);
        await signInWithRedirect(auth, provider);
        // لو نجحت، المتصفح هيتنقل فعليًا لجوجل بره الصفحة دي — الصفحة هتتحمّل من جديد لما
        // المستخدم يرجع، فمفيش داعي نصفّر الـref هنا.
      } catch (err2: any) {
        console.error("Google redirect fallback failed", err2);
        logClientError("google_redirect_signin", err2);
        localStorage.removeItem(PENDING_ROLE_STORAGE_KEY);
        authInProgressRef.current = false;
        setError(authErrorMessage(err2));
        setGoogleLoading(false);
      }
    }
  }

  function openEmailAuth() {
    setError("");
    setEmailPanelOpen(true);
    setLoginMode(false);
    setSelectedMethod("email");
    emailMethodLoggedRef.current = true;
    (window as any).fbq?.("trackCustom", "SelectSignupMethod", { method: "email" });
    logFunnelEvent("method_selected", role, "email");
  }

  // في compact: لو الفورم اتفتح من غير الضغط على "التسجيل بالإيميل" (لينك "سجّل دخول")، بنسجّل
  // الاختيار (Pixel + funnel) مرة واحدة بس عند أول focus على حقل الإيميل. في غير compact مبيعملش
  // حاجة (التسجيل بيتم في openEmailAuth عند الضغط على "التسجيل بالإيميل" زي ما كان).
  function handleEmailFieldFocus() {
    if (!compact || emailMethodLoggedRef.current) return;
    emailMethodLoggedRef.current = true;
    (window as unknown as { fbq?: (...args: unknown[]) => void }).fbq?.("trackCustom", "SelectSignupMethod", {
      method: "email",
    });
    logFunnelEvent("method_selected", role, "email");
  }

  // مفيش صفحة دخول منفصلة — "الدخول" وضع (loginMode) جوه نفس فورم الإيميل (إيميل أو رقم موبايل +
  // باسورد، زرار "دخول"). دول بيبدّلوا بين الوضعين من غير ما يمسحوا اللي المستخدم كتبه، وبيشتغلوا
  // من أي مكان في compact (حتى لو المستخدم كان على حقول التليفون).
  function switchToLogin() {
    setError("");
    setEmailPanelOpen(true);
    setSelectedMethod("email");
    setLoginMode(true);
  }

  function switchToSignup() {
    setError("");
    setLoginMode(false);
  }

  function closeEmailAuth() {
    // بعد نجاح الدخول/التسجيل (authInProgressRef لسه true لحد ما routeAfterAuth يخلص) الفورم يفضل ظاهر بزرار "جاري التنفيذ..." بدل شاشة الاختيار لحظة قبل التوجيه
    if (authInProgressRef.current) return;
    setEmailPanelOpen(false);
    setLoginMode(false);
    setSelectedMethod(null);
    setEmail("");
    setPassword("");
    setError("");
    setShowOtpFallback(false);
    setPendingLoginPhone(null);
    // لو المستخدم كان في نص استرجاع دخول بالـOTP وقفل الفورم، نرجّع كل حاجة لوضعها الطبيعي
    if (otpContext === "login-fallback") {
      setOtpContext("signup");
      setPhoneStep("enter-phone");
      setOtpCode("");
      setConfirmationResult(null);
    }
  }

  // اختيار "التسجيل بالتليفون" من شاشة اختيار الطريقة — مفيش تتبّع Pixel/funnel هنا، لأن
  // الحدث الحقيقي بتاع اختيار طريقة التليفون بيتفعّل بعدين جوه handleSendCode لما المستخدم
  // فعليًا يدوس "كمّل التسجيل"، زي ما كان بالظبط قبل التصميم الجديد.
  function selectPhoneMethod() {
    setError("");
    // finalCta() بيقرر الزرار الأحمر من emailPanelOpen مش selectedMethod — في compact الإيميل
    // كان مفتوح، فلازم نقفله هنا وإلا الزرار يفضل "إنشاء حساب" بالإيميل رغم عرض حقول التليفون.
    // (في المودالات هو false أصلًا هنا، فمفيش تغيير.)
    setEmailPanelOpen(false);
    setSelectedMethod("phone");
  }

  // "رجوع" من حقول التليفون لشاشة اختيار الطريقة — من غير مسح أي بيانات كتبها المستخدم
  // (اسم/رقم/باسورد) عشان لو رجع يختار تليفون تاني يلاقيها لسه موجودة.
  function backToMethodChooser() {
    setError("");
    setSelectedMethod(null);
  }

  async function handleEmailSignUp() {
    setError("");
    setErrorColor(COLORS.stamp);
    setEmailSaving(true);
    authInProgressRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, normalizeEmail(email), password);
      trackSignupCompleted(cred.user.uid, role);
      // فشل إرسال لينك التأكيد (شبكة بطيئة مثلًا) ميوقفش إنشاء الحساب نفسه — المستخدم يقدر
      // يطلب لينك تاني بعدين من رسالة EmailVerificationNotice.
      try {
        await sendVerificationEmailWithContinue(cred.user, role);
      } catch (err) {
        console.error("Send email verification failed", err);
        logClientError("send_email_verification", err);
      }
      closeEmailAuth();
      await routeAfterAuth(role, undefined, true);
    } catch (err: any) {
      console.error("Email sign up failed", err);
      logClientError("email_signup", err);
      // في compact بس (صفحة /register): رسالة ودّية + لينك "سجّل دخول" بيظهر جنبها في صندوق الخطأ
      // (شوف EMAIL_EXISTS_MESSAGE تحت). المودالات لسه على رسالة authErrorMessage العادية.
      setError(compact && err?.code === "auth/email-already-in-use" ? EMAIL_EXISTS_MESSAGE : authErrorMessage(err));
    } finally {
      authInProgressRef.current = false;
      setEmailSaving(false);
    }
  }

  async function handleEmailLogin() {
    setError("");
    setErrorColor(COLORS.stamp);
    setEmailSaving(true);
    authInProgressRef.current = true;
    try {
      await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
      closeEmailAuth();
      await routeAfterAuth(role);
    } catch (err: any) {
      console.error("Email login failed", err);
      logClientError("email_login", err);
      const message = authErrorMessage(err);
      setError(message);
      if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(err?.code)) {
        setLoginHintFor(message);
      }
    } finally {
      authInProgressRef.current = false;
      setEmailSaving(false);
    }
  }

  // فورم "دخول" بياخد رقم موبايل أو إيميل في حقل واحد — بنفرّق بينهم برقم مصري صحيح ولا لأ.
  async function handleUnifiedLogin() {
    // الحروف المخفية بتتشال قبل ما نقرر رقم ولا إيميل
    const identifier = normalizeEmail(email);
    const normalizedPhone = normalizeEgyptianPhone(identifier);
    if (normalizedPhone) {
      await handlePhonePasswordLogin(normalizedPhone);
    } else {
      await handleEmailLogin();
    }
  }

  async function handlePhonePasswordLogin(normalizedPhone: string) {
    setError("");
    setErrorColor(COLORS.stamp);
    setEmailSaving(true);
    authInProgressRef.current = true;
    try {
      await signInWithEmailAndPassword(auth, phoneToSyntheticEmail(normalizedPhone), password);
      closeEmailAuth();
      await routeAfterAuth(role);
    } catch (err: any) {
      // ده ممكن يبقى باسورد غلط، أو حساب قديم اتسجل بالتليفون قبل ما يبقى عندنا باسورد
      // خالص — مقدرش أفرّق بينهم من نوع الخطأ لوحده، فبديله فرصة يدخل بكود التحقق بدلها.
      console.error("Phone password login failed", err);
      logClientError("phone_password_login", err);
      setError("الباسورد غلط، أو الحساب ده لسه معندوش باسورد متسجل.");
      setPendingLoginPhone(normalizedPhone);
      setShowOtpFallback(true);
    } finally {
      authInProgressRef.current = false;
      setEmailSaving(false);
    }
  }

  // مستخدم قديم اتسجل بالتليفون قبل ما نضيف الباسورد — بنرجّعه لمسار الـOTP القديم عشان
  // يقدر يدخل، وبعد ما يتأكد الكود بنربط نفس الباسورد اللي كان كاتبه فوق (handleVerifyCode).
  // اللينك بيظهر كمان أول ما حقل الدخول يبقى فيه رقم مصري صحيح (من غير محاولة فاشلة قبله)، فالرقم
  // المكتوب حاليًا له الأولوية على pendingLoginPhone (رقم آخر محاولة فاشلة).
  function handleOtpFallback() {
    const phone = normalizeEgyptianPhone(normalizeEmail(email)) || pendingLoginPhone;
    if (!phone) return;
    setOtpContext("login-fallback");
    setPhoneNumber(phone);
    setPendingLoginPhone(phone);
    setShowOtpFallback(false);
    setError("");
    // السياق بيتبعت صريح: setOtpContext فوق لسه ما اتطبقش جوه handleSendCode في نفس الضغطة، فكانت
    // بتقرا "signup" القديمة وتطلب الاسم بالكامل.
    handleSendCode(phone, "login-fallback");
  }

  function cancelLoginOtp() {
    setPhoneStep("enter-phone");
    setOtpCode("");
    setConfirmationResult(null);
    setOtpContext("signup");
    setShowOtpFallback(true);
    setError("");
  }

  // بعد ما أي تحقق بالتليفون (تسجيل جديد أو استرجاع دخول) ينجح، بنربط الباسورد اللي كتبه
  // المستخدم بالحساب — بس لو الحساب معندوش credential باسورد مربوط بالفعل (مستخدم اتسجل
  // بالتليفون قبل التعديل ده ولسه معندوش باسورد). فشل الربط ميوقفش تسجيل الدخول نفسه.
  async function linkPasswordIfNeeded(passwordToLink: string, normalizedPhone: string) {
    const user = auth.currentUser;
    // في حالة استرجاع الدخول، passwordToLink ممكن يكون مجرد "محاولة" كتبها المستخدم قبل ما
    // يكتشف إن حسابه لسه معندوش باسورد — لو أقل من 6 أحرف مش هنربطها كباسورد فعلي بدون
    // تأكيد صريح منه، ونسيبه يقدر يعمل كده لاحقًا بدل ما نفرض عليه باسورد قصير مش قاصده.
    if (!user || passwordToLink.trim().length < 6) return;
    if (user.providerData.some((p) => p.providerId === "password")) return;
    try {
      await linkWithCredential(user, EmailAuthProvider.credential(phoneToSyntheticEmail(normalizedPhone), passwordToLink));
    } catch (err) {
      console.error("Failed to link password credential to phone account", err);
      logClientError("phone_link_password", err);
    }
  }

  // صندوق "تعيين باسورد جديد" بعد دخول بالكود (شوف handleVerifyCode). لو الحساب عنده باسورد بالفعل
  // بنغيّره بـupdatePassword، ولو لسه معندوش بنربط باسورد على الإيميل الداخلي زي التسجيل بالظبط.
  async function handleSetNewPassword() {
    setErrorColor(COLORS.stamp);
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`الباسورد لازم يكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل`);
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setError("الباسورد والتأكيد مش زي بعض");
      return;
    }
    const user = auth.currentUser;
    if (!user || !newPasswordPhone) {
      await finishAfterNewPasswordBox();
      return;
    }
    setError("");
    setNewPasswordSaving(true);
    try {
      if (user.providerData.some((p) => p.providerId === "password")) {
        await updatePassword(user, newPassword);
      } else {
        await linkWithCredential(user, EmailAuthProvider.credential(phoneToSyntheticEmail(newPasswordPhone), newPassword));
      }
      setNewPasswordDone(true);
      setErrorColor(COLORS.success);
      setError("تم حفظ الباسورد الجديد. المرة الجاية ادخل برقم موبايلك والباسورد ده.");
    } catch (err: any) {
      console.error("Set new password failed", err);
      logClientError("phone_set_new_password", err);
      setError(
        err?.code === "auth/requires-recent-login"
          ? "لازم تسجّل دخول بالكود مرة تانية قبل تغيير الباسورد."
          : authErrorMessage(err)
      );
    } finally {
      setNewPasswordSaving(false);
    }
  }

  // "تخطي" أو "متابعة" من صندوق الباسورد الجديد: نفس توجيه الدخول بالكود العادي.
  // (من غير authInProgressRef: فورم الإيميل اللي بيقرأه closeEmailAuth مخفي طول ما الصندوق ظاهر)
  async function finishAfterNewPasswordBox() {
    setNewPasswordSaving(true);
    try {
      await routeAfterAuth(role);
    } catch (err) {
      console.error("Route after new password box failed", err);
      logClientError("phone_route_after_password_box", err);
      setErrorColor(COLORS.stamp);
      setError(authErrorMessage(err));
    } finally {
      setNewPasswordSaving(false);
    }
  }

  async function handlePasswordReset() {
    if (!normalizeEmail(email)) {
      setErrorColor(COLORS.stamp);
      setError('اكتب إيميلك في الحقل فوق الأول، وبعدين دوس "نسيت الباسورد؟"');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, normalizeEmail(email));
      setErrorColor(COLORS.success);
      setError("اتبعتلك لينك إعادة تعيين الباسورد على إيميلك");
    } catch (err: any) {
      console.error("Password reset failed", err);
      logClientError("password_reset", err);
      setErrorColor(COLORS.stamp);
      setError(authErrorMessage(err));
    }
  }

  // مفيش كود خطأ فايربيز موثوق نميّز بيه "فشل بسبب reCAPTCHA جوه WebView" تحديدًا — فشل
  // reCAPTCHA جوه WebView بيطلع بأكواد عامة أو غير متوقعة (مش كود مخصص). فبدل ما نحاول
  // نستنتج السبب من نوع الخطأ نفسه، بنستخدم isWebView اللي أصلاً عندنا (كشف مستقل وموثوق
  // من الـUser-Agent) — لو authErrorMessage المشتركة رجعت الرسالة العامة الافتراضية (يعني
  // مفيش كود محدد معروف لهذا الخطأ) وإحنا جوه WebView، الأرجح إنه بسبب reCAPTCHA، فبنوجّه
  // المستخدم لفتح متصفح حقيقي بدل الرسالة العامة.
  function phoneAuthErrorMessage(err: any): string {
    if (err?.code === SEND_CODE_TIMEOUT_CODE) {
      return "إرسال كود التحقق اتأخر أكتر من اللازم — اضغط تاني، ولو اتكررت جرب من متصفح تاني أو سجّل بالإيميل";
    }
    const specific = authErrorMessage(err);
    const isGenericFallback = specific.startsWith("حصلت مشكلة غير متوقعة");
    if (isGenericFallback && isWebView) {
      return "التسجيل بالتليفون مش شغال من جوه المتصفح ده — افتح الصفحة في متصفح حقيقي (كروم أو سفاري) وجرب تاني";
    }
    return specific;
  }

  // بينضّف أي verifier اتعمله render قبل كده على العنصر ده (لو موجود) — لازم تتنادى قبل أي
  // إنشاء verifier جديد على نفس العنصر، وإلا بيطلع "reCAPTCHA has already been rendered in
  // this element". آمنة تتنادى حتى لو مفيش verifier أصلاً (بترجع من غير ما تعمل حاجة).
  function clearRecaptchaVerifier() {
    try {
      recaptchaVerifierRef.current?.clear();
    } catch (err) {
      console.warn("Recaptcha clear failed", err);
    }
    recaptchaVerifierRef.current = null;
    // clear() مش دايمًا بيشيل كل اللي grecaptcha سابه جوه العنصر (خصوصًا لو التحدي كان لسه معلّق
    // أو اتقطع بسبب الشبكة/المهلة) — فبنفضّي الحاوية بالكامل، والـverifier الجديد بيترسم على عنصر جديد.
    recaptchaContainerRef.current?.replaceChildren();
  }

  // بننضّف الـverifier القديم (لو فيه) ونعمل واحد جديد في كل نداء — مش بنسيب نفس الـinstance
  // يتعاد استخدامه بين محاولات الإرسال (تسجيل جديد، تغيير الرقم، إعادة إرسال، fallback الـOTP
  // القديم). ده الحل الرسمي لمشكلة "reCAPTCHA has already been rendered in this element":
  // أي محاولة إرسال تانية على نفس العنصر من غير clear() الأول بتطلّع نفس الخطأ. بنستهدف
  // عنصر DOM بالـref مباشرة (recaptchaContainerRef) بدل id string ثابت — آمن حتى لو فيه أكتر
  // من نسخة من الفورم دي متحطة في الصفحة.
  // كل محاولة بتترسم على عنصر div جديد جوه الحاوية (مش على الحاوية نفسها)، فمفيش أي احتمال إن
  // grecaptcha يلاقي نفس العنصر "already rendered" من محاولة قبلها اتقطعت ومعرفناش ننضّفها.
  function getRecaptchaVerifier(): RecaptchaVerifier {
    clearRecaptchaVerifier();
    const host = recaptchaContainerRef.current;
    if (!host) throw new Error("recaptcha container is not mounted");
    const target = document.createElement("div");
    host.appendChild(target);
    recaptchaVerifierRef.current = new RecaptchaVerifier(auth, target, {
      size: "invisible",
    });
    return recaptchaVerifierRef.current;
  }

  // signInWithPhoneNumber (بيشمل تحدي reCAPTCHA الصامتة جواها) معندهاش timeout مدمج — لو
  // الشبكة علّقت أثناء تحميل/تحقق reCAPTCHA (شائع جوه WebView فيسبوك/إنستجرام أو شبكات بطيئة)،
  // الطلب ممكن يفضل معلّق للأبد، وphoneLoading هيفضل true معاه للأبد (يقفل المودال تمامًا من
  // غير أي رسالة، شوف onBusyChange فوق). نفس نمط getTokenWithTimeout في pushNotifications.ts.
  // بترجع cancel كمان: لو الإرسال نجح أو فشل قبل المهلة، الـtimer بيتلغي بدل ما يرفض promise
  // محدش مستنيه بعد 20 ثانية (unhandled rejection في الكونسول).
  function sendCodeTimeout(): { promise: Promise<never>; cancel: () => void } {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const promise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error("انتهت مهلة إرسال كود التحقق (20 ثانية)") as Error & { code?: string };
        err.code = SEND_CODE_TIMEOUT_CODE;
        reject(err);
      }, SEND_CODE_TIMEOUT_MS);
    });
    return { promise, cancel: () => clearTimeout(timer) };
  }

  // لو الكومبوننت اتشال من الشاشة (المستخدم قفل مودال التسجيل/التقديم) وفيه verifier لسه
  // متعمّله render، لازم ننضفه — من غيره بيفضل widget معلّق من غير حاجة تقدر تنضفه تاني
  // (الـref نفسه بيروح مع الكومبوننت)، وأي فتح جديد للفورم في نفس التاب ممكن يصطدم بيه.
  useEffect(() => {
    return () => {
      clearRecaptchaVerifier();
    };
  }, []);

  // مفيش "إلغاء" كامل للتليفون دلوقتي (الحقول ظاهرة على طول، مفيش حاجة تتقفل) — بس لو
  // المستخدم وصل لخطوة الكود وعايز يغيّر الرقم، بيرجّعه لخطوة إدخال الرقم من غير ما يمسح
  // الاسم أو الرقم أو الباسورد اللي كتبهم قبل كده.
  function resetPhoneCodeStep() {
    setPhoneStep("enter-phone");
    setOtpCode("");
    setConfirmationResult(null);
    setError("");
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 3000);
    } catch (err) {
      console.error("Copy link failed", err);
    }
  }

  // phoneOverride بتتبعت من handleOtpFallback عشان تتفادى قراءة state الـphoneNumber قبل
  // ما يتحدّث فعليًا (setState مش متزامن) — من غيرها هيتبعت الرقم القديم مش الجديد.
  async function handleSendCode(phoneOverride?: string, contextOverride?: "signup" | "login-fallback") {
    if (sendCodeInFlightRef.current) return;
    setError("");
    setErrorColor(COLORS.stamp);

    const isSignup = (contextOverride ?? otpContext) === "signup";

    // الباسورد بقى بيتطلب في خطوة الكود (تحت) مش هنا — الشاشة الأولى بقت اسم ورقم بس، عشان
    // تبقى أبسط لمستخدم أقل دراية بالتكنولوجيا. شوف handleVerifyCode للتحقق من الباسورد.
    if (isSignup && !fullName.trim()) {
      setError("اكتب اسمك بالكامل");
      return;
    }

    const normalized = normalizeEgyptianPhone((phoneOverride ?? phoneNumber).trim());
    if (!normalized) {
      setError("اكتب رقم موبايل مصري صحيح (مثال: 01012345678)");
      return;
    }

    sendCodeInFlightRef.current = true;
    setPhoneLoading(true);
    try {
      await sendCodeAfterValidation(normalized, isSignup);
    } finally {
      sendCodeInFlightRef.current = false;
      setPhoneLoading(false);
    }
  }

  // باقي handleSendCode بعد التحقق من الاسم والرقم — اتفصلت بس عشان الـfinally فوق يضمن إن
  // sendCodeInFlightRef وphoneLoading يرجعوا false في كل الحالات (نجاح، خطأ، رقم متسجل قبل كده).
  async function sendCodeAfterValidation(normalized: string, isSignup: boolean) {
    // بنتأكد الرقم ده مش رقم تواصل لحساب تاني اتعمل بجوجل أو الإيميل قبل ما نبعت الكود أصلًا —
    // في التسجيل الجديد وفي الدخول بالكود الاتنين: الكود لرقم مالوش حساب دخول بالتليفون بيعمل حساب
    // جديد فاضي حتى من شاشة الدخول. الدالة بترجّع false لو الرقم ده رقم دخول لحساب موجود (الكود
    // هيدخّله حسابه). لو الفحص نفسه فشل (شبكة مثلًا) بنكمّل عادي، لأنه تحقق إضافي مش بوابة أمان.
    try {
      const checkPhone = httpsCallable(functions, "checkPhoneAlreadyRegistered");
      const result = await checkPhone({ phone: normalized });
      if ((result.data as { alreadyRegistered?: boolean } | null)?.alreadyRegistered) {
        setError(PHONE_OTHER_METHOD_MESSAGE);
        return;
      }
    } catch (err) {
      console.error("Phone conflict check failed", err);
      logClientError("phone_conflict_check", err);
    }

    if (isSignup) {
      (window as any).fbq?.("trackCustom", "SelectSignupMethod", { method: "phone" });
      logFunnelEvent("method_selected", role, "phone");
    }

    const timeout = sendCodeTimeout();
    try {
      const verifier = getRecaptchaVerifier();
      const result = await Promise.race([signInWithPhoneNumber(auth, normalized, verifier), timeout.promise]);
      setConfirmationResult(result);
      setPhoneStep("enter-code");
    } catch (err: any) {
      console.error("Send code failed", err);
      logClientError("phone_send_code", err);
      setError(phoneAuthErrorMessage(err));
      // ننضّف الـverifier والحاوية فورًا بعد أي خطأ (بما فيه المهلة)، فالضغطة الجاية بتبدأ على
      // عنصر جديد تمامًا من غير ريفريش.
      clearRecaptchaVerifier();
    } finally {
      timeout.cancel();
    }
  }

  async function handleVerifyCode() {
    if (!confirmationResult) return;
    const normalized = normalizeEgyptianPhone(phoneNumber.trim());
    if (!normalized) return;
    setError("");
    setErrorColor(COLORS.stamp);

    const isSignup = otpContext === "signup";
    // الباسورد اتنقل هنا (شوف handleSendCode) — بنتحقق منه قبل ما نحاول نأكد الكود، عشان
    // مانضيّعش محاولة تأكيد فعلية لو الباسورد لسه ناقص.
    if (isSignup && (!phonePassword || phonePassword.length < 6)) {
      setError("اختار باسورد 6 أحرف على الأقل");
      return;
    }

    setPhoneLoading(true);
    authInProgressRef.current = true;
    try {
      const cred = await confirmationResult.confirm(otpCode.trim());
      trackIfNewAccount(cred, role);
      await linkPasswordIfNeeded(isSignup ? phonePassword : password, normalized);
      if (isSignup) {
        await routeAfterAuth(role, fullName.trim());
      } else if (compact && auth.currentUser?.providerData.some((p) => p.providerId === "phone")) {
        // دخول بالكود في صفحة /register: صندوق "تعيين باسورد جديد" اختياري قبل التوجيه (زرار
        // "تخطي" بيكمّل على طول). في المودالات بنكمّل التوجيه زي ما هو، لأن مودال ContactReveal
        // بيتقفل لوحده أول ما المستخدم يسجّل دخول، فالصندوق مكانش هيلحق يظهر.
        setPhoneStep("enter-phone");
        setOtpCode("");
        setConfirmationResult(null);
        setNewPasswordPhone(normalized);
      } else {
        await routeAfterAuth(role);
      }
    } catch (err: any) {
      console.error("Verify code failed", err);
      logClientError("phone_verify_code", err);
      setError(phoneAuthErrorMessage(err));
    } finally {
      authInProgressRef.current = false;
    }
    setPhoneLoading(false);
  }

  // الزرار النهائي الأحمر بيتكيّف مع الخطوة الحالية بدل ما يبقى فيه زرار submit منفصل جوه
  // كل قسم. خطوة تأكيد كود الـOTP (تسجيل جديد أو استرجاع دخول) ليها الأولوية القصوى لو
  // بدأت فعليًا، حتى لو فورم الإيميل لسه مفتوح تقنيًا — بعد كده فورم الإيميل، وأخيرًا حقول
  // الاسم/التليفون الافتراضية.
  function finalCta(): { label: string; onClick: () => void; disabled: boolean } {
    if (newPasswordPhone) {
      return newPasswordDone
        ? { label: "متابعة", onClick: finishAfterNewPasswordBox, disabled: newPasswordSaving }
        : { label: "حفظ الباسورد", onClick: handleSetNewPassword, disabled: newPasswordSaving };
    }
    if (phoneStep === "enter-code") {
      return {
        label: otpContext === "login-fallback" ? "دخول" : "إنشاء حساب مجانًا",
        onClick: handleVerifyCode,
        disabled: phoneLoading,
      };
    }
    if (emailPanelOpen) {
      return loginMode
        ? { label: "دخول", onClick: handleUnifiedLogin, disabled: emailSaving }
        : { label: "إنشاء حساب مجانًا", onClick: handleEmailSignUp, disabled: emailSaving };
    }
    return { label: "كمّل التسجيل", onClick: () => handleSendCode(), disabled: phoneLoading };
  }

  const cta = finalCta();
  // شاشة اختيار الطريقة (3 زراير) ظاهرة بس لو لسه مفيش طريقة مختارة ومفيش OTP جاري —
  // بتستخدم كمان لإخفاء زرار الـCTA الأحمر والخطأ وقت ما تكون هي الظاهرة.
  const showingChooser = selectedMethod === null && phoneStep !== "enter-code" && !newPasswordPhone;
  // لينك "سجّل دخول بالكود" بيظهر بعد محاولة فاشلة، أو أول ما حقل الدخول يبقى فيه رقم مصري صحيح.
  const showCodeLoginLink = showOtpFallback || (loginMode && !!normalizeEgyptianPhone(normalizeEmail(email)));

  // تحذير WebView (فتح الرابط في متصفح حقيقي) — بيظهر في شاشة الاختيار جوه WebView.
  const webViewWarning = (
    <div style={{ textAlign: "center", fontSize: 11.5, color: "#8A570D", marginTop: -4 }}>
      ⚠️ التليفون وجوجل ممكن ميشتغلوش من جوه التطبيق ده — لو حابب تستخدمهم، افتح
      الرابط في متصفح حقيقي (⋮ ← "افتح في المتصفح").{" "}
      <button type="button" onClick={handleCopyLink} style={{ ...smallLinkStyle, fontSize: 11.5, color: "#8A570D" }}>
        {linkCopied ? "✓ اتنسخ الرابط" : "نسخ الرابط"}
      </button>
    </div>
  );

  return (
    <div dir="rtl">
      {processingRedirect && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            background: "rgba(20,33,61,0.06)",
            border: `1px solid ${COLORS.ink}22`,
            borderRadius: 10,
            padding: "12px 16px",
            marginBottom: 16,
            fontSize: 14,
            fontWeight: 700,
            color: COLORS.ink,
          }}
        >
          <span
            style={{
              display: "inline-block",
              width: 16,
              height: 16,
              border: `2px solid ${COLORS.ink}33`,
              borderTopColor: COLORS.ink,
              borderRadius: "50%",
              animation: "elshoghl-redirect-spin 0.8s linear infinite",
            }}
          />
          بيتم تسجيل الدخول...
        </div>
      )}
      <style>{`@keyframes elshoghl-redirect-spin { to { transform: rotate(360deg); } }`}</style>

      {showRoleToggle && (
        <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          <RoleToggleButton
            active={role === "job_seeker"}
            onClick={() => onRoleChange?.("job_seeker")}
            icon="🔍"
            label="باحث عن شغل"
          />
          <RoleToggleButton
            active={role === "employer"}
            onClick={() => onRoleChange?.("employer")}
            icon="🏢"
            label="صاحب عمل"
          />
        </div>
      )}

      <div style={{ textAlign: "center", marginBottom: 14 }}>
        <span
          style={{
            display: "inline-block",
            background: "rgba(47,111,78,0.12)",
            color: COLORS.success,
            fontWeight: 700,
            fontSize: 12.5,
            padding: "6px 14px",
            borderRadius: 999,
          }}
        >
          {/* أصحاب الأعمال عندهم باقة مجانية محدودة (lib/planLimits.ts) مش مجاني بالكامل، فالنص بيتغيّر حسب الدور */}
          {role === "employer"
            ? "باقة مجانية لأصحاب الأعمال، دون مستندات"
            : compact
              ? "🎉 مجاني بالكامل من غير أي مستندات"
              : "🎉 مجاني بالكامل للباحثين عن شغل"}
        </span>
        {!compact && role === "employer" && (
          <div
            style={{
              marginTop: 10,
              maxWidth: 340,
              marginLeft: "auto",
              marginRight: "auto",
              fontSize: 12.5,
              color: COLORS.success,
              lineHeight: 1.7,
              fontWeight: 600,
            }}
          >
            دون مستندات أو رسوم: انشر حتى {FREE_JOBS_ACC} شهريًا (تبقى كل وظيفة نشطة{" "}
            {FREE_PLAN_LIMITS.activeDays} يومًا)، و{FREE_PLAN_LIMITS.invitationsPerMonth} دعوات تقديم شهريًا
          </div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 4 }}>
        {/* خطوة كود التحقق (OTP) — مستقلة عمدًا عن selectedMethod، لأنها بتغطي مسارين: تسجيل
            جديد بالتليفون (selectedMethod === "phone") واسترجاع دخول مستخدم قديم بالتليفون
            بدأ من جوه قسم الإيميل (handleOtpFallback، selectedMethod ساعتها لسه "email"). لو
            ربطناها بـselectedMethod === "phone" بس، فلو الاسترجاع من الإيميل هيتكسر. */}
        {/* صندوق "تعيين باسورد جديد" الاختياري بعد دخول ناجح بالكود (صفحة /register بس، شوف
            handleVerifyCode). الزرار الأحمر تحت بيحفظ، و"تخطي" بيكمّل للحساب على طول. */}
        {newPasswordPhone && (
          <div style={{ border: `1px solid ${COLORS.ink}22`, borderRadius: 12, padding: 18, background: "#fff" }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: COLORS.ink, marginBottom: 4 }}>تعيين باسورد جديد</div>
            <div style={{ fontSize: 12.5, color: COLORS.inkSoft, marginBottom: 12 }}>
              اختياري: عشان تدخل المرة الجاية برقم موبايلك والباسورد من غير كود.
            </div>
            {!newPasswordDone && (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={fieldLabelStyle}>الباسورد الجديد</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={`${MIN_PASSWORD_LENGTH} أحرف على الأقل`}
                    style={fieldInputStyle}
                  />
                </div>
                <div style={{ marginBottom: 8 }}>
                  <label style={fieldLabelStyle}>تأكيد الباسورد</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={newPasswordConfirm}
                    onChange={(e) => setNewPasswordConfirm(e.target.value)}
                    style={fieldInputStyle}
                  />
                </div>
                <button type="button" onClick={finishAfterNewPasswordBox} disabled={newPasswordSaving} style={smallLinkStyle}>
                  تخطي
                </button>
              </>
            )}
          </div>
        )}

        {phoneStep === "enter-code" && (
          <div>
            <label style={fieldLabelStyle}>الرقم اللي وصلك</label>
            <input
              type="text"
              inputMode="numeric"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="123456"
              style={fieldInputStyle}
            />
            <div style={{ fontSize: 12, color: COLORS.inkSoft, marginTop: -4, marginBottom: 6 }}>
              اتبعتلك رسالة فيها رقم على {phoneNumber} — اكتبه هنا
            </div>

            {/* الباسورد اتنقل هنا من شاشة الاسم/الرقم — الشاشة الأولى بقت حقلين بس (اسم ورقم)،
                أبسط لمستخدم أقل دراية بالتكنولوجيا. مش ظاهر في وضع استرجاع دخول قديم
                (login-fallback) لأن الباسورد وقتها جاي من فورم الإيميل اللي فتح الاسترجاع
                أصلًا (شوف handleVerifyCode/linkPasswordIfNeeded). */}
            {otpContext === "signup" && (
              <div style={{ marginTop: 10, marginBottom: 6 }}>
                <label style={fieldLabelStyle}>اختار باسورد</label>
                <input
                  type="password"
                  value={phonePassword}
                  onChange={(e) => setPhonePassword(e.target.value)}
                  placeholder="6 أحرف على الأقل"
                  style={fieldInputStyle}
                />
                <div style={{ fontSize: 11.5, color: COLORS.inkSoft, marginTop: -4 }}>
                  عشان تقدر تدخل المرة الجاية بالباسورد على طول من غير ما نبعتلك كود تاني
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={otpContext === "login-fallback" ? cancelLoginOtp : resetPhoneCodeStep}
              style={smallLinkStyle}
            >
              {otpContext === "login-fallback" ? "رجوع" : "تغيير الرقم"}
            </button>
          </div>
        )}

        {/* شاشة اختيار طريقة التسجيل — 3 زراير بنفس الوزن البصري (AuthOptionButton نفسها
            للتلاتة)، بتبان بس لو لسه مفيش طريقة مختارة ومفيش OTP جاري. */}
        {showingChooser && (
          <>
            {isWebView ? (
              // جوه WebView، الإيميل هو الخيار الطبيعي المتوقع (مش هيتأثر بمشاكل reCAPTCHA/
              // OAuth) فبيظهر لوحده كزرار رئيسي — التليفون وجوجل لسه موجودين (لو حد فاتح من
              // متصفح حقيقي بالغلط وعايز يستخدمهم فعلًا) لكن كلينكات نصية صغيرة تحته بدل
              // زراير كاملة، والتحذير بقى سطر واحد مصغّر بدل بانر بارز فوق كل حاجة.
              <>
                <AuthOptionButton onClick={openEmailAuth} icon="✉️" label="التسجيل بالإيميل" highlighted />
                <div style={{ textAlign: "center", fontSize: 12.5, color: COLORS.inkSoft }}>
                  أو جرب:{" "}
                  <button type="button" onClick={selectPhoneMethod} style={smallLinkStyle}>
                    التسجيل بالتليفون
                  </button>
                  {" · "}
                  <button type="button" onClick={handleGoogleSignIn} disabled={googleLoading} style={smallLinkStyle}>
                    المتابعة بجوجل
                  </button>
                </div>
                {webViewWarning}
              </>
            ) : (
              <>
                <AuthOptionButton onClick={handleGoogleSignIn} disabled={googleLoading} icon={<GoogleIcon />} label="المتابعة بجوجل" />
                <AuthOptionButton onClick={openEmailAuth} icon="✉️" label="التسجيل بالإيميل" />
                <AuthOptionButton onClick={selectPhoneMethod} icon="📱" label="التسجيل بالتليفون" />
              </>
            )}
          </>
        )}

        {/* حقول التسجيل بالتليفون — اسم ورقم بس (الباسورد بقى في شاشة الكود تحت، شوف
            phoneStep === "enter-code" فوق) عشان الشاشة الأولى تبقى أبسط ما يمكن. */}
        {selectedMethod === "phone" && phoneStep === "enter-phone" && (
          <>
            <button type="button" onClick={backToMethodChooser} style={smallLinkStyle}>
              → رجوع
            </button>
            <div>
              <label style={fieldLabelStyle}>الاسم بالكامل</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="اسمك الكامل"
                style={fieldInputStyle}
              />
            </div>
            <div>
              <label style={fieldLabelStyle}>رقم الموبايل</label>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="01012345678"
                style={fieldInputStyle}
              />
            </div>
          </>
        )}

        {/* قسم التسجيل/الدخول بالإيميل — نفس المحتوى اللي كان في بانل الإيميل بالظبط، بس
            دلوقتي جوه زرار "التسجيل بالإيميل" بدل ما يكون بديل تحت خط "أو". */}
        {selectedMethod === "email" && !newPasswordPhone && (
          <div style={{ border: `1px solid ${COLORS.ink}22`, borderRadius: 12, padding: 18, background: "#fff" }}>
            <button type="button" onClick={closeEmailAuth} style={{ ...smallLinkStyle, marginBottom: 10, display: "block" }}>
              → رجوع
            </button>
            <div style={{ marginBottom: 12 }}>
              <label style={fieldLabelStyle}>{loginMode ? "رقم الموبايل أو الإيميل" : "الإيميل"}</label>
              <input
                type={loginMode ? "text" : "email"}
                // الإيميل ورقم الموبايل اتجاههم ltr دايمًا — في حقل RTL الكيبورد/اللصق بيضيفوا حروف اتجاه مخفية.
                // الدخول (رقم أو إيميل) من غير inputMode عشان اللي بيكتب رقم ياخد الكيبورد العادي.
                dir="ltr"
                inputMode={loginMode ? undefined : "email"}
                autoComplete={loginMode ? "username" : "email"}
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={handleEmailFieldFocus}
                placeholder={loginMode ? "01012345678 أو example@email.com" : "example@email.com"}
                style={fieldInputStyle}
              />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={fieldLabelStyle}>الباسورد</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="6 أحرف على الأقل"
                style={fieldInputStyle}
              />
            </div>

            {/* استرجاع الباسورد بإيميل فعلي بس — مش متاح لمستخدم بيدخل برقم تليفون لأن
                الإيميل الداخلي اللي بنستخدمه وهمي، ومحدش يقدر يستلم إيميل عليه أصلًا. */}
            {(!loginMode || !normalizeEgyptianPhone(normalizeEmail(email))) && (
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <button type="button" onClick={handlePasswordReset} style={smallLinkStyle}>
                  نسيت الباسورد؟
                </button>
                {!loginMode && (
                  <button type="button" onClick={handleEmailLogin} disabled={emailSaving} style={smallLinkStyle}>
                    عندي حساب بالفعل — دخول
                  </button>
                )}
              </div>
            )}

            {showCodeLoginLink && (
              <div style={{ marginTop: 10 }}>
                <button type="button" onClick={handleOtpFallback} style={smallLinkStyle}>
                  نسيت الباسورد؟ سجّل دخول بالكود
                </button>
              </div>
            )}
          </div>
        )}

        {/* الخطأ + الزرار النهائي الأحمر — بيبانوا في أي حالة إلا شاشة الاختيار نفسها
            (finalCta() بترجع الليبل/الدالة الصح تلقائيًا حسب الحالة الحالية، من غير تغيير). */}
        {!showingChooser && (
          <>
            {/* صندوق بخلفية وحدود ملوّنة (نفس أسلوب صندوق "بيتم تسجيل الدخول..." فوق) بدل نص
                ملوّن عادي بس — أوضح بصريًا لمستخدم بيمسح الشاشة بسرعة، خصوصًا رسايل مهمة زي
                "اختار باسورد 6 أحرف على الأقل". errorColor ممكن يكون لون نجاح (COLORS.success،
                زي رسالة إعادة تعيين الباسورد) مش بس لون خطأ، فالخلفية بتتغيّر معاه. */}
            {error && (
              <div
                style={{
                  background: errorColor === COLORS.success ? "rgba(47,111,78,0.08)" : "rgba(176,58,20,0.08)",
                  border: `1px solid ${errorColor}33`,
                  borderRadius: 10,
                  padding: "10px 14px",
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: errorColor,
                  textAlign: "center",
                }}
              >
                {error}
                {compact && error === EMAIL_EXISTS_MESSAGE && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={switchToLogin}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        font: "inherit",
                        fontWeight: 800,
                        color: "inherit",
                        textDecoration: "underline",
                        cursor: "pointer",
                      }}
                    >
                      سجّل دخول
                    </button>
                  </>
                )}
                {/* في وضع الدخول (الدخول بالكود) المستخدم أصلًا في فورم الدخول، فمفيش داعي للزرار */}
                {error === PHONE_OTHER_METHOD_MESSAGE && !loginMode && (
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      onClick={switchToLogin}
                      style={{
                        background: "#fff",
                        border: `1px solid ${COLORS.stamp}`,
                        borderRadius: 8,
                        padding: "6px 14px",
                        font: "inherit",
                        fontSize: 13,
                        fontWeight: 800,
                        color: COLORS.stamp,
                        cursor: "pointer",
                      }}
                    >
                      تسجيل الدخول
                    </button>
                  </div>
                )}
                {error === loginHintFor && (
                  <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 600, color: COLORS.inkSoft }}>{PHONE_LOGIN_HINT}</div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={cta.onClick}
              disabled={cta.disabled}
              style={{
                width: "100%",
                padding: "14px",
                background: COLORS.stamp,
                color: "#fff",
                border: "none",
                borderRadius: 10,
                fontSize: 16,
                fontWeight: 800,
                cursor: cta.disabled ? "wait" : "pointer",
                opacity: cta.disabled ? 0.7 : 1,
                fontFamily: "inherit",
                marginTop: 6,
              }}
            >
              {cta.disabled ? "جاري التنفيذ..." : cta.label}
            </button>
          </>
        )}

        {/* سطر التبديل بين التسجيل والدخول في compact بس، أصغر من لينكات التليفون/جوجل (12 مقابل
            12.5). مخفي أثناء خطوة كود التحقق (OTP) عشان مانقطعش الخطوة دي. */}
        {compact && phoneStep !== "enter-code" && !newPasswordPhone && (
          <div style={{ textAlign: "center", fontSize: 12, color: COLORS.inkSoft }}>
            {loginMode && selectedMethod === "email" ? "مالكش حساب؟" : "عندك حساب؟"}{" "}
            <button
              type="button"
              onClick={loginMode && selectedMethod === "email" ? switchToSignup : switchToLogin}
              style={{ ...smallLinkStyle, fontSize: 12 }}
            >
              {loginMode && selectedMethod === "email" ? "سجّل حساب جديد" : "سجّل دخول"}
            </button>
          </div>
        )}

        {!compact && !loginMode && (
          <p style={{ color: COLORS.inkSoft, fontSize: 11.5, lineHeight: 1.8, margin: "10px 0 0", textAlign: "center" }}>
            ⚠️ لو سجّلت قبل كده بجوجل أو الإيميل، استخدم نفس الطريقة دي تاني بدل رقم التليفون —
            كل طريقة دخول بتعمل حساب منفصل.
          </p>
        )}
      </div>

      <div ref={recaptchaContainerRef} />
    </div>
  );
}

const fieldLabelStyle: React.CSSProperties = { display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600, color: COLORS.ink };
const fieldInputStyle: React.CSSProperties = { width: "100%", padding: 9, border: "1px solid #ccc", borderRadius: 6, fontSize: 14, fontFamily: "inherit" };
const smallLinkStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  fontSize: 12.5,
  textDecoration: "underline",
  color: COLORS.inkSoft,
  cursor: "pointer",
  fontFamily: "inherit",
  padding: 0,
};

function RoleToggleButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: string;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        padding: "16px 14px",
        borderRadius: 12,
        border: active ? "none" : `1.5px solid ${COLORS.ink}33`,
        background: active ? COLORS.ink : "#fff",
        color: active ? "#fff" : COLORS.ink,
        fontSize: 15,
        fontWeight: 800,
        cursor: "pointer",
        fontFamily: "inherit",
      }}
    >
      <span style={{ fontSize: 18 }}>{icon}</span>
      {label}
    </button>
  );
}

// الثلاثة خيارات (Google/إيميل) لازم يبقوا بنفس الوزن البصري — أبيض بحدود، مفيش خيار
// "أساسي" أكبر من التاني هنا، الزرار الأساسي الحقيقي هو الزرار الأحمر تحت.
function AuthOptionButton({
  onClick,
  disabled,
  icon,
  label,
  highlighted,
}: {
  onClick: () => void;
  disabled?: boolean;
  icon: React.ReactNode;
  label: string;
  // بيميّز الزرار بصريًا كخيار مُوصى بيه (زي الإيميل جوه WebView) بإطار وخلفية بنفس عائلة
  // ألوان تحذير الـWebView (عنبري/أصفر) بدل الإطار الرمادي العادي.
  highlighted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "14px 18px",
        background: highlighted ? "rgba(232,163,61,0.12)" : "#fff",
        border: highlighted ? "1.5px solid #E8A33D" : `1.5px solid ${COLORS.ink}33`,
        borderRadius: 10,
        fontSize: 15,
        fontWeight: 700,
        color: COLORS.ink,
        cursor: disabled ? "wait" : "pointer",
        fontFamily: "inherit",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, flexShrink: 0 }}>
        {icon}
      </span>
      {label}
    </button>
  );
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.6 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.5 16 18.9 13 24 13c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.5 26.7 36 24 36c-5.3 0-9.6-3.4-11.3-8.1l-6.5 5C9.6 39.6 16.3 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.2 5.6l6.2 5.2C39.9 36.6 44 30.9 44 24c0-1.3-.1-2.7-.4-3.5z" />
    </svg>
  );
}
