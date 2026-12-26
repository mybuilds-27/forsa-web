"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  UPGRADE_CONTACT_EMAIL,
  UPGRADE_WHATSAPP_DISPLAY,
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

// زرارين طلب الترقية (واتساب وإيميل) برسالة فيها بيانات الشركة.
// الـhref متعمد يفضل بالرسالة العامة: Google Analytics وMeta Pixel ممكن يسجّلوا رابط أي لينك بيتداس عليه، فالرسالة اللي فيها
// الإيميل والتليفون بتتبني وقت الضغطة بس ومبتتكتبش في الصفحة.
export default function UpgradeContactLinks({ linkStyle }: { linkStyle: React.CSSProperties }) {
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
    <>
      <a href={upgradeWhatsAppHref(generic)} onClick={openWhatsApp} target="_blank" rel="noopener noreferrer" style={linkStyle}>
        واتساب: {UPGRADE_WHATSAPP_DISPLAY}
      </a>
      <a href={upgradeEmailHref(generic)} onClick={openEmail} style={linkStyle}>
        البريد الإلكتروني: {UPGRADE_CONTACT_EMAIL}
      </a>
    </>
  );
}
