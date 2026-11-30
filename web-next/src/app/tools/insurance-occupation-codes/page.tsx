import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import ArticleBody from "@/lib/articleMarkdown";
import { occupationCodesContent } from "@/content/tools/insurance-occupation-codes";
import OccupationCodeSearch, { type OccupationCodesData } from "./OccupationCodeSearch";

// الصفحة SSG: ملف الأكواد بيتقري هنا وقت الـbuild بس (لجدول أشهر المهن)، والبحث بيحمّله في المتصفح.
export const dynamic = "force-static";

const SITE_URL = "https://www.elshoghl.com";
const PATH = "/tools/insurance-occupation-codes";
const { pageTitle, title, description, intro, popularCodes, body } = occupationCodesContent;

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
    "@type": "WebPage",
    name: title,
    description,
    url: `${SITE_URL}${PATH}`,
    inLanguage: "ar",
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

// كود مش موجود في الملف بيوقّع الـbuild بدل صف ناقص
function getPopularRows() {
  const data: OccupationCodesData = JSON.parse(readFileSync(join(process.cwd(), "public/data/occupation-codes.json"), "utf8"));
  return popularCodes.map((code) => {
    const item = data.items.find((x) => x.c === code);
    if (!item) throw new Error(`كود مش موجود في occupation-codes.json: ${code}`);
    return item;
  });
}

export default function InsuranceOccupationCodesPage() {
  const popularRows = getPopularRows();

  return (
    <article dir="rtl" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", boxSizing: "border-box", width: "100%" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 style={{ fontSize: 28, fontWeight: 900, color: "#14213D", margin: "0 0 12px", lineHeight: 1.5 }}>{title}</h1>
      <p style={{ color: "#4A5568", lineHeight: 1.9, margin: "0 0 20px", fontSize: 15.5 }}>{intro}</p>

      <OccupationCodeSearch />

      <section>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: "#14213D", margin: "32px 0 12px", lineHeight: 1.5 }}>أكواد أشهر المهن</h2>
        <div style={{ overflowX: "auto", width: 0, minWidth: "100%" }}>
          <table data-testid="popular-codes" style={{ width: "100%", borderCollapse: "collapse", fontSize: 15, color: "#1A202C" }}>
            <thead>
              <tr>
                <th style={headCellStyle}>الكود</th>
                <th style={headCellStyle}>المهنة</th>
              </tr>
            </thead>
            <tbody>
              {popularRows.map((r) => (
                <tr key={r.c}>
                  <td style={cellStyle}>{r.c}</td>
                  <td style={cellStyle}>{r.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div style={{ marginTop: 32 }}>
        <ArticleBody markdown={body} />
      </div>
    </article>
  );
}

// نفس شكل خانات جداول النماذج (components/HrTemplateBlocksView.tsx)
const cellStyle: React.CSSProperties = { border: "1px solid #14213D33", padding: "6px 8px", textAlign: "right", verticalAlign: "top" };
const headCellStyle: React.CSSProperties = { ...cellStyle, fontWeight: 700, background: "#F3F4F6" };
