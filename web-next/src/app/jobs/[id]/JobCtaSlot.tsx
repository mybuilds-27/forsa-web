"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";

// زرار التقديم/التواصل في صفحة الوظيفة بيظهر في 3 أماكن (الزرار الكبير تحت العنوان والشركة، وفوق الوصف، وتاني
// بعد التفاصيل والشروط)، والتلاتة لازم يبقوا نفس الحالة بالظبط (قدم الآن / إلغاء التقديم / وسيلة التواصل). عشان كده الحالة
// والمودالات في مكون واحد بس (ApplyButtonProvider أو ContactRevealProvider)، وهو اللي بيحط شكل
// الزرار الحالي في الـcontext ده، وكل JobCtaSlot بيعرض نفس العنصر في مكانه.
export type JobCtaState = {
  button: ReactNode;
  // نفس الحالة ونفس الـhandlers بشكل الزرار الكبير (position="hero"). null = البلوك اللي تحت العنوان مبيظهرش خالص
  // (صاحب عمل أو أدمن).
  heroButton: ReactNode;
  // true بس بعد ما التحقق من تسجيل الدخول يخلص والزائر طلع مش مسجّل
  showSignupHint: boolean;
};

export const JobCtaContext = createContext<JobCtaState | null>(null);

export const FREE_APPLY_NOTE = "التقديم مجاني على موقع الشغل. ما تدفعش أي فلوس ولا تكتب أي كود يوصلك في رسالة.";

export const SIGNUP_HINT = "التسجيل مجاني وبياخد دقيقة، وبعدها تكمّل التقديم على طول";

// hero: الزرار الكبير تحت العنوان واسم الشركة على طول، وتحته سطر "التقديم مجاني" (ستايله .job-hero-cta في globals.css).
// top: جوه صف الزرار اللي فوق (جنب زرار المشاركة)، فالسطر التوضيحي بياخد سطر لوحده تحتهم (flexBasis 100% + order 1).
// bottom: النسخة التانية بعد التفاصيل، في صف لوحدها بنفس الترتيب.
// inline: الزرار والسطر من غير أي غلاف (استخدام ContactReveal العادي برا صفحة الوظيفة).
export default function JobCtaSlot({ position }: { position: "hero" | "top" | "bottom" | "inline" }) {
  const cta = useContext(JobCtaContext);
  if (!cta) return null;
  if (position === "hero") {
    if (!cta.heroButton) return null;
    return (
      <div className="job-hero-cta">
        {cta.heroButton}
        <p className="job-hero-cta-note">{FREE_APPLY_NOTE}</p>
      </div>
    );
  }
  const hint = cta.showSignupHint ? <p style={hintStyle}>{SIGNUP_HINT}</p> : null;
  if (position === "bottom") {
    return (
      <div style={bottomRowStyle}>
        {cta.button}
        {hint}
      </div>
    );
  }
  return (
    <>
      {cta.button}
      {hint}
    </>
  );
}

// بدل زرار التقديم/التواصل لما الحساب المسجّل دخول نوعه صاحب عمل (users/{uid}.userType == "employer"):
// مفيش تقديم ولا كتابة في job_seekers ولا عرض وسيلة تواصل. نص رسمي من غير إيموجي.
export function EmployerBlockedNotice() {
  return (
    <div role="status" style={employerNoticeStyle}>
      <span>هذا الحساب مسجّل كصاحب عمل، ولا يمكن التقديم على الوظائف به.</span>{" "}
      <Link href="/employer" style={{ color: "#14213D", fontWeight: 700 }}>
        الذهاب إلى لوحة الشركة
      </Link>
    </div>
  );
}

const employerNoticeStyle: React.CSSProperties = {
  background: "#F8F6F0",
  border: "1px solid #14213D1F",
  borderRadius: 10,
  padding: "10px 14px",
  fontSize: 13.5,
  color: "#4A5568",
  lineHeight: 1.8,
};

const hintStyle: React.CSSProperties = {
  flexBasis: "100%",
  order: 1,
  margin: 0,
  fontSize: 12.5,
  color: "#4A5568",
  lineHeight: 1.7,
};

const bottomRowStyle: React.CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "center",
  flexWrap: "wrap",
  margin: "8px 0 24px",
};
