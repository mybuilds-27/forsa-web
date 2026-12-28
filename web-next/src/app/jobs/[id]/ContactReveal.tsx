"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { toWhatsAppNumber } from "@/lib/phoneAuth";
import RegisterModal from "@/components/RegisterModal";
import { logContactReveal } from "@/lib/contactReveal";
import { readPrivateJobContact } from "@/lib/jobContact";
import JobCtaSlot, { EmployerBlockedNotice, JobCtaContext } from "./JobCtaSlot";
import { readStoredAccountType } from "@/lib/accountType";
import { ADMIN_EMAILS } from "@/lib/accountTypeGuard";
import { trackJobApply } from "@/lib/analyticsEvents";

const CONTACT_METHOD_LABELS: Record<string, string> = { email: "إيميل", whatsapp: "واتساب", phone: "تليفون" };

type Props = {
  jobId: string;
  contactMethod: string;
};

type Contact = { value: string; whatsappNumber: string | null; jobTitle: string };

// بوابة واجهة (زي ApplyButton.tsx) — الزائر مش المسجل دخول بيشوف زرار تسجيل بدل وسيلة التواصل،
// وبعد النجاح بيتفعل العرض الحقيقي فورًا من غير إعادة تحميل. contactValue مبقاش بيتبعت من page.tsx
// (كان بيتكتب في HTML الصفحة لأي زائر)؛ بيتقري هنا بعد تسجيل الدخول بس: من job_posts/{jobId}/private/contact
// الأول (lib/jobContact.ts)، ولو مش موجود أو فاضي أو اترفض، من contactValue على المستند العام زي الأول.
// الاستخدام العادي برا صفحة الوظيفة (seeker/JobsTab.tsx): نفس السلوك القديم بالظبط، ومفيش حاجة بتظهر لحد ما
// التحقق من تسجيل الدخول يخلص (showWhileLoading مش متبعت).
export default function ContactReveal({ jobId, contactMethod }: Props) {
  return (
    <ContactRevealProvider jobId={jobId} contactMethod={contactMethod} blockEmployers={false}>
      <JobCtaSlot position="inline" />
    </ContactRevealProvider>
  );
}

