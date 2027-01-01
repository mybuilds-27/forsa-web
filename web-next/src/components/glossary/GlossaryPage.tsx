import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { Glossary } from "@/lib/glossary";
import type { GlossarySearchEvent } from "@/lib/analyticsEvents";
import PostJobCta from "@/components/PostJobCta";
import GlossarySearch from "./GlossarySearch";

// صفحة قاموس (/hr-glossary و/accounting-glossary): نفس الكروت والبحث والـJSON-LD، والبيانات والنصوص props.

const SITE_URL = "https://www.elshoghl.com";

// title = عنوان نتيجة البحث (من غير " - الشغل")
export function glossaryMetadata({ path, title, description }: { path: string; title: string; description: string }): Metadata {
  const pageTitle = `${title} - الشغل`;
  return {
    title: pageTitle,
    description,
    alternates: { canonical: path },
    openGraph: { title: pageTitle, description, url: path, siteName: "الشغل", locale: "ar_EG", type: "website" },
    twitter: { card: "summary_large_image", title: pageTitle, description },
  };
}

type Props = {
  glossary: Glossary;
  path: string;
  heading: string;
  description: string;
  breadcrumb: string;
  intro: string;
  // سطر تحت المقدمة (لينكات مرتبطة)، اختياري
  introNote?: ReactNode;
  searchPlaceholder: string;
  searchEvent: GlossarySearchEvent;
  // اسم الصفحة في حدث post_job_cta_click
  ctaSlug: string;
  // أقسام بين القايمة وصندوق «انشر وظيفة»، اختياري
  children?: ReactNode;
};

export default function GlossaryPage({
  glossary,
  path,
  heading,
  description,
  breadcrumb,
  intro,
  introNote,
  searchPlaceholder,
  searchEvent,
  ctaSlug,
  children,
}: Props) {
  const { terms, categories } = glossary;
  const url = `${SITE_URL}${path}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "DefinedTermSet",
      name: heading,
      description,
      url,
      inLanguage: "ar",
      hasDefinedTerm: terms.map((t) => ({
        "@type": "DefinedTerm",
        name: t.term,
        description: `${t.ar}: ${t.desc}`,
        url: `${url}#${t.id}`,
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: breadcrumb, item: url },
      ],
    },
  ];

  return (
    <article dir="rtl" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", boxSizing: "border-box", width: "100%" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 style={{ fontSize: 28, fontWeight: 900, color: "#14213D", margin: "0 0 12px", lineHeight: 1.5 }}>{heading}</h1>
      <p style={{ color: "#4A5568", lineHeight: 1.9, margin: "0 0 20px", fontSize: 15.5 }}>{intro}</p>
      {introNote && <p style={{ color: "#4A5568", lineHeight: 1.9, margin: "-10px 0 20px", fontSize: 14.5 }}>{introNote}</p>}

      {/* الكروت بتتعرض من السيرفر كلها. ستايلها classes في globals.css (مش inline) عشان حجم الـHTML مع عدد الكروت. */}
      <GlossarySearch
        total={terms.length}
        categories={categories.map(({ key, label }) => ({ key, label }))}
        path={path}
        placeholder={searchPlaceholder}
        searchEvent={searchEvent}
      >
        {categories.map((c) => (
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

      {children}

      <PostJobCta source="tool" slug={ctaSlug} placement="after_actions" />
    </article>
  );
}
