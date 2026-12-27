"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { track } from "@vercel/analytics";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { readStoredAccountType } from "@/lib/accountType";

type Audience = "visitor" | "employer" | "hidden";
type Placement = "after_actions" | "bottom";

// آخر حساب اتعرف نوعه: قراءة واحدة لـusers/{uid} للصندوقين وللتنقل بين النماذج
let known: { uid: string; audience: Promise<Audience>; value?: Audience } | null = null;

function audienceOf(uid: string): Promise<Audience> {
  if (known?.uid !== uid) {
    // الباحث، والأدمن، وأي حساب نوعه مش معروف: الصندوق مش ليهم
    const entry: NonNullable<typeof known> = {
      uid,
      audience: readStoredAccountType(uid).then((type) => (entry.value = type === "employer" ? "employer" : "hidden")),
    };
    known = entry;
  }
  return known.audience;
}

// صندوق «انشر وظيفة مجانًا» في صفحات النماذج والأوصاف الوظيفية (بدل SignupCta هناك):
// - after_actions: صندوق مختصر تحت أزرار النسخ والطباعة والتحميل على طول، في كل الصفحات.
// - bottom: بعد النسخة الإنجليزية، في الصفحات اللي فيها نسخة إنجليزية بس (من غيرها الاتنين كانوا هيبقوا فوق بعض).
// موجود في HTML السيرفر بشكل الزائر، ومقاسه ثابت للزائر ولصاحب العمل (اللينك بس اللي بيتغيّر)، فمفيش حاجة بتتحرك.
// الزائر بيروح /register?role=employer مش /employer?tab=postjob: من غير دخول /employer بترجّعه للرئيسية.
// الضغطة بتتسجل في Vercel Analytics باسم الصفحة والمكان بس، من غير بيانات مستخدم.
export default function PostJobCta({
  source,
  slug,
  placement,
}: {
  source: "hr_template" | "job_description" | "tool";
  slug: string;
  placement: Placement;
}) {
  const boxRef = useRef<HTMLElement>(null);
  const [audience, setAudience] = useState<Audience>(() =>
    known?.value && auth.currentUser?.uid === known.uid ? known.value : "visitor"
  );
  // الإخفاء بعد ما الصفحة اتعرضت: لو الصندوق لسه تحت الشاشة بيتشال خالص، ولو ظاهر أو فوقها مكانه بيفضل فاضي عشان
  // اللي المستخدم بيقراه ميتحركش
  const [keepSpace, setKeepSpace] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const next = user ? await audienceOf(user.uid) : "visitor";
      if (!active || (auth.currentUser?.uid ?? null) !== (user?.uid ?? null)) return;
      const box = boxRef.current;
      if (next === "hidden" && box) setKeepSpace(box.getBoundingClientRect().top < window.innerHeight);
      setAudience(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const hidden = audience === "hidden";
  if (hidden && !keepSpace) return null;

  const compact = placement === "after_actions";
  return (
    <section
      ref={boxRef}
      data-placement={placement}
      style={{ ...(compact ? compactBoxStyle : boxStyle), visibility: hidden ? "hidden" : undefined }}
    >
      <div style={compact ? { flex: "1 1 260px" } : undefined}>
        <h2 style={{ margin: compact ? "0 0 4px" : "0 0 8px", fontSize: compact ? 17 : 19, fontWeight: 800, color: "#14213D" }}>
          تبحث عن موظفين؟
        </h2>
        <p style={{ margin: compact ? 0 : "0 0 14px", fontSize: compact ? 14.5 : 15, color: "#4A5568", lineHeight: 1.8 }}>
          {compact
            ? "انشر وظيفتك مجانًا خلال دقائق، واستقبل طلبات المرشحين على موقع الشغل."
            : "انشر وظيفتك مجانًا على الشغل، وتصل إلى الباحثين عن عمل في كل المحافظات."}
        </p>
      </div>
      <Link
        href={audience === "employer" ? "/employer?tab=postjob" : "/register?role=employer"}
        style={buttonStyle}
        onClick={() => track("post_job_cta_click", { source, slug, placement })}
      >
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

// النص والزرار جنب بعض، والزرار بينزل تحت النص على الموبايل. الحد الذهبي (لون الشعار) بيفرّقه عن مربع النموذج فوقه.
const compactBoxStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "12px 20px",
  marginTop: 20,
  padding: 16,
  background: "#FFF8EA",
  border: "1px solid #E8A33D",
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
