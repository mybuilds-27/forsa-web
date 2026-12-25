"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { normalizeEntries } from "@/lib/profileFields";
import { buildEnglishCv } from "@/lib/englishCv";
import CVPreview from "@/components/CVPreview";
import CVPreviewEnglish from "@/components/CVPreviewEnglish";

const CV_LANGUAGES = [
  { value: "ar", label: "العربية" },
  { value: "en", label: "English" },
] as const;

// بطاقة "اطبع سيرتك الذاتية" + الطباعة نفسها — مشتركة بين تاب "حسابي" (ProfileTab) وتاب
// "السيرة الذاتية" (?tab=cv في seeker/page.tsx). بتترسم بس لما الباحث عنده بروفايل.
export default function CvPrintCard({ data }: { data: Record<string, unknown> }) {
  const router = useRouter();
  const [printing, setPrinting] = useState(false);
  // لغة السيرة الذاتية — في الـstate بس، مش محفوظة في البروفايل
  const [language, setLanguage] = useState<"ar" | "en">("ar");
  const englishCv = language === "en" ? buildEnglishCv(data) : null;
  const photoURL = typeof data.photoURL === "string" ? data.photoURL : undefined;

  useEffect(() => {
    if (!printing) return;
    let cancelled = false;
    const handleAfterPrint = () => setPrinting(false);
    window.addEventListener("afterprint", handleAfterPrint);

    // بنستنى صور الـCV (الصورة الشخصية) تخلص تحميل قبل الطباعة، عشان أول مرة من غير كاش
    // متطلعش دايرة فاضية — بحد أقصى ثانيتين، والطباعة بتبدأ دايمًا حتى لو الصورة فشلت أو اتأخرت.
    const images = Array.from(document.querySelectorAll<HTMLImageElement>(".cv-print-view img"));
    const imagesSettled = Promise.all(
      images.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener("load", () => resolve(), { once: true });
              img.addEventListener("error", () => resolve(), { once: true });
            })
      )
    );
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<void>((resolve) => {
      timeoutId = setTimeout(resolve, 2000);
    });
    Promise.race([imagesSettled, timedOut]).then(() => {
      clearTimeout(timeoutId);
      if (!cancelled) window.print();
    });

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [printing]);

  return (
    <>
      <div
        style={{
          background: "#F8F6F0",
          border: "1px solid #14213D33",
          borderRadius: 10,
          padding: 20,
          marginBottom: 20,
        }}
      >
        <h3 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 800, color: "#14213D" }}>اطبع سيرتك الذاتية</h3>
        <p style={{ margin: "0 0 14px", fontSize: 14.5, color: "#4A5568", lineHeight: 1.8 }}>
          سيرة ذاتية {englishCv ? "إنجليزي" : "عربي"} مرتبة من بيانات بروفايلك، تحفظها PDF وتبعتها لأي شركة.
        </p>
        <div role="group" aria-label="لغة السيرة الذاتية" style={{ display: "flex", width: "fit-content", border: "1px solid #14213D", borderRadius: 8, overflow: "hidden", marginBottom: 14 }}>
          {CV_LANGUAGES.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={language === l.value}
              onClick={() => setLanguage(l.value)}
              style={{
                padding: "8px 20px",
                border: "none",
                background: language === l.value ? "#14213D" : "#fff",
                color: language === l.value ? "#fff" : "#14213D",
                fontFamily: "inherit",
                fontSize: 14.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {l.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setPrinting(true)}
          style={{
            width: "100%",
            maxWidth: 360,
            padding: "14px 24px",
            background: "#14213D",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            fontWeight: 700,
            fontSize: 16,
            fontFamily: "inherit",
          }}
        >
          📄 اعمل CV احترافي واحفظه
        </button>
      </div>

      {/* معاينة النسخة الإنجليزي على الشاشة، والتنبيه فوقها. الاتنين برا cv-print-view، فقاعدة @media print في
          globals.css بتخفيهم وقت الطباعة. */}
      {englishCv && (
        <div style={{ marginBottom: 20 }}>
          {englishCv.hasArabicFallback && (
            <div style={{ background: "#FDF3E1", border: "1px solid #E8A33D66", color: "#8A570D", borderRadius: 8, padding: "10px 14px", fontSize: 13.5, lineHeight: 1.8, marginBottom: 12 }}>
              بعض البيانات ظاهرة بالعربي.{" "}
              {/* openEdit بقيمة جديدة مع كل دوسة (زي Navbar.tsx)، وبادئة english بتفتح القسم الإنجليزي في OnboardingForm */}
              <button
                type="button"
                onClick={() => router.push(`/seeker?tab=profile&openEdit=english-${Date.now()}`)}
                style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 700, color: "inherit", textDecoration: "underline", cursor: "pointer" }}
              >
                أضفها بالإنجليزي من ملفك الشخصي
              </button>{" "}
              علشان السيرة الذاتية تطلع إنجليزي بالكامل.
            </div>
          )}
          <div style={{ background: "#fff", border: "1px solid #14213D22", borderRadius: 10 }}>
            <CVPreviewEnglish cv={englishCv} photoURL={photoURL} />
          </div>
        </div>
      )}

      {/* بنعمل الطباعة portal لـdocument.body عشان يبقى sibling مباشر للهيدر والفوتر، مش
          متداخل جوه شجرة الصفحة العادية — لو فضل جوه شجرة الصفحة، إخفاء باقي العناصر
          بـvisibility بيسيب مساحتهم محجوزة في التخطيط ويطلع صفحة فاضية زيادة وقت الطباعة. */}
      {printing && typeof document !== "undefined" && createPortal(
        <div className="cv-print-view">
          {englishCv ? (
            <CVPreviewEnglish cv={englishCv} photoURL={photoURL} />
          ) : (
            <CVPreview data={data} skills={normalizeEntries(data.skills)} languages={normalizeEntries(data.languages)} />
          )}
        </div>,
        document.body
      )}
    </>
  );
}
