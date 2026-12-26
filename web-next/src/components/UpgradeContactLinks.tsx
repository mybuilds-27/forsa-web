"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  UPGRADE_CONTACT_EMAIL,
  upgradeEmailHref,
  upgradeMessage,
  upgradeWhatsAppHref,
  type UpgradeDetails,
} from "@/lib/upgradeContact";

// بيانات صاحب العمل المسجّل دخوله من مستنداته هو بس (القواعد الحالية بتسمحله بقرايتها)، أو null لو الحساب مش صاحب عمل
async function loadDetails(uid: string, email: string | null): Promise<UpgradeDetails | null> {
  const [company, contact] = await Promise.allSettled([
    getDoc(doc(db, "employers", uid)),
    getDoc(doc(db, "employers", uid, "private", "contact")),
  ]);
  if (company.status === "fulfilled" && !company.value.exists()) return null;
  const phone = contact.status === "fulfilled" ? contact.value.data()?.phone : undefined;
  // فشل قراءة الشركة: اللي معروف بيتبعت برضه، والمعرّف كفاية للأدمن
  if (company.status === "rejected") return { uid, email, phone };
  const data = company.value.data();
  return {
    uid,
    email,
    phone,
    companyName: data?.companyName,
    governorate: data?.governorate,
    plan: data?.plan === "premium" ? "premium" : "free",
    planExpiresAtMillis: data?.planExpiresAt?.toMillis?.() ?? null,
  };
}

// طلب الترقية برسالة فيها بيانات الشركة: زرار واتساب أساسي بعرض الحاوية، وتحته سطر البريد الإلكتروني.
// الـhref متعمد يفضل بالرسالة العامة: Google Analytics وMeta Pixel ممكن يسجّلوا رابط أي لينك بيتداس عليه، فالرسالة اللي فيها
// الإيميل والتليفون بتتبني وقت الضغطة بس ومبتتكتبش في الصفحة.
export default function UpgradeContactLinks() {
  const [details, setDetails] = useState<UpgradeDetails | null>(null);

  useEffect(() => {
    let current = 0;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const run = ++current;
      const loaded = user ? await loadDetails(user.uid, user.email) : null;
      if (run === current) setDetails(loaded);
    });
    return () => {
      current = -1;
      unsubscribe();
    };
  }, []);

  function openWhatsApp(e: React.MouseEvent) {
    if (!details) return;
    e.preventDefault();
    window.open(upgradeWhatsAppHref(upgradeMessage(details)), "_blank", "noopener,noreferrer");
  }

  function openEmail(e: React.MouseEvent) {
    if (!details) return;
    e.preventDefault();
    window.location.href = upgradeEmailHref(upgradeMessage(details));
  }

  const generic = upgradeMessage(null);
  return (
    <div style={{ width: "100%" }}>
      <a href={upgradeWhatsAppHref(generic)} onClick={openWhatsApp} target="_blank" rel="noopener noreferrer" style={whatsAppButtonStyle}>
        تواصل معنا عبر واتساب
      </a>
      <p style={{ margin: "10px 0 0", fontSize: 13, color: "#4A5568", lineHeight: 1.8, textAlign: "center" }}>
        أو راسلنا عبر البريد الإلكتروني:{" "}
        <a href={upgradeEmailHref(generic)} onClick={openEmail} dir="ltr" style={{ color: "#14213D", overflowWrap: "anywhere" }}>
          {UPGRADE_CONTACT_EMAIL}
        </a>
      </p>
    </div>
  );
}

// لون واتساب، وباقي المقاسات زي الأزرار الأساسية (PostJobCta.tsx)
const whatsAppButtonStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  padding: "12px 24px",
  background: "#128C7E",
  color: "#fff",
  borderRadius: 8,
  textDecoration: "none",
  textAlign: "center",
  fontWeight: 700,
  fontSize: 16,
};
