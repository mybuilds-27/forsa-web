"use client";

import { useState } from "react";
import { adminActionErrorMessage, adminListDuplicateEmployers, type DuplicateEmployersResult } from "@/lib/adminEmployers";

// قسم "حسابات مشتبه فيها" في تاب أصحاب الأعمال: مجموعات حسابات بتشترك في رقم تليفون أو دومين بريد شركة
// أو اسم شركة (adminListDuplicateEmployers في functions/index.js). عرض بس — مفيش ربط ولا حظر من هنا،
// والحظر لسه من قايمة أصحاب الأعمال. الدالة ما بترجّعش أي تليفون ولا إيميل.
export default function DuplicateEmployersAdminSection() {
  const [data, setData] = useState<DuplicateEmployersResult | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  async function load() {
    setState("loading");
    setError("");
    try {
      setData(await adminListDuplicateEmployers());
      setState("idle");
    } catch (err) {
      console.error("adminListDuplicateEmployers failed", err);
      setError(adminActionErrorMessage(err));
      setState("error");
    }
  }

  const strong = data ? data.groups.filter((g) => !g.nameOnly).length : 0;

  return (
    <div style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>حسابات مشتبه فيها</h2>
      <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 12px" }}>
        حسابات أصحاب أعمال تشترك في رقم الدخول أو رقم التواصل أو دومين بريد الشركة أو اسم الشركة. التطابق في الاسم فقط مؤشر أضعف.
      </p>
      {!data &&
        (state === "loading" ? (
          <div style={{ fontSize: 12, color: "#4A5568", marginTop: 6 }}>جارٍ التحميل...</div>
        ) : (
          <>
            <button type="button" onClick={load} style={showBtnStyle}>
              {state === "error" ? "تعذر التحميل، إعادة المحاولة" : "عرض"}
            </button>
            {error && <div style={{ fontSize: 12, color: "#B03A14", marginTop: 6 }}>{error}</div>}
          </>
        ))}
      {data && (
        <>
          <div style={{ fontSize: 12.5, color: "#4A5568", marginBottom: 10 }}>
            {data.groups.length === 0
              ? `لا توجد حسابات مشتبه فيها بين ${data.employersScanned} حساب.`
              : `${data.groups.length} مجموعة (${strong} بتطابق في رقم أو دومين، ${data.groups.length - strong} بالاسم فقط) من بين ${data.employersScanned} حساب. وظائف هذا الشهر بتوقيت القاهرة.`}
          </div>
          {data.groups.map((g, i) => (
            <div key={g.accounts.map((a) => a.employerId).join("|")} style={groupStyle(g.nameOnly)}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}>مجموعة {i + 1}</strong>
                {g.matches.map((m) => (
                  <span key={m} style={tagStyle(g.nameOnly)}>{m}</span>
                ))}
                <span style={{ fontSize: 12, color: "#4A5568" }}>
                  {g.accountCount} حسابات · وظائف هذا الشهر: {g.jobsThisMonth} · الإجمالي: {g.totalJobs}
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr>
                      {["اسم الشركة", "الباقة", "وظائف هذا الشهر", "إجمالي الوظائف"].map((h) => (
                        <th key={h} style={thStyle}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.accounts.map((a) => (
                      <tr key={a.employerId}>
                        <td style={tdStyle}>{a.companyName || "بدون اسم"}</td>
                        <td style={tdStyle}>{a.plan === "premium" ? "مدفوعة" : "مجانية"}</td>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{a.jobsThisMonth}</td>
                        <td style={tdStyle}>{a.totalJobs}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// نفس شكل زرار "عرض" في باقي الأقسام التقيلة (HrTemplateUsageAdminSection.tsx)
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
function groupStyle(nameOnly: boolean): React.CSSProperties {
  return { marginBottom: 10, padding: "10px 12px", border: `1px solid ${nameOnly ? "#14213D22" : "#B03A1455"}`, borderRadius: 8, background: nameOnly ? "#fff" : "#F8F6F0" };
}
function tagStyle(nameOnly: boolean): React.CSSProperties {
  return { fontSize: 11.5, padding: "2px 8px", borderRadius: 999, background: nameOnly ? "#F0EDE3" : "rgba(176,58,20,0.12)", color: nameOnly ? "#4A5568" : "#B03A14", fontWeight: 700 };
}
