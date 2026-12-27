import type { Metadata } from "next";
import Link from "next/link";
import { HR_TEMPLATES_INTRO, hrTemplates } from "@/content/hr-templates";
import ArticleBody from "@/lib/articleMarkdown";
import HrTemplateCard from "@/components/HrTemplateCard";
import { articleGridStyle } from "@/components/ArticleCard";
import ListSearch from "@/components/ListSearch";
import { listSearchText } from "@/lib/listSearch";
import TrackedDownloadLink from "@/components/TrackedDownloadLink";

const SITE_URL = "https://www.elshoghl.com";
const TITLE = "نماذج الموارد البشرية - الشغل";
const DESCRIPTION = "نماذج موارد بشرية جاهزة للنسخ والطباعة لأصحاب الأعمال في مصر، مع شرح ما يقوله قانون العمل رقم 14 لسنة 2025 عن كل نموذج.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/hr-templates" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/hr-templates",
    siteName: "الشغل",
    locale: "ar_EG",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: "نماذج الموارد البشرية", item: `${SITE_URL}/hr-templates` },
  ],
};

// كارت كشف المرتبات (ملفات الـExcel مكانها في /tools/salary-calculator) جوه شبكة النماذج نفسها عشان صندوق البحث
// يلاقيه (ListSearch بيفلتر أي عنصر عليه data-search جوه القايمة). نفس ألوان صندوق أكواد المهن (9cb556f) عشان
// يبان إنه أداة مش نموذج. الكلمات الزيادة في البحث (اكسيل، راتب، رواتب) مش مكتوبة في الوصف.
const SALARY_CARD_TITLE = "كشف المرتبات والحضور وحاسبة المرتب (Excel)";
const SALARY_CARD_DESCRIPTION =
  "ملف Excel لكشف مرتبات حتى 100 موظف يشمل الحضور اليومي والإضافي والغياب والجزاءات، ويحسب التأمينات والضريبة وصافي الأجر وتكلفة صاحب العمل، بالإضافة إلى حاسبة المرتب من الإجمالي إلى الصافي والعكس.";
// كارت تقويم التزامات الموارد البشرية 2027: تحميل مباشر للملف (public/tools)، وعداده في file_downloads/hr-calendar-2027
// (TrackedDownloadLink). الـdata-search على الـdiv لأن TrackedDownloadLink مش بيقبل attributes زيادة.
const HR_CALENDAR_CARD_TITLE = "تحميل تقويم التزامات الموارد البشرية 2027 (Excel)";
const HR_CALENDAR_CARD_DESCRIPTION =
  "ملف Excel بالتزامات أصحاب العمل ومواعيدها خلال عام 2027، يحدد البنود التي تنطبق على منشأتك حسب عدد العاملين، مع خانات للمسؤول والحالة وتنبيه بالبنود المتأخرة، وجدول بالأرقام المرجعية لعام 2027.";
const salaryCardStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  height: "100%",
  boxSizing: "border-box",
  padding: "14px 16px",
  background: "#F8F6F0",
  border: "1px solid #14213D1F",
  borderRadius: 10,
  color: "#14213D",
  lineHeight: 1.8,
  textDecoration: "none",
};

