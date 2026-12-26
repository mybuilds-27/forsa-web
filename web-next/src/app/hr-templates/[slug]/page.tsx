import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getHrTemplate, hrTemplates, templateModifiedDate } from "@/content/hr-templates";
import type { HrTemplate } from "@/content/hr-templates/types";
import { formatArticleDate, getArticle } from "@/content/articles";
import type { Article } from "@/content/articles/types";
import ArticleBody from "@/lib/articleMarkdown";
import ArticleCard, { articleGridStyle } from "@/components/ArticleCard";
import HrTemplateCard from "@/components/HrTemplateCard";
import HrTemplateActions from "@/components/HrTemplateActions";
import HrTemplateBlocksView from "@/components/HrTemplateBlocksView";
import { BilingualBadge, LanguagePills, ARABIC_VERSION_ID, ENGLISH_VERSION_ID, VERSION_ANCHOR_SCROLL_MARGIN } from "@/components/BilingualTemplateNav";
import PostJobCta from "@/components/PostJobCta";
import TrackedDownloadLink from "@/components/TrackedDownloadLink";
import { parseHrTemplateBlocks } from "@/lib/hrTemplateBlocks";

const SITE_URL = "https://www.elshoghl.com";

// Article + BreadcrumbList (schema.org)، بنفس شكل صفحة المقال: datePublished = date، وdateModified = updatedAt لو أحدث.
function templateJsonLd(t: HrTemplate) {
  const url = `${SITE_URL}/hr-templates/${t.slug}`;
  const organization = {
    "@type": "Organization",
    name: "الشغل",
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: `${SITE_URL}/icon-512.png` },
  };
  return [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: t.title,
      description: t.description,
      datePublished: t.date,
      dateModified: templateModifiedDate(t),
      inLanguage: "ar",
      author: organization,
      publisher: organization,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "نماذج الموارد البشرية", item: `${SITE_URL}/hr-templates` },
        { "@type": "ListItem", position: 3, name: t.title, item: url },
      ],
    },
  ];
}

// أي slug مش موجود في content/hr-templates بيرجع 404 على طول (مفيش توليد وقت الطلب).
export const dynamicParams = false;

export function generateStaticParams() {
  return hrTemplates.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = getHrTemplate(slug);
  if (!t) {
    return { title: "نموذج غير متاح - الشغل" };
  }
  const title = `${t.title} - الشغل`;
  const url = `/hr-templates/${t.slug}`;
  return {
    title,
    description: t.description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description: t.description,
      url,
      siteName: "الشغل",
      locale: "ar_EG",
      type: "article",
      publishedTime: t.date,
      modifiedTime: templateModifiedDate(t),
    },
    twitter: { card: "summary_large_image", title, description: t.description },
  };
}

