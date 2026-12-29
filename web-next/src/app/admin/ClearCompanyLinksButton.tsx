"use client";

import { useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { adminActionErrorMessage } from "@/lib/adminEmployers";
import { adminClearCompanyLinks } from "@/lib/companyLinksActions";
import { dangerToolBtnStyle, toolBtnStyle } from "@/lib/jobCardStyles";

// زرار «مسح روابط الشركة» في سطر بلاغ الشركة (JobReportRow). التنفيذ على السيرفر (adminClearCompanyLinks)، والنتيجة بتظهر مكانه.
// البلاغ ممكن يتبعت من أي حد، فالاسم اللي فيه مش موثوق: التأكيد بيعرض الاسم الفعلي من employers/{uid} وقت الضغط على الزرار.
export default function ClearCompanyLinksButton({ uid, reportName }: { uid: string; reportName: string }) {
  const [step, setStep] = useState<"idle" | "loading" | "missing" | "confirm" | "busy">("idle");
  const [companyName, setCompanyName] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  async function askConfirm() {
    setStep("loading");
    setError("");
    try {
      // معرّف بشكل غلط (من بلاغ مزيف) = مفيش شركة
      const snap = /^[A-Za-z0-9_-]{1,128}$/.test(uid || "") ? await getDoc(doc(db, "employers", uid)) : null;
      if (!snap?.exists()) {
        setStep("missing");
        return;
      }
      setCompanyName(String(snap.data().companyName || "").trim());
      setStep("confirm");
    } catch (err) {
      console.error("[ClearCompanyLinksButton] employer read failed", err);
      setError("تعذّر تحميل بيانات الشركة. حاول مرة أخرى.");
      setStep("idle");
    }
  }

  async function clear() {
    setStep("busy");
    setError("");
    try {
      const { linksRemoved, websiteRejected } = await adminClearCompanyLinks(uid);
      setResult(linksRemoved || websiteRejected ? "تم مسح روابط الشركة." : "لا توجد روابط محفوظة لهذه الشركة.");
    } catch (err) {
      console.error("[ClearCompanyLinksButton] clear failed", err);
      setError(adminActionErrorMessage(err));
    }
    setStep("idle");
  }

  if (result) return <div role="status" style={{ fontSize: 13, color: "#2F6F4E", marginTop: 10 }}>{result}</div>;

  if (step === "missing") return <div role="status" style={{ fontSize: 13, color: "#B03A14", marginTop: 10 }}>لا توجد شركة بهذا المعرّف.</div>;

  return (
    <div style={{ marginTop: 10 }}>
      {step === "idle" || step === "loading" ? (
        <button type="button" onClick={askConfirm} disabled={step === "loading"} style={dangerToolBtnStyle}>
          {step === "loading" ? "جارٍ التحميل..." : "مسح روابط الشركة"}
        </button>
      ) : (
        <>
          <div style={{ fontSize: 13, color: "#14213D", marginBottom: 8, overflowWrap: "anywhere" }}>
            هل تريد مسح كل روابط شركة &quot;<bdi>{companyName || "بدون اسم"}</bdi>&quot; من صفحتها؟
          </div>
          {companyName !== (reportName || "").trim() && (
            <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: "#B03A14", marginBottom: 8 }}>
              تنبيه: الاسم في البلاغ مختلف عن اسم الشركة الفعلي.
            </div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={clear} disabled={step === "busy"} style={dangerToolBtnStyle}>
              {step === "busy" ? "جارٍ المسح..." : "تأكيد المسح"}
            </button>
            <button type="button" onClick={() => setStep("idle")} disabled={step === "busy"} style={toolBtnStyle}>
              إلغاء
            </button>
          </div>
        </>
      )}
      {error && <div role="alert" style={{ fontSize: 13, color: "#B03A14", marginTop: 8 }}>{error}</div>}
    </div>
  );
}
