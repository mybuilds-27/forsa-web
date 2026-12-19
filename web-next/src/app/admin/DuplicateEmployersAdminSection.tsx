"use client";

import { useState } from "react";
import {
  adminActionErrorMessage,
  adminLinkEmployers,
  adminListDuplicateEmployers,
  type DuplicateEmployerGroup,
  type DuplicateEmployersResult,
} from "@/lib/adminEmployers";

// قسم "حسابات مشتبه فيها" في تاب أصحاب الأعمال: مجموعات حسابات بتشترك في رقم تليفون أو دومين بريد شركة
// أو اسم شركة (adminListDuplicateEmployers في functions/index.js). الدالة ما بترجّعش أي تليفون ولا إيميل.
// كل مجموعة عليها شارة الربط (companyKey لكل حساب)، وزرار «اربط كشركة واحدة» (adminLinkEmployers) بتأكيد واختيار
// الحساب الرئيسي. الحظر لسه من قايمة أصحاب الأعمال (فردي أو من «تفاصيل الشركة»).

// all = كل الحسابات على نفس الشركة؛ some = بعضها مرتبط (بشركة واحدة منهم أو بشركة تانية)؛ none = مفيش ربط
function groupLinkState(g: DuplicateEmployerGroup): "all" | "some" | "none" {
  const keys = new Set(g.accounts.map((a) => a.companyKey));
  if (keys.size === 1) return "all";
  return g.accounts.some((a) => a.companyKey !== a.employerId) ? "some" : "none";
}

