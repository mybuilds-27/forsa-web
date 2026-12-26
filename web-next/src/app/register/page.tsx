"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import RegisterForm, { Role } from "@/components/RegisterForm";
import RoleMismatchNotice from "@/components/RoleMismatchNotice";
import { isAccountType } from "@/lib/accountType";
import { logFunnelEvent } from "@/lib/registrationFunnel";
import { saveReferralFromUrl } from "@/lib/employerReferral";

// نفس المفتاح المستخدم جوه RegisterForm.tsx وقت signInWithRedirect — لو موجود، معناه
// المستخدم راجع لتوّه من ريدايركت جوجل، فـRegisterForm هو المسؤول عن استكمال التسجيل
// والتوجيه بنفسه (getRedirectResult effect بتاعته)، مش الفحص هنا.
const PENDING_ROLE_STORAGE_KEY = "elshoghl_pending_auth_role";

// نفس القايمة المستخدمة في Navbar.tsx وRegisterForm.tsx وadmin/page.tsx لتحديد حساب الأدمن
const ADMIN_EMAILS = ["elshoghl27@gmail.com", "mohamedzakaria2727@gmail.com"];

// نفس رقم WHATSAPP_NUMBER المستخدم في UpgradeModal.tsx وemployer/page.tsx (كان WhatsAppFloatingButton.tsx
// هو نفس الرقم برضو قبل ما يتشال من الصفحة الرئيسية)
const WHATSAPP_NUMBER = "201012735333";

const COLORS = { ink: "#14213D", inkSoft: "#4A5568" };

// المستخدم اختار نوع صريح غير نوع الحساب المحفوظ. حسابات قديمة عندها البروفايلين مع بعض، و/employer و/seeker بيفتحوا لأي
// حساب عنده بروفايل الصفحة مهما كان userType، فبتروح للجهة اللي اختارها. من غير بروفايل (أو القراءة فشلت): RoleMismatchNotice.
async function hasProfile(uid: string, role: Role): Promise<boolean> {
  try {
    return (await getDoc(doc(db, role === "employer" ? "employers" : "job_seekers", uid))).exists();
  } catch {
    return false;
  }
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div dir="rtl" style={{ textAlign: "center", padding: 60 }}>
          <p>جاري التحميل...</p>
        </div>
      }
    >
      <RegisterPageInner />
    </Suspense>
  );
}

function RegisterPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // ?role=employer بيخلي التوجل مظبوط على "صاحب عمل" من البداية (مفيد لو جاي من زرار
  // "سجل كصاحب عمل")، وأي حاجة تانية (أو من غيره خالص) بترجع لـ"باحث عن شغل" كافتراضي.
  const [role, setRole] = useState<Role>(() =>
    searchParams.get("role") === "employer" ? "employer" : "job_seeker"
  );
  const [checkingSession, setCheckingSession] = useState(true);
  // نوع الحساب المحفوظ لما يطلع غير اللي المستخدم اختاره: بنعرض RoleMismatchNotice بدل التوجيه
  const [mismatch, setMismatch] = useState<Role | null>(null);
  const toggledRef = useRef(false);

  // رابط إحالة صاحب عمل (?ref=<uid>) — بيتحفظ بس هنا، والتسجيل الفعلي بعد إنشاء الشركة (EmployerOnboardingForm)
  useEffect(() => {
    saveReferralFromUrl(searchParams.get("ref"));
  }, [searchParams]);

  // بيحدّث الـURL (من غير navigation كاملة) كل ما المستخدم يدوس على التوجل، عشان اللينك
  // فوق يفضل عاكس الاختيار الفعلي دايمًا — التسجيل نفسه بيعتمد على state role مش على
  // اللينك، بس سيبه قديم كان مربك بصريًا (?role=employer فاضل مكتوب رغم اختيار باحث شغل).
  function selectRole(newRole: Role) {
    setRole(newRole);
    toggledRef.current = true;
    (window as any).fbq?.("trackCustom", "SelectAccountType", { type: newRole });
    logFunnelEvent("role_selected", newRole);
    const params = new URLSearchParams(searchParams.toString());
    if (newRole === "employer") params.set("role", "employer");
    else params.delete("role");
    const qs = params.toString();
    router.replace(qs ? `/register?${qs}` : "/register", { scroll: false });
  }

  // لو المستخدم مسجل دخول بالفعل وفتح /register، ميشوفش شاشة التسجيل تاني — نوجّهه لمكانه
  // المناسب. الفحص ده بيتعمل مرة واحدة بس عند تحميل الصفحة (unsubscribe فورًا بعد أول
  // استدعاء) عشان منسابقش RegisterForm في توجيهه هو بعد تسجيل دخول جديد فعلي من نفس الصفحة.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();
      if (!user || localStorage.getItem(PENDING_ROLE_STORAGE_KEY)) {
        setCheckingSession(false);
        return;
      }
      if (ADMIN_EMAILS.includes(user.email || "")) {
        router.replace("/admin");
        return;
      }
      try {
        const userDoc = await getDoc(doc(db, "users", user.uid));
        const type = userDoc.exists() ? userDoc.data().userType : null;
        const chosen = new URLSearchParams(window.location.search).get("role");
        if (isAccountType(type) && isAccountType(chosen) && chosen !== type) {
          if (await hasProfile(user.uid, chosen)) {
            router.replace(chosen === "employer" ? "/employer" : "/seeker");
            return;
          }
          setMismatch(type);
          setCheckingSession(false);
          return;
        }
        router.replace(type === "employer" ? "/employer" : "/seeker");
      } catch (err) {
        console.error("[RegisterPage] فشل التحقق من جلسة المستخدم الحالية", err);
        setCheckingSession(false);
      }
    });
    return () => unsubscribe();
  }, [router]);

  function goToAccount(accountRole: Role) {
    router.push(accountRole === "job_seeker" ? "/seeker" : "/employer");
  }

  // accountRole = النوع المحفوظ فعلًا، وselectedRole = اللي الفورم دخل بيه (بعد رجوع جوجل بيبقى المحفوظ قبل الـredirect).
  // الرسالة للاختيار الصريح بس: /register من غير role ممكن يكون صاحب عمل داخل على حسابه والتوجل على الافتراضي (باحث).
  async function handleSuccess(accountRole: Role, selectedRole: Role) {
    const uid = auth.currentUser?.uid;
    const chosen = selectedRole === "employer" || toggledRef.current || isAccountType(searchParams.get("role"));
    if (!uid || !chosen || selectedRole === accountRole) {
      goToAccount(accountRole);
      return;
    }
    // "جاري التحميل" بدل ما الفورم يرجع تفاعلي لحظة القراءة
    setCheckingSession(true);
    if (await hasProfile(uid, selectedRole)) {
      goToAccount(selectedRole);
    } else {
      setMismatch(accountRole);
      setCheckingSession(false);
    }
  }

  if (checkingSession) {
    return (
      <div dir="rtl" style={{ textAlign: "center", padding: 60 }}>
        <p>جاري التحميل...</p>
      </div>
    );
  }

  if (mismatch) {
    return (
      <RoleMismatchNotice
        accountType={mismatch}
        onContinue={() => goToAccount(mismatch)}
        onSignedOut={() => setMismatch(null)}
      />
    );
  }

  return (
    <div dir="rtl" style={{ maxWidth: 440, margin: "0 auto", padding: "40px 20px" }}>
      <div style={{ textAlign: "center", marginBottom: 14 }}>
        <h1 style={{ fontSize: 18, color: COLORS.ink, margin: 0, fontFamily: "var(--font-cairo)" }}>
          سجّل حسابك في أقل من دقيقة
        </h1>
      </div>

      {/* compact عشان الصفحة دي بتتفتح كصفحة هبوط من إعلانات فيسبوك غالبًا — شوف RegisterForm.tsx
          للتفاصيل (فقرة مزايا مختصرة سطر واحد، من غير تحذير "لو سجّلت قبل كده بجوجل أو
          الإيميل"). مفيش تأثير على المودالات التلاتة اللي بتستخدم نفس الفورم دي. */}
      <RegisterForm role={role} onRoleChange={selectRole} onSuccess={handleSuccess} compact />

      <div style={{ textAlign: "center", marginTop: 20 }}>
        <a
          href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("عندي مشكلة في التسجيل على موقع الشغل")}`}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            background: "none",
            border: "none",
            padding: 4,
            fontSize: 13,
            fontWeight: 600,
            color: COLORS.inkSoft,
            textDecoration: "underline",
            cursor: "pointer",
            fontFamily: "inherit",
          }}
        >
          عندك مشكلة في التسجيل؟ تواصل معنا
        </a>
      </div>
    </div>
  );
}