// صفحة الوظيفة: الحالة (تسجيل الدخول، وسيلة التواصل، مودال التسجيل) هنا مرة واحدة بس، وشكل الزرار في
// JobCtaContext، فالنسختين (فوق الوصف وبعد الشروط) بيعرضوا نفس الحالة، وقراءة وسيلة التواصل وتسجيل
// logContactReveal بيحصلوا مرة واحدة. showWhileLoading: الزرار بيظهر من أول رسم بدل مساحة فاضية، ولو اتداس
// عليه قبل ما التحقق يخلص بنفتكر الضغطة: الزائر بيتفتحله مودال التسجيل، والمسجّل بتظهرله وسيلة التواصل لوحدها.
export function ContactRevealProvider({
  jobId,
  contactMethod,
  showWhileLoading = false,
  blockEmployers = true,
  children,
}: Props & { showWhileLoading?: boolean; blockEmployers?: boolean; children: ReactNode }) {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  // undefined = لسه بيتحمّل، null = القراءة فشلت أو مفيش قيمة
  const [contact, setContact] = useState<Contact | null | undefined>(undefined);
  const pendingClickRef = useRef(false);
  // blockEmployers: حساب صاحب عمل (users/{uid}.userType == "employer"، أو دور المودال) بيشوف رسالة بدل وسيلة
  // التواصل، ومفيش قراءة لوسيلة التواصل ولا logContactReveal. loggedIn بيتحط بس بعد ما النوع يتعرف، فالـeffects
  // تحت بتشوف الاتنين مع بعض. وطول ما مودال التسجيل مفتوح، onSuccess (بالنوع الفعلي) هو اللي بيحدد الحالة.
  const [blockedAsEmployer, setBlockedAsEmployer] = useState(false);
  const modalOpenRef = useRef(false);
  // الأدمن: الزرار الكبير اللي تحت العنوان مبيظهرلوش، واللي تحت زي ما هو.
  const [isAdmin, setIsAdmin] = useState(false);

  function openRegisterModal() {
    modalOpenRef.current = true;
    setShowRegisterModal(true);
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsAdmin(ADMIN_EMAILS.includes(user?.email || ""));
      if (!blockEmployers) {
        setLoggedIn(!!user);
        if (pendingClickRef.current) {
          pendingClickRef.current = false;
          if (!user) openRegisterModal();
        }
        return;
      }
      if (!user) {
        setBlockedAsEmployer(false);
        setLoggedIn(false);
        if (pendingClickRef.current) {
          pendingClickRef.current = false;
          openRegisterModal();
        }
        return;
      }
      pendingClickRef.current = false;
      if (modalOpenRef.current) return;
      const storedType = await readStoredAccountType(user.uid);
      if (storedType === "employer") setBlockedAsEmployer(true);
      setLoggedIn(true);
    });
    return () => unsubscribe();
  }, [blockEmployers]);

  useEffect(() => {
    if (!loggedIn || blockedAsEmployer) return;
    let cancelled = false;
    Promise.all([readPrivateJobContact(jobId), getDoc(doc(db, "job_posts", jobId))])
      .then(([privateContact, snap]) => {
        const data = snap.exists() ? snap.data() : null;
        const value = privateContact?.contactValue || (typeof data?.contactValue === "string" ? data.contactValue : "");
        if (!value) throw new Error("no contactValue");
        // لينك واتساب محتاج الرقم بصيغة دولية (20xxxxxxxxxx) — contactValue في Firestore زي ما هو
        // (ممكن يكون محلي 01xxxxxxxxx). fallback للسلوك القديم (تنضيف الرموز بس) لو الرقم مش بصيغة مصرية معروفة.
        const whatsappNumber = contactMethod === "whatsapp" ? toWhatsAppNumber(value) || value.replace(/\D/g, "") : null;
        if (!cancelled) setContact({ value, whatsappNumber, jobTitle: typeof data?.title === "string" ? data.title : "" });
      })
      .catch((err) => {
        console.error("[ContactReveal] فشل تحميل وسيلة التواصل", err);
        if (!cancelled) setContact(null);
      });
    return () => {
      cancelled = true;
    };
  }, [loggedIn, blockedAsEmployer, jobId, contactMethod]);

  // بيتسجّل لحظة ما العرض الحقيقي يظهر لمستخدم مسجّل دخول — أي وسيلة تواصل (واتساب/إيميل/
  // تليفون)، مش بس ضغطة فعلية على زرار (بعض الطرق زي الإيميل/التليفون أصلًا مالهاش زرار
  // يتضغط، النص بيظهر مباشرة). شوف lib/contactReveal.ts لتفاصيل شكل التخزين.
  useEffect(() => {
    if (loggedIn && !blockedAsEmployer) logContactReveal(jobId);
  }, [loggedIn, blockedAsEmployer, jobId]);

  // blockEmployers بيتبعت false بس من برا صفحة الوظيفة (seeker/JobsTab.tsx)، فمفيش placement هناك
  const lowerPlacement = blockEmployers ? "lower" : undefined;
  const whatsappHref = contact?.whatsappNumber
    ? `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(
        `مرحبًا، شفت إعلان وظيفة ${contact.jobTitle} على موقع الشغل وحابب أتقدملها`
      )}`
    : "";

  let button: ReactNode;
  // نفس الحالة بشكل الزرار الكبير اللي تحت العنوان (JobCtaSlot position="hero")
  let heroButton: ReactNode;
  if (loggedIn && blockedAsEmployer) {
    button = <EmployerBlockedNotice />;
    heroButton = null;
  } else if (loggedIn === null) {
    button = showWhileLoading ? (
      <button
        onClick={() => {
          pendingClickRef.current = true;
        }}
        style={revealButtonStyle}
      >
        📩 قدّم على الوظيفة
      </button>
    ) : null;
    heroButton = (
      <button
        className="job-hero-cta-button"
        onClick={() => {
          pendingClickRef.current = true;
        }}
      >
        قدّم على الوظيفة
      </button>
    );
  } else if (!loggedIn) {
    button = (
      <button onClick={openRegisterModal} style={revealButtonStyle}>
        📩 قدّم على الوظيفة
      </button>
    );
    heroButton = (
      <button className="job-hero-cta-button" onClick={openRegisterModal}>
        قدّم على الوظيفة
      </button>
    );
  } else if (contact === undefined) {
    button = <p style={{ color: "#4A5568", margin: 0 }}>جاري التحميل...</p>;
    heroButton = (
      <button className="job-hero-cta-button" disabled>
        جاري التحميل...
      </button>
    );
  } else if (contact === null) {
    button = <p style={{ color: "#B42318", margin: 0 }}>تعذّر تحميل وسيلة التواصل. أعد تحميل الصفحة وحاول مرة أخرى.</p>;
    heroButton = button;
  } else if (contactMethod === "whatsapp" && whatsappHref) {
    button = (
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackJobApply(jobId, "whatsapp", lowerPlacement)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: "#25D366",
          color: "#fff",
          fontWeight: 700,
          fontSize: 14.5,
          padding: "10px 18px",
          borderRadius: 8,
          textDecoration: "none",
        }}
      >
        <WhatsAppIcon size={18} /> تواصل عبر واتساب
      </a>
    );
    heroButton = (
      <a
        className="job-hero-cta-button"
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackJobApply(jobId, "whatsapp", "top")}
      >
        <WhatsAppIcon size={20} /> تواصل عبر واتساب
      </a>
    );
  } else {
    // الإيميل والتليفون نص من غير لينك، فأقرب فعل حقيقي هو نسخ وسيلة التواصل — مجرد ظهورها مبيتحسبش تقديم
    const contactText = (
      <>
        <strong>التواصل ({CONTACT_METHOD_LABELS[contactMethod] || contactMethod}):</strong> {contact.value}
      </>
    );
    button = (
      <p style={{ color: "#4A5568", margin: 0 }} onCopy={() => trackJobApply(jobId, contactMethod, lowerPlacement)}>
        {contactText}
      </p>
    );
    // نص مش زرار، فشكله صندوق بإطار مش زرار كحلي (عشان محدش يدوس عليه ومايحصلش حاجة)
    heroButton = (
      <p className="job-hero-cta-contact" onCopy={() => trackJobApply(jobId, contactMethod, "top")}>
        {contactText}
      </p>
    );
  }
  if (loggedIn && isAdmin) heroButton = null;

  return (
    <JobCtaContext.Provider value={{ button, heroButton, showSignupHint: loggedIn === false }}>
      {children}
      {showRegisterModal && (
        <RegisterModal
          onClose={() => {
            modalOpenRef.current = false;
            setShowRegisterModal(false);
            // لو الدخول نجح في Firebase بس المودال اتقفل من غير onSuccess (خطأ بعد الدخول)، الـlistener كان
            // متجاهله طول ما المودال مفتوح، فبنحدد الحالة هنا بنفس الطريقة.
            const user = auth.currentUser;
            if (blockEmployers && user) {
              readStoredAccountType(user.uid).then((storedType) => {
                if (storedType === "employer") setBlockedAsEmployer(true);
                setLoggedIn(true);
              });
            }
          }}
          onSuccess={(role) => {
            modalOpenRef.current = false;
            setShowRegisterModal(false);
            if (blockEmployers && role === "employer") setBlockedAsEmployer(true);
            setLoggedIn(true);
          }}
        />
      )}
    </JobCtaContext.Provider>
  );
}

