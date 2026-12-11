"use client";

import { createContext, useContext, type ReactNode } from "react";

// زرار التقديم/التواصل في صفحة الوظيفة بيظهر في مكانين (فوق الوصف، وتاني بعد التفاصيل والشروط)،
// والاتنين لازم يبقوا نفس الحالة بالظبط (قدم الآن / إلغاء التقديم / وسيلة التواصل). عشان كده الحالة
// والمودالات في مكون واحد بس (ApplyButtonProvider أو ContactRevealProvider)، وهو اللي بيحط شكل
// الزرار الحالي في الـcontext ده، وكل JobCtaSlot بيعرض نفس العنصر في مكانه.
export type JobCtaState = {
  button: ReactNode;
  // true بس بعد ما التحقق من تسجيل الدخول يخلص والزائر طلع مش مسجّل
  showSignupHint: boolean;
};

export const JobCtaContext = createContext<JobCtaState | null>(null);

export const SIGNUP_HINT = "التسجيل مجاني وبياخد دقيقة، وبعدها تكمّل التقديم على طول";

// top: جوه صف الزرار اللي فوق (جنب زرار المشاركة)، فالسطر التوضيحي بياخد سطر لوحده تحتهم (flexBasis 100% + order 1).
// bottom: النسخة التانية بعد التفاصيل، في صف لوحدها بنفس الترتيب.
// inline: الزرار والسطر من غير أي غلاف (استخدام ContactReveal العادي برا صفحة الوظيفة).
export default function JobCtaSlot({ position }: { position: "top" | "bottom" | "inline" }) {
  const cta = useContext(JobCtaContext);
  if (!cta) return null;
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
