"use client";

import { useState } from "react";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { hrTemplates } from "@/content/hr-templates";
import { jobDescriptions } from "@/content/job-descriptions";
import { fileIdFromHref } from "@/components/TrackedDownloadLink";

// قسم "استخدام نماذج HR" في لوحة الإدارة: أعداد التحميل/النسخ/الطباعة لكل نموذج ووصف وظيفي من template_usage
// (HrTemplateActions.tsx بيزوّدها): {slug} للنماذج وjd-{slug} للأوصاف الوظيفية، ونفس المعرّف + "-en" للنسخة الإنجليزية.
// الـcollection كلها بتتقرا مرة واحدة، فمستندات -en من غير قراءات زيادة. بيتحمّل بزرار "عرض" بس، زي باقي الأقسام
// التقيلة. الأسماء من hrTemplates وjobDescriptions، واللي مالهاش مستند بتظهر بأصفار، واللي مالهاش templateEn بتظهر
// "—" في أعمدة الإنجليزية، والترتيب بالإجمالي الكلي (عربي + إنجليزي) من الأكبر للأصغر.
// تحت الجدول: أعداد حاسبة المرتب من tool_usage/salary-calculator (SalaryCalculator.tsx) بنفس زرار "عرض"،
// وأصفار لو المستند لسه مش موجود. قراءتها مستقلة: لو فشلت الجدول بيظهر عادي والكارت بيكتب "تعذر التحميل" بس.
// وتحت الكارت: جدول "تحميل الملفات" من file_downloads/{fileId} (TrackedDownloadLink.tsx). الاسم هو label الملف في
// extraDownloads لو مستخدم في أي نموذج، وإلا الـid. ملفات extraDownloads اللي مالهاش مستند بتظهر بصفر. قراءته مستقلة برضه.
type Usage = { download: number; copy: number; print: number; total: number };
type Row = { id: string; title: string; ar: Usage; en: Usage | null; total: number };
type CalcUsage = { grossToNet: number; netToGross: number; excelDownload: number };
type FileRow = { id: string; name: string; count: number };

// ملفات الأدوات اللي مش جوه نموذج (زي كشف المرتبات في صفحة حاسبة المرتب): fileId → اسم ثابت
const toolFileLabels: [string, string][] = [
  ["payroll-attendance", "كشف المرتبات والحضور"],
  ["hr-calendar-2027", "تقويم التزامات الموارد البشرية 2027"],
  ["employee-files-tracker", "متابعة ملفات العاملين"],
];

// fileId → label لكل ملف في extraDownloads في كل النماذج، وملفات الأدوات اللي فوق
const extraDownloadLabels = new Map([
  ...hrTemplates.flatMap((t) => (t.extraDownloads || []).map((d) => [fileIdFromHref(d.href), d.label] as const)),
  ...toolFileLabels,
]);

const num = (v: unknown) => (typeof v === "number" ? v : 0);

// نفس معرّفات template_usage اللي صفحات /hr-templates و/job-descriptions بتبعتها لـHrTemplateActions
const usageItems = [
  ...hrTemplates.map((t) => ({ id: t.slug, title: t.title, hasEn: !!t.templateEn })),
  ...jobDescriptions.map((d) => ({ id: `jd-${d.slug}`, title: d.title, hasEn: !!d.templateEn })),
];

function toUsage(data: Record<string, unknown> = {}): Usage {
  const download = num(data.download), copy = num(data.copy), print = num(data.print);
  return { download, copy, print, total: download + copy + print };
}

const percent = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : "—");

