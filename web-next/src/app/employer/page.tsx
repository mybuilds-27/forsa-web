"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import EmployerOnboardingForm from "./EmployerOnboardingForm";
import CompanyTab from "./CompanyTab";
import PostJobTab from "./PostJobTab";
import UpgradeModal from "./UpgradeModal";
import TalentSearchTab from "./TalentSearchTab";
import EmailVerificationBanner from "@/components/EmailVerificationBanner";
import AccountTypeGate from "@/components/AccountTypeGate";
import { ADMIN_EMAILS, checkSetupAccess } from "@/lib/accountTypeGuard";
import { FREE_JOBS_NOM, PREMIUM_JOBS_NOM } from "@/lib/planLimits";

type Status = "loading" | "no-profile" | "has-profile" | "choose-type" | "wrong-type";
type EditingPost = { id: string; data: any } | null;
type Tab = "company" | "postjob" | "talent";

// نفس الرقم والنمط المستخدم في UpgradeModal.tsx
const WHATSAPP_NUMBER = "201012735333";

export default function EmployerPage() {
  return (
    <Suspense
      fallback={
        <div dir="rtl" style={{ textAlign: "center", padding: 60 }}>
          <p>جارٍ التحميل...</p>
        </div>
      }
    >
      <EmployerPageInner />
    </Suspense>
  );
}

function EmployerPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: Tab = tabParam === "postjob" || tabParam === "talent" ? tabParam : "company";

  const [status, setStatus] = useState<Status>("loading");
  const [companyData, setCompanyData] = useState<any>(null);
  const [editingPost, setEditingPost] = useState<EditingPost>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  // خروج من AccountTypeGate: التوجيه لصفحة التسجيل من هناك، مش للرئيسية
  const leavingRef = useRef(false);

  async function loadCompany() {
    const user = auth.currentUser;
    if (!user) return;

    try {
      const ref = doc(db, "employers", user.uid);
      const snap = await getDoc(ref);

      if (!snap.exists()) {
        const access = await checkSetupAccess("employer");
        setStatus(access === "allowed" ? "no-profile" : access);
        return;
      }

      let contactData = {};
      try {
        const contactSnap = await getDoc(doc(db, "employers", user.uid, "private", "contact"));
        contactData = contactSnap.exists() ? contactSnap.data() : {};
      } catch (err) {
        console.error("[loadCompany] فشل قراءة employers/{uid}/private/contact", err);
      }

      setCompanyData({ ...snap.data(), ...contactData });
      setStatus("has-profile");
    } catch (err) {
      console.error("[loadCompany] فشل قراءة employers/{uid}", err);
    }
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (leavingRef.current) return;
        router.push("/");
        return;
      }
      await loadCompany();
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  function handleEditRequest(id: string, data: any) {
    setEditingPost({ id, data });
    router.push("/employer?tab=postjob");
  }

  if (status === "loading") {
    return (
      <div dir="rtl" style={{ textAlign: "center", padding: 60 }}>
        <p>جارٍ التحميل...</p>
      </div>
    );
  }

  if (status === "choose-type" || status === "wrong-type") {
    return (
      <AccountTypeGate
        side="employer"
        access={status}
        onResolved={loadCompany}
        onLeaving={() => {
          leavingRef.current = true;
        }}
      />
    );
  }

  if (status === "no-profile") {
    return (
      <>
        <div dir="rtl" style={{ padding: "16px 20px 0" }}>
          <EmailVerificationBanner audience="employer" />
        </div>
        <EmployerOnboardingForm onSaved={loadCompany} />
      </>
    );
  }

  const isPremium = companyData?.plan === "premium";
  const isAdmin = ADMIN_EMAILS.includes(auth.currentUser?.email || "");

  return (
    <div dir="rtl">
      <div style={{ padding: "24px 20px 60px" }}>
        <EmailVerificationBanner audience="employer" />
        {!isPremium && !isAdmin && <FreePlanBanner onUpgrade={() => setUpgradeModalOpen(true)} />}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("مرحبًا، أحتاج مساعدة في حساب الشركة على موقع الشغل.")}`}
            target="_blank"
            rel="noopener noreferrer"
            style={whatsappBtnStyle}
          >
            تواصل مع الدعم عبر واتساب
          </a>
        </div>

        {activeTab === "company" && (
          <CompanyTab
            companyData={companyData}
            onCompanyUpdated={loadCompany}
            onEditPost={handleEditRequest}
          />
        )}
        {activeTab === "postjob" && (
          <PostJobTab
            employerPlan={companyData?.plan || "free"}
            companyName={companyData?.companyName || ""}
            editingPost={editingPost}
            showCompanyNameDefault={companyData?.showCompanyNameDefault}
            onPosted={(jobId) => {
              loadCompany();
              setEditingPost(null);
              // jobId موجود بس لنشر جديد (مش تعديل) — نوجّه المستخدم لتبويب البحث عن كوادر
              // مباشرة بدل ما يستنى المتقدمين يجوله لوحدهم؛ التعديل يرجع لتبويب الشركة زي ما كان.
              router.push(jobId ? `/employer?tab=talent&justPosted=${jobId}` : "/employer?tab=company");
            }}
          />
        )}
        {activeTab === "talent" && (
          <TalentSearchTab
            employerPlan={companyData?.plan || "free"}
            // الشركة مختارة إخفاء اسمها افتراضيًا (showCompanyNameDefault): رسالة واتساب بتقول "صاحب عمل" بدل الاسم
            companyName={companyData?.showCompanyNameDefault === false ? "" : companyData?.companyName || ""}
          />
        )}
      </div>

      {upgradeModalOpen && <UpgradeModal onClose={() => setUpgradeModalOpen(false)} />}
    </div>
  );
}

// بانر الباقة المجانية أعلى الصفحة. الزرار على شمال النص، وبينزل تحته لوحده على الشاشات الضيقة (flex-wrap).
function FreePlanBanner({ onUpgrade }: { onUpgrade: () => void }) {
  return (
    <div style={freePlanBannerStyle}>
      <div style={{ flex: "1 1 260px", minWidth: 0, color: "#14213D", lineHeight: 1.8 }}>
        <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>أنت الآن على الباقة المجانية: {FREE_JOBS_NOM} شهريًا.</p>
        <p style={{ margin: "4px 0 0", fontSize: 14 }}>
          مع الباقة المدفوعة: {PREMIUM_JOBS_NOM} شهريًا، وشارة «مميزة»، والتواصل المباشر مع المرشحين.
        </p>
      </div>
      <button onClick={onUpgrade} style={upgradeBtnStyle}>
        اطلب الترقية الآن
      </button>
    </div>
  );
}

const freePlanBannerStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "12px 20px",
  background: "#FDF3E1",
  border: "1px solid #E8A33D",
  borderRadius: 12,
  padding: "16px 20px",
  marginBottom: 16,
};
const upgradeBtnStyle: React.CSSProperties = { padding: "10px 20px", background: "#E8A33D", color: "#14213D", border: "none", borderRadius: 8, fontWeight: 700, cursor: "pointer", fontSize: 14.5 };
const whatsappBtnStyle: React.CSSProperties = {
  padding: "8px 16px",
  background: "rgba(47,111,78,0.12)",
  color: "#2F6F4E",
  border: "none",
  borderRadius: 8,
  fontWeight: 700,
  cursor: "pointer",
  fontSize: 13.5,
  textDecoration: "none",
  display: "inline-flex",
  alignItems: "center",
};
