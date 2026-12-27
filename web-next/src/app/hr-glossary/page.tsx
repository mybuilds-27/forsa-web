import type { Metadata } from "next";
import Link from "next/link";
import { glossaryCategories, glossaryTerms } from "@/content/hr-glossary";
import PostJobCta from "@/components/PostJobCta";
import GlossarySearch from "./GlossarySearch";

const SITE_URL = "https://www.elshoghl.com";
const PATH = "/hr-glossary";
const TITLE = "قاموس مصطلحات الموارد البشرية بالإنجليزي — شرح 190 مصطلح بالعربي";
const DESCRIPTION =
  "معنى وشرح أكتر من 190 مصطلح HR بالإنجليزي، زي KPI وTNA وOnboarding وNotice Period، بالعربي البسيط. ابحث بالإنجليزي أو بالعربي زي ما الكلمة بتتنطق.";
const pageTitle = `${TITLE} - الشغل`;

export const metadata: Metadata = {
  title: pageTitle,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { title: pageTitle, description: DESCRIPTION, url: PATH, siteName: "الشغل", locale: "ar_EG", type: "website" },
  twitter: { card: "summary_large_image", title: pageTitle, description: DESCRIPTION },
};

const jsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    name: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}${PATH}`,
    inLanguage: "ar",
    hasDefinedTerm: glossaryTerms.map((t) => ({
      "@type": "DefinedTerm",
      name: t.term,
      description: `${t.ar}: ${t.desc}`,
      url: `${SITE_URL}${PATH}#${t.id}`,
    })),
  },
  {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "قاموس مصطلحات الموارد البشرية", item: `${SITE_URL}${PATH}` },
    ],
  },
];

const relatedLinks = [
  { href: "/tools/salary-calculator", title: "حاسبة صافي المرتب" },
  { href: "/tools/leave-balance-calculator", title: "حاسبة رصيد الإجازات السنوية" },
  { href: "/hr-templates", title: "نماذج الموارد البشرية الجاهزة" },
  { href: "/job-descriptions", title: "نماذج الوصف الوظيفي الجاهزة" },
];

export default function HrGlossaryPage() {
  return (
    <article dir="rtl" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", boxSizing: "border-box", width: "100%" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 style={{ fontSize: 28, fontWeight: 900, color: "#14213D", margin: "0 0 12px", lineHeight: 1.5 }}>{TITLE}</h1>
      <p style={{ color: "#4A5568", lineHeight: 1.9, margin: "0 0 20px", fontSize: 15.5 }}>
        سمعت كلمة في الشغل أو في إنترفيو ومش فاهم معناها؟ اكتبها هنا بالإنجليزي أو بالعربي زي ما بتتنطق، وهتلاقي معناها وشرحها.
      </p>

      {/* الكروت بتتعرض من السيرفر كلها. ستايلها classes في globals.css (مش inline) عشان حجم الـHTML مع عدد الكروت. */}
      <GlossarySearch total={glossaryTerms.length} categories={glossaryCategories.map(({ key, label }) => ({ key, label }))}>
        {glossaryCategories.map((c) => (
          <section key={c.key} className="glossary-section" data-category={c.key}>
            <h2>{c.label}</h2>
            <div className="glossary-grid">
              {c.terms.map((t) => (
                <div key={t.id} id={t.id} className="glossary-card" data-alias={t.aliases}>
                  <h3 dir="ltr">{t.term}</h3>
                  {t.full !== t.term && <span className="glossary-full" dir="ltr">{t.full}</span>}
                  <strong>{t.ar}</strong>
                  <p>{t.desc}</p>
                  <button type="button" aria-label={`نسخ رابط ${t.term}`} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </GlossarySearch>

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

      <PostJobCta source="tool" slug="hr-glossary" placement="after_actions" />
    </article>
  );
}

const sectionTitleStyle: React.CSSProperties = { fontSize: 19, fontWeight: 800, color: "#14213D", margin: "0 0 12px" };