export default function HrTemplateUsageAdminSection() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [calc, setCalc] = useState<CalcUsage | "error" | null>(null);
  const [files, setFiles] = useState<FileRow[] | "error" | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function load() {
    setState("loading");
    try {
      const [snap, calcResult, filesResult] = await Promise.all([
        getDocs(collection(db, "template_usage")),
        getDoc(doc(db, "tool_usage", "salary-calculator")).then(
          (calcSnap): CalcUsage => {
            const c = calcSnap.exists() ? calcSnap.data() : {};
            return { grossToNet: num(c.grossToNet), netToGross: num(c.netToGross), excelDownload: num(c.excelDownload) };
          },
          (err): "error" => {
            console.error("[HrTemplateUsageAdminSection] فشل تحميل tool_usage", err);
            return "error";
          }
        ),
        getDocs(collection(db, "file_downloads")).then(
          (filesSnap): FileRow[] => {
            const counts = new Map<string, number>([...extraDownloadLabels.keys()].map((id) => [id, 0]));
            filesSnap.docs.forEach((d) => counts.set(d.id, num(d.data().count)));
            return [...counts]
              .map(([id, count]) => ({ id, name: extraDownloadLabels.get(id) || id, count }))
              .sort((a, b) => b.count - a.count);
          },
          (err): "error" => {
            console.error("[HrTemplateUsageAdminSection] فشل تحميل file_downloads", err);
            return "error";
          }
        ),
      ]);
      const usage = new Map(snap.docs.map((d) => [d.id, d.data()]));
      const result = usageItems
        .map(({ id, title, hasEn }): Row => {
          const ar = toUsage(usage.get(id));
          const en = hasEn ? toUsage(usage.get(`${id}-en`)) : null;
          return { id, title, ar, en, total: ar.total + (en?.total ?? 0) };
        })
        .sort((a, b) => b.total - a.total);
      setRows(result);
      setCalc(calcResult);
      setFiles(filesResult);
      setState("idle");
    } catch (err) {
      console.error("[HrTemplateUsageAdminSection] فشل تحميل template_usage", err);
      setState("error");
    }
  }

  // سطر الملخص: النماذج والأوصاف اللي ليها نسخة إنجليزية بس
  const bilingual = (rows || []).filter((r) => r.en);
  const bilingualAr = bilingual.reduce((sum, r) => sum + r.ar.total, 0);
  const bilingualEn = bilingual.reduce((sum, r) => sum + (r.en?.total ?? 0), 0);

  return (
    <div style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>استخدام نماذج HR</h2>
      <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 12px" }}>
        عدد مرات تحميل Word والنسخ والطباعة لكل نموذج ووصف وظيفي، بالنسختين العربية والإنجليزية (أعداد فقط، دون أي بيانات عن الزائر)
      </p>
      {!rows &&
        (state === "loading" ? (
          <div style={{ fontSize: 12, color: "#4A5568", marginTop: 6 }}>جاري التحميل...</div>
        ) : (
          <button type="button" onClick={load} style={showBtnStyle}>
            {state === "error" ? "تعذر التحميل — إعادة المحاولة" : "عرض"}
          </button>
        ))}
      {rows && (
        <p style={{ fontSize: 13, margin: "0 0 10px" }}>
          إجمالي استخدام النماذج ثنائية اللغة ({bilingual.length}): العربية <b>{bilingualAr}</b>، الإنجليزية <b>{bilingualEn}</b>، نسبة
          الإنجليزية <b>{percent(bilingualEn, bilingualAr + bilingualEn)}</b>
        </p>
      )}
      {rows && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th rowSpan={2} style={thStyle}>النموذج</th>
                <th colSpan={4} style={{ ...thStyle, ...groupStartStyle, textAlign: "center" }}>العربية</th>
                <th colSpan={4} style={{ ...thStyle, ...groupStartStyle, textAlign: "center" }}>الإنجليزية</th>
                <th rowSpan={2} style={{ ...thStyle, ...groupStartStyle }}>الإجمالي الكلي</th>
                <th rowSpan={2} style={thStyle}>نسبة الإنجليزية</th>
              </tr>
              <tr>
                {["ar", "en"].flatMap((lang) =>
                  ["التحميل", "النسخ", "الطباعة", "الإجمالي"].map((h, i) => (
                    <th key={`${lang}-${h}`} style={i === 0 ? { ...thStyle, ...groupStartStyle } : thStyle}>{h}</th>
                  ))
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={tdStyle}>{r.title}</td>
                  <UsageCells usage={r.ar} />
                  <UsageCells usage={r.en} />
                  <td style={{ ...tdStyle, ...groupStartStyle, fontWeight: 700 }}>{r.total}</td>
                  <td style={tdStyle}>{r.en ? percent(r.en.total, r.total) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {calc && (
        <div style={calcCardStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>حاسبة المرتب</div>
          {calc === "error" ? (
            <div style={{ color: "#4A5568" }}>تعذر التحميل</div>
          ) : (
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <span>من الإجمالي للصافي: <b>{calc.grossToNet}</b></span>
              <span>من الصافي للإجمالي: <b>{calc.netToGross}</b></span>
              <span>تحميل Excel: <b>{calc.excelDownload}</b></span>
            </div>
          )}
        </div>
      )}
      {files && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>تحميل الملفات</div>
          {files === "error" ? (
            <div style={{ fontSize: 12.5, color: "#4A5568" }}>تعذر التحميل</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    {["الملف", "عدد التحميلات"].map((h) => (
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => (
                    <tr key={f.id}>
                      <td style={tdStyle}>{f.name}</td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>{f.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// خانات لغة واحدة، أو "—" لو مفيش نسخة باللغة دي
function UsageCells({ usage }: { usage: Usage | null }) {
  return (
    <>
      <td style={{ ...tdStyle, ...groupStartStyle }}>{usage ? usage.download : "—"}</td>
      <td style={tdStyle}>{usage ? usage.copy : "—"}</td>
      <td style={tdStyle}>{usage ? usage.print : "—"}</td>
      <td style={{ ...tdStyle, fontWeight: 700 }}>{usage ? usage.total : "—"}</td>
    </>
  );
}

// نفس شكل زرار "عرض" (OnDemandButton في admin/page.tsx)
const showBtnStyle: React.CSSProperties = {
  marginTop: 6,
  padding: "4px 12px",
  fontSize: 12,
  border: "1px solid #14213D",
  background: "transparent",
  borderRadius: 6,
  cursor: "pointer",
};
const thStyle: React.CSSProperties = { textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #14213D33", whiteSpace: "nowrap" };
const tdStyle: React.CSSProperties = { padding: "6px 8px", borderBottom: "1px solid #14213D14" };
// خط فاصل قبل كل مجموعة أعمدة (العربية / الإنجليزية / الإجمالي الكلي)
const groupStartStyle: React.CSSProperties = { borderInlineStart: "1px solid #14213D33" };
const calcCardStyle: React.CSSProperties = {
  marginTop: 12,
  padding: "10px 12px",
  border: "1px solid #14213D22",
  borderRadius: 8,
  background: "#F8F6F0",
  fontSize: 12.5,
};
