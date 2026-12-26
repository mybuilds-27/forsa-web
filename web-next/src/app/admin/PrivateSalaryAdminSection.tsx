"use client";

import { useState } from "react";
import { adminActionErrorMessage } from "@/lib/adminEmployers";
import { adminMigratePrivateSalary, type PrivateSalaryRequest, type PrivateSalaryResult } from "@/lib/adminPrivateSalary";
import { dangerToolBtnStyle, toolBtnStyle } from "@/lib/jobCardStyles";

// قسم مؤقت تحت تاب «حذف حساب باحث»: نقل الراتب المتوقع المخفي من الملفات العامة لبيانات الباحث الخاصة. بيتمسح مع دالة
// adminMigratePrivateSalary بعد ما النقل يخلص.
type PendingAction = "apply" | "rollback";

const CONFIRM: Record<PendingAction, { text: string; button: string; request: PrivateSalaryRequest }> = {
  apply: {
    text: "سيُنقل كل راتب اختار صاحبه إخفاءه من الملف العام إلى بياناته الخاصة، فلا يمكن لأصحاب العمل قراءته.",
    button: "تأكيد النقل",
    request: { mode: "apply" },
  },
  rollback: {
    text: "ستعود الرواتب المخفية إلى الملفات العامة، ويمكن لأصحاب العمل قراءتها من بيانات الصفحة مرة أخرى.",
    button: "تأكيد التراجع",
    request: { mode: "rollback", apply: true },
  },
};

export default function PrivateSalaryAdminSection() {
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [result, setResult] = useState<PrivateSalaryResult | null>(null);
  const [error, setError] = useState("");

  async function run(request: PrivateSalaryRequest, confirmNext: PendingAction | null = null) {
    setRunning(true);
    setPending(null);
    setResult(null);
    setError("");
    try {
      setResult(await adminMigratePrivateSalary(request));
      setPending(confirmNext);
    } catch (err) {
      setError(adminActionErrorMessage(err));
    }
    setRunning(false);
  }

  function askApply() {
    setResult(null);
    setError("");
    setPending("apply");
  }

  return (
    <section style={{ marginTop: 32, borderTop: "1px solid #14213D22", paddingTop: 20 }}>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>نقل الرواتب المخفية (أداة مؤقتة)</h2>
      <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 12px", lineHeight: 1.8 }}>
        ابدأ بالفحص، ثم النقل، ثم التحقق. الفحص والتحقق لا يغيّران أي بيانات، والنتائج أعداد فقط.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => run({ mode: "dry" })} disabled={running} style={toolBtnStyle}>فحص بدون تغيير</button>
        <button type="button" onClick={askApply} disabled={running} style={toolBtnStyle}>نقل الرواتب المخفية</button>
        <button type="button" onClick={() => run({ mode: "verify" })} disabled={running} style={toolBtnStyle}>التحقق بعد النقل</button>
        {/* التراجع بيعرض الأعداد الأول، والتأكيد تحتها */}
        <button type="button" onClick={() => run({ mode: "rollback", apply: false }, "rollback")} disabled={running} style={dangerToolBtnStyle}>
          التراجع عن النقل
        </button>
      </div>

      {running && <div role="status" style={{ ...messageStyle, color: "#4A5568" }}>جارٍ التنفيذ، لا تغلق الصفحة...</div>}
      {error && <div role="alert" style={{ ...messageStyle, color: "#B03A14" }}>{error}</div>}
      {result && <div role="status" style={{ ...messageStyle, color: "#14213D" }}>{resultText(result)}</div>}

      {pending && !running && (
        <div style={{ marginTop: 12, border: "1px solid #B03A1440", borderRadius: 8, padding: 12, background: "#fff" }}>
          <p style={{ fontSize: 13, color: "#14213D", margin: "0 0 10px", lineHeight: 1.8 }}>{CONFIRM[pending].text}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => run(CONFIRM[pending].request)} style={{ ...dangerToolBtnStyle, fontWeight: 700 }}>
              {CONFIRM[pending].button}
            </button>
            <button type="button" onClick={() => setPending(null)} style={toolBtnStyle}>إلغاء</button>
          </div>
        </div>
      )}
    </section>
  );
}

function resultText(r: PrivateSalaryResult): string {
  const checked = `الملفات التي فُحصت: ${r.checked}`;
  if (r.mode === "verify") {
    return `${checked} — رواتب مخفية ما زالت في الملفات العامة: ${r.remaining}${r.remaining === 0 ? " (اكتمل النقل)" : ""}`;
  }
  if (r.mode === "rollback") {
    return `${checked} — ${r.applied ? "أُعيدت إلى الملفات العامة" : "ستعود إلى الملفات العامة"}: ${r.toRestore} — بدون تغيير: ${r.nothing}`;
  }
  return `${checked} — ${r.applied ? "نُقلت" : "تحتاج إلى النقل"}: ${r.toMove} — منقولة من قبل: ${r.alreadyDone} — لا تحتاج إلى نقل: ${r.nothing}`;
}

const messageStyle: React.CSSProperties = { fontSize: 13, marginTop: 12, lineHeight: 1.8 };