export default async function HrTemplatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = getHrTemplate(slug);
  if (!t) notFound();
  const modified = templateModifiedDate(t);
  const relatedArticles = (t.relatedArticles || []).map(getArticle).filter((a): a is Article => !!a);
  const otherTemplates = hrTemplates.filter((x) => x.slug !== t.slug).slice(0, 3);

  return (
    <article dir="rtl" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(templateJsonLd(t)).replace(/</g, "\\u003c") }}
      />
      <Link href="/hr-templates" style={backButtonStyle}>
        → كل نماذج الموارد البشرية
      </Link>

      <h1 style={{ fontSize: 28, fontWeight: 900, color: "#14213D", margin: "16px 0 10px", lineHeight: 1.5 }}>{t.title}</h1>
      <time dateTime={t.date} style={{ fontSize: 13, color: "#4A5568" }}>
        {formatArticleDate(t.date)}
      </time>
      {modified !== t.date && (
        <div style={{ fontSize: 13, color: "#4A5568", marginTop: 4 }}>
          آخر تحديث: <time dateTime={modified}>{formatArticleDate(modified)}</time>
        </div>
      )}
      {t.templateEn && <BilingualBadge />}

      <div style={{ marginTop: 24 }}>
        <ArticleBody markdown={t.body} />
      </div>

      <section style={{ marginTop: 32 }}>
        <h2
          id={t.templateEn ? ARABIC_VERSION_ID : undefined}
          style={t.templateEn ? { ...sectionH2Style, scrollMarginTop: VERSION_ANCHOR_SCROLL_MARGIN } : sectionH2Style}
        >
          النموذج
        </h2>
        {t.templateEn && <LanguagePills />}
        {/* نص عادي (مش Markdown) عشان الخانات والسطور تفضل زي ما هي، والسطور اللي بين | | بتتعرض جداول
            (lib/hrTemplateBlocks.ts وHrTemplateBlocksView.tsx) */}
        <div
          data-testid="hr-template-box"
          style={{
            whiteSpace: "pre-wrap",
            lineHeight: 2,
            fontSize: 15,
            color: "#1A202C",
            background: "#F8F6F0",
            border: "1px solid #14213D33",
            borderRadius: 10,
            padding: 20,
          }}
        >
          <HrTemplateBlocksView blocks={parseHrTemplateBlocks(t.template, t.slug)} />
        </div>
        <HrTemplateActions template={t.template} slug={t.slug} />
        <PostJobCta source="hr_template" slug={t.slug} placement="after_actions" />
        {t.extraDownloads && t.extraDownloads.length > 0 && (
          <div style={extraDownloadsListStyle}>
            {t.extraDownloads.map((d) => (
              <div key={d.href} style={extraDownloadBoxStyle}>
                <p style={{ margin: 0, fontSize: 14, color: "#4A5568", lineHeight: 1.9 }}>{d.note}</p>
                <TrackedDownloadLink href={d.href} style={downloadStyle}>
                  {d.label}
                </TrackedDownloadLink>
              </div>
            ))}
          </div>
        )}
        {/* النسخة الإنجليزية (اختيارية، templateEn): بتظهر بس لو الحقل موجود، فباقي الصفحات زي ما هي بالظبط.
            نفس شكل المربع العربي بس dir="ltr" وlang="en"، وأزرارها لوحدها (نسخ وطباعة وWord إنجليزي). */}
        {t.templateEn && (
          <>
            <h2
              id={ENGLISH_VERSION_ID}
              style={{ fontSize: 19, fontWeight: 800, color: "#14213D", margin: "32px 0 12px", scrollMarginTop: VERSION_ANCHOR_SCROLL_MARGIN }}
            >
              النسخة الإنجليزية (English Version)
            </h2>
            <div
              data-testid="hr-template-box-en"
              dir="ltr"
              lang="en"
              style={{
                whiteSpace: "pre-wrap",
                lineHeight: 2,
                fontSize: 15,
                color: "#1A202C",
                background: "#F8F6F0",
                border: "1px solid #14213D33",
                borderRadius: 10,
                padding: 20,
              }}
            >
              <HrTemplateBlocksView blocks={parseHrTemplateBlocks(t.templateEn, t.slug)} dir="ltr" />
            </div>
            <HrTemplateActions template={t.templateEn} slug={t.slug} lang="en" />
          </>
        )}
      </section>

      {t.templateEn && <PostJobCta source="hr_template" slug={t.slug} placement="bottom" />}

      {relatedArticles.length > 0 && (
        <section style={{ marginTop: 36 }}>
          <h2 style={{ fontSize: 19, fontWeight: 800, color: "#14213D", marginBottom: 14 }}>مقالات ذات صلة</h2>
          <div style={articleGridStyle}>
            {relatedArticles.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </section>
      )}

      {otherTemplates.length > 0 && (
        <section style={{ marginTop: 36 }}>
          <h2 style={{ fontSize: 19, fontWeight: 800, color: "#14213D", marginBottom: 14 }}>نماذج أخرى</h2>
          <div style={articleGridStyle}>
            {otherTemplates.map((x) => (
              <HrTemplateCard key={x.slug} template={x} />
            ))}
          </div>
        </section>
      )}

      <div style={{ marginTop: 36 }}>
        <Link href="/hr-templates" style={backButtonStyle}>
          → كل نماذج الموارد البشرية
        </Link>
      </div>
    </article>
  );
}

// عنوان قسم النموذج العربي (نفس الستايل القديم بالظبط؛ لو فيه نسخة إنجليزية بيتضاف له id وscrollMarginTop بس)
const sectionH2Style: React.CSSProperties = { fontSize: 19, fontWeight: 800, color: "#14213D", marginBottom: 12 };

const backButtonStyle: React.CSSProperties = {
  display: "inline-flex",
  padding: "8px 16px",
  border: "1px solid #14213D",
  borderRadius: 8,
  color: "#14213D",
  fontWeight: 700,
  fontSize: 14,
  background: "#F8F6F0",
  textDecoration: "none",
};

// صناديق extraDownloads (ملفات إضافية للتحميل) تحت أزرار النموذج: نفس المسافة فوق (16)، و12 بين كل صندوق والتاني
const extraDownloadsListStyle: React.CSSProperties = {
  marginTop: 16,
  display: "flex",
  flexDirection: "column",
  gap: 12,
};
const extraDownloadBoxStyle: React.CSSProperties = {
  padding: 16,
  border: "1px solid #14213D22",
  borderRadius: 10,
  background: "#fff",
};

// نفس ستايل زرار "تحميل الحاسبة كملف Excel" في tools/salary-calculator/SalaryCalculator.tsx
const downloadStyle: React.CSSProperties = {
  display: "inline-block",
  marginTop: 18,
  padding: "10px 20px",
  border: "1px solid #14213D",
  borderRadius: 8,
  color: "#14213D",
  fontWeight: 700,
  fontSize: 14,
  textDecoration: "none",
  background: "#F8F6F0",
};
