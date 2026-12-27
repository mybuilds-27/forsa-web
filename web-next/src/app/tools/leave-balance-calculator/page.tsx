import type { Metadata } from "next";
import Link from "next/link";
import ArticleBody from "@/lib/articleMarkdown";
import { leaveBalanceCalculatorContent } from "@/content/tools/leave-balance-calculator";
import { getArticle } from "@/content/articles";
import { getHrTemplate } from "@/content/hr-templates";
import PostJobCta from "@/components/PostJobCta";
import LeaveBalanceCalculator from "./LeaveBalanceCalculator";

const SITE_URL = "https://www.elshoghl.com";
const PATH = "/tools/leave-balance-calculator";
const { title, description, intro, body, disclaimer } = leaveBalanceCalculatorContent;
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
    name: title,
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
      { "@type": "ListItem", position: 2, name: title, item: `${SITE_URL}${PATH}` },
    ],
  },
];

// بالعناوين الحقيقية من المحتوى (لو أي واحد اتشال بيختفي من القايمة بدل رابط مكسور)
const relatedLinks = [
  { href: "/articles/leave-rights-egypt-labor-law", title: getArticle("leave-rights-egypt-labor-law")?.title },
  { href: "/articles/end-of-service-gratuity-egypt", title: getArticle("end-of-service-gratuity-egypt")?.title },
  { href: "/articles/absence-from-work-egypt-labor-law", title: getArticle("absence-from-work-egypt-labor-law")?.title },
  { href: "/articles/working-women-rights-egypt-labor-law", title: getArticle("working-women-rights-egypt-labor-law")?.title },
  { href: "/hr-templates/leave-request", title: getHrTemplate("leave-request")?.title },
  { href: "/hr-templates/leave-policy", title: getHrTemplate("leave-policy")?.title },
].filter((l): l is { href: string; title: string } => !!l.title);

export default function LeaveBalanceCalculatorPage() {
  return (
    <article dir="rtl" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", boxSizing: "border-box", width: "100%" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 style={{ fontSize: 28, fontWeight: 900, color: "#14213D", margin: "0 0 12px", lineHeight: 1.5 }}>{title}</h1>
      <p style={{ color: "#4A5568", lineHeight: 1.9, margin: "0 0 20px", fontSize: 15.5 }}>{intro}</p>

      <LeaveBalanceCalculator />

      <div style={{ marginTop: 32 }}>
        <ArticleBody markdown={body} />
      </div>
      <p style={disclaimerStyle}>{disclaimer}</p>

      {relatedLinks.length > 0 && (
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
      )}

      <PostJobCta source="tool" slug="leave-balance-calculator" placement="after_actions" />

      <section style={{ marginTop: 32 }}>
        <h2 style={sectionTitleStyle}>المصادر</h2>
        <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 2 }}>
          <li>
            <a href="https://manshurat.org/node/76602" target="_blank" rel="noopener noreferrer" style={{ color: "#14213D", fontWeight: 700 }}>
              قانون العمل رقم 14 لسنة 2025 (المواد 124 و125 و128)
            </a>
          </li>
        </ul>
      </section>
    </article>
  );
}

const sectionTitleStyle: React.CSSProperties = { fontSize: 19, fontWeight: 800, color: "#14213D", margin: "0 0 12px" };
const disclaimerStyle: React.CSSProperties = {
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
