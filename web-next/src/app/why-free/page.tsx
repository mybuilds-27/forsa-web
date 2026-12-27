import Link from "next/link";
import { pageSeo } from "@/lib/seoMetadata";
import { FREE_JOBS_ACC, FREE_PLAN_LIMITS } from "@/lib/planLimits";

export const metadata = pageSeo({
  title: "ليه مجاني؟ - موقع الشغل",
  description: "ليه موقع الشغل مجاني بالكامل للباحثين عن عمل، وإيه حدود الباقة المجانية والباقة المدفوعة لأصحاب الأعمال.",
  path: "/why-free",
});

export default function WhyFreePage() {
  return (
    <div dir="rtl" style={{ maxWidth: 700, margin: "0 auto", padding: "40px 20px" }}>
      <h1 style={{ fontSize: 24, marginBottom: 20 }}>ليه مجاني؟</h1>
      <p style={{ color: "#4A5568", lineHeight: 1.8, marginBottom: 16 }}>
        مفيش فخ ولا رسوم مخفية. الموقع مجاني بالكامل للباحثين عن عمل، وهيفضل كده دايمًا. أما أصحاب الأعمال
        فلديهم باقة مجانية تتيح نشر {FREE_JOBS_ACC} شهريًا، وتبقى كل وظيفة نشطة {FREE_PLAN_LIMITS.activeDays} يومًا،
        وباقة مدفوعة لمن يحتاج إلى نشر عدد أكبر من الوظائف أو مزايا إضافية. هدفنا أن نسهّل على أصحاب الأعمال في
        مصر، خصوصًا الشركات الصغيرة والمتوسطة، الوصول إلى كوادر مناسبة بأقل تكلفة.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>إيه اللي مجاني بالظبط؟</h2>
      <ul style={{ color: "#4A5568", lineHeight: 1.8, marginBottom: 16, paddingInlineStart: 20 }}>
        <li>
          للباحث عن عمل: التسجيل، والتقديم على كل الوظايف، والمقالات والنماذج والأدوات. كله مجاني بالكامل، ومفيش أصلًا
          أي باقة مدفوعة للباحثين.
        </li>
        <li>
          لصاحب العمل (الباقة المجانية): نشر {FREE_JOBS_ACC} في الشهر، وتبقى كل وظيفة نشطة {FREE_PLAN_LIMITS.activeDays}{" "}
          يومًا، مع استقبال التقديمات ومتابعتها من لوحة صاحب العمل.
        </li>
        <li>
          للكل: <Link href="/hr-templates" style={{ color: "#14213D" }}>أكتر من 20 نموذج موارد بشرية Word</Link>، و
          <Link href="/tools/salary-calculator" style={{ color: "#14213D" }}>حاسبة المرتب</Link>، و
          <Link href="/tools/leave-balance-calculator" style={{ color: "#14213D" }}>حاسبة رصيد الإجازات</Link>، وملفات Excel جاهزة.
        </li>
      </ul>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>طب الموقع بيصرف على نفسه منين؟</h2>
      <p style={{ color: "#4A5568", lineHeight: 1.8, marginBottom: 16 }}>
        سؤال منطقي. الموقع بيغطي مصاريفه (الاستضافة والدومين والتطوير) من حاجتين: الباقة المدفوعة الاختيارية لأصحاب
        الأعمال اللي حابين يوسّعوا، والإعلانات اللي بتظهر على صفحات الموقع (تفاصيلها في{" "}
        <Link href="/privacy" style={{ color: "#14213D" }}>سياسة الخصوصية</Link>). وعشان كده مش محتاجين ناخد جنيه واحد
        من حد بيدوّر على شغل.
      </p>

      <p style={{ color: "#4A5568", lineHeight: 1.8 }}>
        إذا احتجت إلى نشر أكثر من {FREE_JOBS_ACC} شهريًا، أو تمييز وظائفك لتظهر أولًا للباحثين، أو التواصل
        المباشر مع المرشحين (الهاتف والبريد الإلكتروني) دون انتظار التقديمات، فيمكنك الاشتراك في الباقة المدفوعة.
        التفاصيل والأسعار في <Link href="/pricing" style={{ color: "#14213D" }}>صفحة الباقات والأسعار</Link>.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8, marginTop: 16 }}>حاجات عمرنا ما هنعملها</h2>
      <ul style={{ color: "#4A5568", lineHeight: 1.8, marginBottom: 16, paddingInlineStart: 20 }}>
        <li>مش هنطلب فلوس من باحث عن عمل، لا رسوم تسجيل، ولا رسوم تقديم، ولا &quot;تمييز للسيرة الذاتية&quot;.</li>
        <li>مش هنبيع بياناتك لأي طرف تالت لأغراض تسويقية.</li>
        <li>
          ولو حد كلمك باسم الموقع وطلب منك فلوس عشان يوظّفك، ده مش إحنا. بلّغنا فورًا من{" "}
          <Link href="/contact" style={{ color: "#14213D" }}>صفحة تواصل معنا</Link>.
        </li>
      </ul>

      <p style={{ color: "#4A5568", lineHeight: 1.8, marginBottom: 16 }}>
        لو عندك أي سؤال تاني، هتلاقي إجابته غالبًا في <Link href="/faq" style={{ color: "#14213D" }}>الأسئلة الشائعة</Link>.
      </p>
    </div>
  );
}
