"use client";

import Link from "next/link";
import { track } from "@vercel/analytics";
import { useLoggedIn } from "./SignupCta";

// صندوق «انشر وظيفة مجانًا» في صفحات النماذج والأوصاف الوظيفية (بدل SignupCta هناك) — موجود في HTML السيرفر،
// وبيختفي للمسجّل دخول بنفس شرط SignupCta. الضغطة بتتسجل في Vercel Analytics (اسم الصفحة بس، من غير بيانات مستخدم).
// اللينك على /register?role=employer مش /employer?tab=postjob: الزائر اللي مش مسجّل بيترجّع من /employer للرئيسية،
// و/register هو مدخل تسجيل أصحاب العمل الموجود.
export default function PostJobCta({ source, slug }: { source: "hr_template" | "job_description"; slug: string }) {
  const loggedIn = useLoggedIn();

  if (loggedIn === true) return null;

  return (
    <section style={boxStyle}>
      <h2 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 800, color: "#14213D" }}>تبحث عن موظفين؟</h2>
      <p style={{ margin: "0 0 14px", fontSize: 15, color: "#4A5568", lineHeight: 1.8 }}>
        انشر وظيفتك مجانًا على الشغل، وتصل إلى الباحثين عن عمل في كل المحافظات.
      </p>
      <Link href="/register?role=employer" style={buttonStyle} onClick={() => track("post_job_cta_click", { source, slug })}>
        انشر وظيفة مجانًا
      </Link>
    </section>
  );
}

// نفس ألوان ومقاسات SignupCta.tsx
const boxStyle: React.CSSProperties = {
  marginTop: 36,
  padding: 20,
  background: "#F8F6F0",
  border: "1px solid #14213D1F",
  borderRadius: 10,
};

const buttonStyle: React.CSSProperties = {
  display: "inline-block",
  padding: "12px 24px",
  background: "#14213D",
  color: "#fff",
  borderRadius: 8,
  textDecoration: "none",
  fontWeight: 700,
  fontSize: 15,
};