// الحساب الرئيسي الافتراضي: لو فيه حساب في المجموعة هو بالفعل رئيسي لحسابات تانية فيها، هو (وإلا السيرفر هيرفض
// الربط لأن الحسابات دي مرتبطة بشركته)؛ وإلا أول حساب ظاهر — الدالة مش بترجّع تاريخ إنشاء الحساب
function defaultPrimary(g: DuplicateEmployerGroup): string {
  const ids = new Set(g.accounts.map((a) => a.employerId));
  const existing = g.accounts.find((a) => a.companyKey !== a.employerId && ids.has(a.companyKey));
  return existing ? existing.companyKey : g.accounts[0].employerId;
}
export default function DuplicateEmployersAdminSection() {
  const [data, setData] = useState<DuplicateEmployersResult | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  // مجموعة واحدة بس مفتوح فيها تأكيد الربط في نفس الوقت (مفتاحها = معرّفات الحسابات)
  const [linking, setLinking] = useState<{ groupKey: string; primaryUid: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessages, setLinkMessages] = useState<Record<string, { ok: boolean; text: string }>>({});

  async function linkGroup(groupKey: string, g: DuplicateEmployerGroup, primaryUid: string) {
    if (linkBusy) return;
    setLinkBusy(true);
    setLinkMessages((m) => {
      const next = { ...m };
      delete next[groupKey];
      return next;
    });
    try {
      const memberUids = g.accounts.map((a) => a.employerId).filter((id) => id !== primaryUid);
      const res = await adminLinkEmployers(primaryUid, memberUids);
      // تحديث المجموعة من نتيجة الربط: كل حساب في الشركة بقى companyKey بتاعه = الرئيسي
      const linked = new Set(res.members.map((m) => m.employerId));
      setData((d) =>
        d
          ? {
              ...d,
              groups: d.groups.map((x) =>
                groupKeyOf(x) === groupKey
                  ? { ...x, accounts: x.accounts.map((a) => (linked.has(a.employerId) ? { ...a, companyKey: res.companyKey } : a)) }
                  : x
              ),
            }
          : d
      );
      setLinking(null);
      setLinkMessages((m) => ({
        ...m,
        [groupKey]: {
          ok: true,
          text:
            `تم ربط الحسابات كشركة واحدة (${res.memberCount} حساب).` +
            (res.membersBanned > 0 ? ` الشركة محظورة، فتم حظر ${res.membersBanned} حساب جديد معها.` : ""),
        },
      }));
    } catch (err) {
      console.error("adminLinkEmployers failed", err);
      setLinkMessages((m) => ({ ...m, [groupKey]: { ok: false, text: adminActionErrorMessage(err) } }));
    } finally {
      setLinkBusy(false);
    }
  }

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
          {data.groups.map((g, i) => {
            const groupKey = groupKeyOf(g);
            const linkState = groupLinkState(g);
            const open = linking?.groupKey === groupKey;
            const msg = linkMessages[groupKey];
            return (
            <div key={groupKey} style={groupStyle(g.nameOnly)}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}>مجموعة {i + 1}</strong>
                {g.matches.map((m) => (
                  <span key={m} style={tagStyle(g.nameOnly)}>{m}</span>
                ))}
                <span style={{ fontSize: 12, color: "#4A5568" }}>
                  {g.accountCount} حسابات · وظائف هذا الشهر: {g.jobsThisMonth} · الإجمالي: {g.totalJobs}
                </span>
                {linkState === "all" && <span style={linkedBadgeStyle}>مرتبطة كشركة واحدة</span>}
                {linkState === "some" && <span style={partialBadgeStyle}>بعض الحسابات مرتبطة</span>}
                {linkState !== "all" && !open && (
                  <button
                    type="button"
                    disabled={linkBusy}
                    onClick={() => setLinking({ groupKey, primaryUid: defaultPrimary(g) })}
                    style={{ ...showBtnStyle, marginTop: 0 }}
                  >
                    اربط كشركة واحدة
                  </button>
                )}
              </div>
              {open && linking && (
                <div style={{ margin: "0 0 10px", border: "1px solid #14213D33", borderRadius: 8, padding: 10, background: "#fff" }}>
                  <div style={{ fontSize: 12.5, color: "#14213D", lineHeight: 1.8, marginBottom: 6 }}>
                    سيتم ربط الحسابات التالية كشركة واحدة تشترك في حد وظائف شهري واحد. اختر الحساب الرئيسي للشركة:
                  </div>
                  {g.accounts.map((a) => (
                    <label key={a.employerId} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, padding: "3px 0", cursor: "pointer" }}>
                      <input
                        type="radio"
                        name={`primary-${groupKey}`}
                        checked={linking.primaryUid === a.employerId}
                        disabled={linkBusy}
                        onChange={() => setLinking({ groupKey, primaryUid: a.employerId })}
                      />
                      {a.companyName || "بدون اسم"} · {a.plan === "premium" ? "مدفوعة" : "مجانية"}
                    </label>
                  ))}
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      disabled={linkBusy}
                      onClick={() => void linkGroup(groupKey, g, linking.primaryUid)}
                      style={{ ...showBtnStyle, marginTop: 0, background: "#14213D", color: "#fff" }}
                    >
                      {linkBusy ? "جارٍ الربط..." : "تأكيد الربط"}
                    </button>
                    <button type="button" disabled={linkBusy} onClick={() => setLinking(null)} style={{ ...showBtnStyle, marginTop: 0 }}>
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
              {msg && <div style={{ fontSize: 12.5, marginBottom: 8, color: msg.ok ? "#2F6F4E" : "#B03A14" }}>{msg.text}</div>}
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
            );
          })}
        </>
      )}
    </div>
  );
}

function groupKeyOf(g: DuplicateEmployerGroup): string {
  return g.accounts.map((a) => a.employerId).join("|");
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
const linkedBadgeStyle: React.CSSProperties = { fontSize: 11.5, padding: "2px 8px", borderRadius: 999, background: "rgba(47,111,78,0.12)", color: "#2F6F4E", fontWeight: 700 };
const partialBadgeStyle: React.CSSProperties = { fontSize: 11.5, padding: "2px 8px", borderRadius: 999, background: "rgba(138,87,13,0.12)", color: "#8A570D", fontWeight: 700 };
