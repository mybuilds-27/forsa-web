import type { Metadata } from "next";
import Link from "next/link";
import ArticleBody from "@/lib/articleMarkdown";
import { vatWithholdingCalculatorContent } from "@/content/tools/vat-withholding-calculator";
import { getArticle } from "@/content/articles";
import PostJobCta from "@/components/PostJobCta";
import VatWithholdingCalculator from "./VatWithholdingCalculator";

const SITE_URL = "https://www.elshoghl.com";
const PATH = "/tools/vat-withholding-calculator";
const { heading, title, description, intro, body, note } = vatWithholdingCalculatorContent;
const pageTitle = `${title} - الشغل`;

export const metadata: Metadata = {
  title: pageTitle,
  description,
  alternates: { canonical: PATH },
  openGraph: { title: pageTitle, description, url: PATH, siteName: "الشغل", locale: "ar_EG", type: "website" },
  twitter: { card: "summary_large_image", title: pageTitle, description },
};

const jsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: heading,
    description,
    url: `${SITE_URL}${PATH}`,
    applicationCategory: "BusinessApplication",
    operatingSystem: "All",
    inLanguage: "ar",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EGP" },
  },
  {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: heading, item: `${SITE_URL}${PATH}` },
    ],
  },
];

// عنوان المقال الحقيقي من المحتوى (لو اتشال بيختفي من القايمة بدل رابط مكسور)
const relatedLinks = [
  { href: "/accounting-glossary", title: "قاموس المصطلحات المحاسبية: إنجليزي وعربي" },
  { href: "/articles/accountant-interview-questions", title: getArticle("accountant-interview-questions")?.title },
].filter((l): l is { href: string; title: string } => !!l.title);

export default function VatWithholdingCalculatorPage() {
  return (
    <article dir="rtl" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", boxSizing: "border-box", width: "100%" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 style={{ fontSize: 28, fontWeight: 900, color: "#14213D", margin: "0 0 12px", lineHeight: 1.5 }}>{heading}</h1>
      <p style={{ color: "#4A5568", lineHeight: 1.9, margin: "0 0 20px", fontSize: 15.5 }}>{intro}</p>

      <VatWithholdingCalculator />

      <div style={{ marginTop: 32 }}>
        <ArticleBody markdown={body} />
      </div>
      <p style={noteStyle}>{note}</p>

      <section style={{ marginTop: 32 }}>
        <h2 style={sectionTitleStyle}>اقرا كمان</h2>
        <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 2 }}>
          {relatedLinks.map((l) => (
            <li key={l.href}>
              <Link href={l.href} style={{ color: "#14213D", fontWeight: 700 }}>{l.title}</Link>
            </li>
          ))}
        </ul>
      </section>

      <PostJobCta source="tool" slug="vat-withholding-calculator" placement="after_actions" />
    </article>
  );
}

const sectionTitleStyle: React.CSSProperties = { fontSize: 19, fontWeight: 800, color: "#14213D", margin: "0 0 12px" };
const noteStyle: React.CSSProperties = {
  margin: "16px 0 0",
  padding: "12px 16px",
  background: "#F8F6F0",
  border: "1px solid #14213D1F",
  borderRadius: 10,
  fontSize: 14.5,
  color: "#14213D",
  fontWeight: 600,
  lineHeight: 1.9,
};
