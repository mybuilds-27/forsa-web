"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

type Props = { audience: "seeker" | "employer" };

// null = لسه مش معروف. مستخدم هنا وفي PostJobCta.tsx (نفس شرط الإخفاء للمسجّلين).
export function useLoggedIn(): boolean | null {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => setLoggedIn(!!user));
    return () => unsubscribe();
  }, []);

  return loggedIn;
}

// صندوق دعوة التسجيل في صفحات المقالات والنماذج والأوصاف الوظيفية — للزوار بس. نفس طريقة ContactReveal.tsx:
// loggedIn بيبدأ null (لسه مش معروف) ومفيش حاجة بتتعرض لحد ما يتحدد، والمسجّل دخول مبيشوفش الصندوق خالص.
export default function SignupCta({ audience }: Props) {
  const loggedIn = useLoggedIn();

  if (loggedIn === true) return null;

  if (audience === "employer") {
    return (
      <div style={boxStyle}>
        <p style={{ margin: "0 0 14px", fontWeight: 700, color: "#14213D", lineHeight: 1.8 }}>
          تبحث عن موظفين؟ انشر وظيفتك مجانًا على الشغل
        </p>
        <Link href="/register?role=employer" style={employerPrimaryStyle}>انشر وظيفة مجانًا</Link>
      </div>
    );
  }

  return (
    <div style={boxStyle}>
      <p style={{ margin: "0 0 14px", fontWeight: 700, color: "#14213D", lineHeight: 1.8 }}>
        دوّر على وظيفتك الجاية دلوقتي — التسجيل والتقديم مجاني للباحثين عن عمل.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link href="/jobs" style={seekerPrimaryStyle}>تصفّح الوظائف</Link>
        <Link href="/register" style={seekerGhostStyle}>سجّل مجانًا</Link>
      </div>
    </div>
  );
}

const boxStyle: React.CSSProperties = {
  marginTop: 36,
  padding: 20,
  background: "#F8F6F0",
  border: "1px solid #14213D1F",
  borderRadius: 10,
};

const seekerPrimaryStyle: React.CSSProperties = {
  padding: "12px 24px",
  background: "#14213D",
  color: "#fff",
  borderRadius: 8,
  textDecoration: "none",
  fontWeight: 700,
  fontSize: 15,
};

const seekerGhostStyle: React.CSSProperties = {
  padding: "12px 24px",
  border: "1px solid #14213D",
  color: "#14213D",
  borderRadius: 8,
  textDecoration: "none",
  fontWeight: 700,
  fontSize: 15,
};

const employerPrimaryStyle: React.CSSProperties = {
  display: "inline-block",
  padding: "12px 24px",
  background: "#14213D",
  color: "#fff",
  borderRadius: 8,
  textDecoration: "none",
  fontWeight: 700,
  fontSize: 15,
};
