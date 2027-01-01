import type { Metadata } from "next";
import Link from "next/link";
import { hrGlossary } from "@/content/hr-glossary";
import GlossaryPage, { glossaryMetadata } from "@/components/glossary/GlossaryPage";

const PATH = "/hr-glossary";
const TITLE = "قاموس مصطلحات الموارد البشرية بالإنجليزي — شرح 190 مصطلح بالعربي";
const DESCRIPTION =
  "معنى وشرح أكتر من 190 مصطلح HR بالإنجليزي، زي KPI وTNA وOnboarding وNotice Period، بالعربي البسيط. ابحث بالإنجليزي أو بالعربي زي ما الكلمة بتتنطق.";

export const metadata: Metadata = glossaryMetadata({ path: PATH, title: TITLE, description: DESCRIPTION });

const relatedLinks = [
  { href: "/tools/salary-calculator", title: "حاسبة صافي المرتب" },
  { href: "/tools/leave-balance-calculator", title: "حاسبة رصيد الإجازات السنوية" },
  { href: "/hr-templates", title: "نماذج الموارد البشرية الجاهزة" },
  { href: "/job-descriptions", title: "نماذج الوصف الوظيفي الجاهزة" },
];

export default function HrGlossaryPage() {
  return (
    <GlossaryPage
      glossary={hrGlossary}
      path={PATH}
      heading={TITLE}
      description={DESCRIPTION}
      breadcrumb="قاموس مصطلحات الموارد البشرية"
      intro="سمعت كلمة في الشغل أو في إنترفيو ومش فاهم معناها؟ اكتبها هنا بالإنجليزي أو بالعربي زي ما بتتنطق، وهتلاقي معناها وشرحها."
      searchPlaceholder="مثلًا: KPI أو اونبوردنج"
      searchEvent="hr_glossary_search"
      ctaSlug="hr-glossary"
    >
      <section style={{ marginTop: 36 }}>
        <h2 style={sectionTitleStyle}>إزاي تستخدم المصطلحات دي في الإنترفيو</h2>
        <p style={{ margin: 0, fontSize: 16, color: "#2D3748", lineHeight: 2 }}>
          استخدم المصطلح لما تكون فاهمه ومستعد تشرحه بمثال من شغلك. مثلًا بدل ما تقول &quot;عملت تدريب للموظفين&quot; قول
          &quot;عملت TNA وطلعت منه خطة تدريب لـ 3 أقسام&quot;. ولو المحاور قال مصطلح مش فاهمه، اسأله بهدوء: &quot;تقصد بيه إيه
          بالظبط في شركتكم؟&quot;، ده أحسن من إنك ترد على حاجة مش فاهمها.
        </p>
      </section>

      <section style={{ marginTop: 32 }}>
        <h2 style={sectionTitleStyle}>روابط مفيدة</h2>
        <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 2 }}>
          {relatedLinks.map((l) => (
            <li key={l.href}>
              <Link href={l.href} style={{ color: "#14213D", fontWeight: 700 }}>{l.title}</Link>
            </li>
          ))}
        </ul>
      </section>
    </GlossaryPage>
  );
}

const sectionTitleStyle: React.CSSProperties = { fontSize: 19, fontWeight: 800, color: "#14213D", margin: "0 0 12px" };
