import Link from "next/link";
import { formatArticleDate } from "@/content/articles";
import type { HrTemplate } from "@/content/hr-templates/types";
import { BilingualTag } from "@/components/BilingualTemplateNav";

// كارت نموذج (قايمة /hr-templates، ونماذج أخرى، ونماذج ذات صلة في صفحة المقال) — نفس شكل ArticleCard،
// والشبكة نفسها articleGridStyle.
// basePath (اختياري): قسم الكارت، والافتراضي /hr-templates. الأوصاف الوظيفية بتبعت /job-descriptions بنفس الكارت.
// searchText (اختياري): نص مطبّع بيتحط في data-search لصندوق البحث فوق القايمة (components/ListSearch.tsx).
// bilingual (اختياري): تاج "عربي + English" جنب التاريخ — صفحات القوايم بس بتبعته للنماذج اللي فيها templateEn.
export default function HrTemplateCard({
  template,
  basePath = "/hr-templates",
  searchText,
  bilingual = false,
}: {
  template: Pick<HrTemplate, "slug" | "title" | "description" | "date">;
  basePath?: string;
  searchText?: string;
  bilingual?: boolean;
}) {
  return (
    <Link
      href={`${basePath}/${template.slug}`}
      data-search={searchText}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        height: "100%",
        boxSizing: "border-box",
        border: "1px solid #14213D22",
        borderRadius: 10,
        padding: 16,
        textDecoration: "none",
        background: "#fff",
      }}
    >
      <h3 style={{ fontSize: 16, fontWeight: 800, color: "#14213D", margin: 0, lineHeight: 1.6 }}>{template.title}</h3>
      <p style={{ fontSize: 13.5, color: "#4A5568", lineHeight: 1.8, margin: 0 }}>{template.description}</p>
      {bilingual ? (
        <div style={{ marginTop: "auto", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <time dateTime={template.date} style={{ fontSize: 12, color: "#4A5568" }}>
            {formatArticleDate(template.date)}
          </time>
          <BilingualTag />
        </div>
      ) : (
        <time dateTime={template.date} style={{ fontSize: 12, color: "#4A5568", marginTop: "auto" }}>
          {formatArticleDate(template.date)}
        </time>
      )}
    </Link>
  );
}