const revealButtonStyle: React.CSSProperties = {
  padding: "14px 30px",
  fontSize: 15.5,
  fontWeight: 700,
  background: "#14213D",
  color: "#fff",
  border: "none",
  borderRadius: 8,
  cursor: "pointer",
};

// نفس أيقونة WhatsAppFloatingButton.tsx بالظبط، بس بحجم قابل للتحكم عشان تتحط جوه زرار
// التواصل هنا (مش عائمة).
function WhatsAppIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="#fff" aria-hidden="true">
      <path d="M16.004 3C9.377 3 4 8.373 4 15c0 2.36.687 4.56 1.872 6.41L4 29l7.77-1.836A11.94 11.94 0 0 0 16.004 27C22.63 27 28 21.627 28 15S22.63 3 16.004 3Zm0 21.818a9.77 9.77 0 0 1-4.98-1.362l-.357-.212-4.612 1.09 1.104-4.49-.233-.368A9.77 9.77 0 0 1 5.182 15c0-5.972 4.85-10.818 10.822-10.818S26.818 9.028 26.818 15 21.976 24.818 16.004 24.818Zm5.98-8.14c-.328-.164-1.94-.957-2.24-1.066-.3-.11-.518-.164-.737.164-.219.328-.846 1.066-1.037 1.285-.19.219-.382.246-.71.082-.328-.164-1.384-.51-2.636-1.626-.975-.87-1.633-1.943-1.824-2.271-.19-.328-.02-.505.144-.669.148-.147.328-.383.492-.574.164-.192.219-.328.328-.547.11-.219.055-.41-.027-.574-.082-.164-.737-1.776-1.01-2.434-.266-.64-.537-.554-.737-.564l-.628-.01c-.219 0-.574.082-.874.41-.3.328-1.147 1.12-1.147 2.732s1.174 3.17 1.338 3.389c.164.219 2.31 3.526 5.596 4.945.782.338 1.393.54 1.869.69.785.25 1.499.214 2.064.13.63-.094 1.94-.793 2.213-1.559.273-.766.273-1.422.191-1.559-.082-.137-.301-.219-.629-.383Z" />
    </svg>
  );
}
