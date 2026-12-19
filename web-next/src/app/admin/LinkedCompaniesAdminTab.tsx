"use client";

import { Fragment, useEffect, useState } from "react";
import { adminActionErrorMessage, adminListCompanies, type CompaniesListResult, type CompanySummary } from "@/lib/adminEmployers";
import { toolBtnStyle } from "@/lib/jobCardStyles";
import CompanyDetailsPanel, { companyPlanLabel, companyPrimaryName } from "./CompanyDetailsPanel";

// تاب «الشركات المرتبطة»: سجلات companies (adminListCompanies في functions/companyAdmin.js) — حسابات مرتبطة،
// وكالات، حد مخصص، حظر شركة. الضغط على صف بيفتح نفس تفاصيل وإجراءات «تفاصيل الشركة» في كارت صاحب العمل.
// مختلف عن عنصر "companies" في الإحصائيات (الشركات الظاهرة للعامة). من غير تليفونات ولا إيميلات.
export default function LinkedCompaniesAdminTab() {
  const [data, setData] = useState<CompaniesListResult | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "error">("loading");
  const [error, setError] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  // الـstate بيتغيّر جوه الـpromise بس (الـeffect بيناديها من غير setState متزامن)
  function fetchList() {
    return adminListCompanies().then(
      (res) => {
        setData(res);
        setState("idle");
      },
      (err) => {
        console.error("adminListCompanies failed", err);
        setError(adminActionErrorMessage(err));
        setState("error");
      }
    );
  }

  function load() {
    setState("loading");
    setError("");
    void fetchList();
  }

  useEffect(() => {
    void fetchList();
  }, []);

  // تحديث صف بعد إجراء من التفاصيل. فك ربط ممكن يغيّر الشركة نفسها، فبنعيد تحميل القايمة كلها في الحالة دي.
  function patchCompany(companyKey: string, summary: CompanySummary) {
    setData((d) => (d ? { ...d, companies: d.companies.map((c) => (c.companyKey === companyKey ? summary : c)) } : d));
  }

  return (
    <div>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>الشركات المرتبطة</h2>
      <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 12px" }}>
        الشركات التي لها سجل شركة: حسابات مرتبطة تشترك في حد وظائف شهري واحد، أو وكالة توظيف، أو حد مخصص، أو حظر على مستوى الشركة.
        الاستخدام محسوب لهذا الشهر بتوقيت القاهرة.
      </p>
      <div style={{ marginBottom: 12 }}>
        <button type="button" disabled={state === "loading"} onClick={load} style={toolBtnStyle}>
          {state === "loading" ? "جارٍ التحميل..." : "تحديث"}
        </button>
      </div>
      {state === "error" && <div style={{ fontSize: 13, color: "#B03A14", marginBottom: 10 }}>{error}</div>}
      {data && (
        <>
          <div style={{ fontSize: 12.5, color: "#4A5568", marginBottom: 10 }}>
            {data.companies.length === 0
              ? "لا توجد شركات مرتبطة بعد."
              : `${data.counts.companies} شركة · ${data.counts.employerCompanyLinks} حساب مرتبط.`}
            {data.truncated ? ` يتم عرض أول ${data.companies.length} شركة فقط.` : ""}
          </div>
          {data.companies.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    {["الحساب الرئيسي", "عدد الحسابات", "الباقة", "وكالة", "الحد الشهري", "المستخدم هذا الشهر", "محظورة"].map((h) => (
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.companies.map((c) => {
                    const open = openKey === c.companyKey;
                    return (
                      <Fragment key={c.companyKey}>
                        <tr
                          onClick={() => setOpenKey(open ? null : c.companyKey)}
                          style={{ cursor: "pointer", background: open ? "#F8F6F0" : c.banned ? "#FBF3F0" : undefined }}
                          aria-expanded={open}
                        >
                          <td style={{ ...tdStyle, fontWeight: 700 }}>{companyPrimaryName(c)}</td>
                          <td style={tdStyle}>{c.memberCount}</td>
                          <td style={tdStyle}>{companyPlanLabel(c)}</td>
                          <td style={tdStyle}>{c.agency ? "نعم" : "لا"}</td>
                          <td style={tdStyle}>
                            {c.limit}
                            {c.monthlyJobsOverride !== null ? " (مخصص)" : ""}
                          </td>
                          <td style={tdStyle}>{c.usedThisMonth}</td>
                          <td style={{ ...tdStyle, color: c.banned ? "#B03A14" : undefined, fontWeight: c.banned ? 700 : undefined }}>
                            {c.banned ? "نعم" : "لا"}
                          </td>
                        </tr>
                        {open && (
                          <tr>
                            <td colSpan={7} style={{ padding: "0 8px 10px", borderBottom: "1px solid #14213D14" }}>
                              <CompanyDetailsPanel
                                uid={c.companyKey}
                                initial={c}
                                onEvent={(event) => {
                                  if (event.kind === "unlink") load();
                                  else patchCompany(c.companyKey, event.summary);
                                }}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const thStyle: React.CSSProperties = { textAlign: "right", padding: "6px 8px", borderBottom: "1px solid #14213D33", whiteSpace: "nowrap" };
const tdStyle: React.CSSProperties = { padding: "6px 8px", borderBottom: "1px solid #14213D14" };