export default function HrTemplatesPage() {
  return (
    <div dir="rtl" style={{ maxWidth: 800, margin: "0 auto", padding: "40px 20px" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 style={{ fontSize: 26, fontWeight: 800, color: "#14213D", marginBottom: 8 }}>نماذج الموارد البشرية</h1>
      <div style={{ marginBottom: 24 }}>
        <ArticleBody markdown={HR_TEMPLATES_INTRO} />
      </div>

      {/* أداة أكواد المهن في التأمينات (/tools/insurance-occupation-codes): مكانها هنا وفي الفوتر بدل الـnavbar، لأن
          لينك زيادة في الـnavbar بيخليه يلف على سطرين عند 1024px. نفس شكل صندوق الأوصاف الوظيفية تحته. */}
      <div style={{ marginBottom: 12, padding: "14px 16px", background: "#F8F6F0", border: "1px solid #14213D1F", borderRadius: 10, color: "#14213D", lineHeight: 1.8 }}>
        عند تسجيل العاملين في التأمينات الاجتماعية، يمكنك البحث عن كود أي مهنة في المنظومة الجديدة من خلال{" "}
        <Link href="/tools/insurance-occupation-codes" style={{ color: "#14213D", fontWeight: 700 }}>أداة أكواد المهن في التأمينات</Link>.
      </div>

      {/* لينك الأوصاف الوظيفية الجاهزة: نفس شكل صندوق "قبل ما تقدّم" في صفحة الوظيفة (app/jobs/[id]/page.tsx) */}
      <div style={{ marginBottom: 20, padding: "14px 16px", background: "#F8F6F0", border: "1px solid #14213D1F", borderRadius: 10, color: "#14213D", lineHeight: 1.8 }}>
        تبحث عن وصف وظيفي مكتوب لوظيفة محددة؟ تصفح{" "}
        <Link href="/job-descriptions" style={{ color: "#14213D", fontWeight: 700 }}>نماذج الوصف الوظيفي الجاهزة</Link>{" "}
        للمحاسبين والمبيعات والموارد البشرية والمخازن.
      </div>

      <div style={{ marginBottom: 20, padding: "14px 16px", background: "#F8F6F0", border: "1px solid #14213D1F", borderRadius: 10, color: "#14213D", lineHeight: 1.8 }}>
        لمعرفة معنى مصطلح إنجليزي في الموارد البشرية، مثل KPI أو TNA، ابحث في{" "}
        <Link href="/hr-glossary" style={{ color: "#14213D", fontWeight: 700 }}>قاموس مصطلحات الموارد البشرية</Link>.
      </div>

      {hrTemplates.length === 0 ? (
        <p style={{ color: "#4A5568" }}>مفيش نماذج لسه.</p>
      ) : (
        <ListSearch
          placeholder="ابحث في النماذج، مثل: عقد عمل، إنذار"
          ariaLabel="ابحث في النماذج"
          emptyText="لا توجد نتائج. جرّب كلمة أخرى."
        >
          <div style={articleGridStyle}>
            <Link
              href="/tools/salary-calculator"
              data-search={listSearchText(SALARY_CARD_TITLE, SALARY_CARD_DESCRIPTION, "اكسيل راتب رواتب")}
              style={salaryCardStyle}
            >
              <h3 style={{ fontSize: 16, fontWeight: 800, color: "#14213D", margin: 0, lineHeight: 1.6 }}>{SALARY_CARD_TITLE}</h3>
              <p style={{ fontSize: 13.5, color: "#4A5568", lineHeight: 1.8, margin: 0 }}>{SALARY_CARD_DESCRIPTION}</p>
            </Link>
            <div data-search={listSearchText(HR_CALENDAR_CARD_TITLE, HR_CALENDAR_CARD_DESCRIPTION, "اكسيل تقويم مواعيد")}>
              <TrackedDownloadLink href="/tools/hr-calendar-2027.xlsx" style={salaryCardStyle}>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: "#14213D", margin: 0, lineHeight: 1.6 }}>{HR_CALENDAR_CARD_TITLE}</h3>
                <p style={{ fontSize: 13.5, color: "#4A5568", lineHeight: 1.8, margin: 0 }}>{HR_CALENDAR_CARD_DESCRIPTION}</p>
              </TrackedDownloadLink>
            </div>
            {hrTemplates.map((t) => (
              <HrTemplateCard key={t.slug} template={t} searchText={listSearchText(t.title, t.description)} bilingual={!!t.templateEn} />
            ))}
          </div>
        </ListSearch>
      )}
    </div>
  );
}
