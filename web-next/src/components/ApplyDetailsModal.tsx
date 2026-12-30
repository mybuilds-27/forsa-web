"use client";

import { useState } from "react";
import { auth } from "@/lib/firebase";
import { GOVERNORATES, SPECIALIZATION_OPTIONS } from "@/lib/constants";
import { applyDetailsError, saveApplyDetails, type ApplyDetailKey } from "@/lib/applyProfile";
import { friendlyErrorMessage } from "@/lib/errorMessages";
import { markProfileNudgeSeenToday } from "@/lib/profileNudge";
import ProfileVisibilityNotice from "./ProfileVisibilityNotice";

type Props = {
  missing: ApplyDetailKey[];
  // الباحث ظاهر في البحث عن كوادر بالفعل: مفيش داعي نسأله تاني
  alreadyShared: boolean;
  onClose: () => void;
  onSaved?: () => void;
};

const labelStyle: React.CSSProperties = { display: "block", marginBottom: 4, fontSize: 13.5, fontWeight: 600 };
const fieldStyle: React.CSSProperties = { marginBottom: 12 };

// بيظهر بعد تقديم ناجح (ApplyButton.tsx وJobsTab.tsx) لو فيه خانة من الأربعة ناقصة. التقديم خلص قبل ما يتعرض،
// و"بعدين" بيمنعه لباقي اليوم زي PostApplyProfileNudge (نفس المفتاح في lib/profileNudge.ts).
export default function ApplyDetailsModal({ missing, alreadyShared, onClose, onSaved }: Props) {
  const [governorate, setGovernorate] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [specSelect, setSpecSelect] = useState("");
  const [specOther, setSpecOther] = useState("");
  const [years, setYears] = useState("");
  const [share, setShare] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ key?: ApplyDetailKey; message: string } | null>(null);

  function handleLater() {
    if (saving) return;
    markProfileNudgeSeenToday();
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    const values = { governorate, jobTitle, specialization: specSelect === "other" ? specOther : specSelect, yearsOfExperience: years };
    const problem = applyDetailsError(missing, values);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      await saveApplyDetails(user.uid, missing, values, share);
    } catch (err) {
      console.error("[ApplyDetailsModal] فشل حفظ بيانات البروفايل", err);
      setError({ message: friendlyErrorMessage(err) });
      setSaving(false);
      return;
    }
    markProfileNudgeSeenToday();
    onSaved?.();
    onClose();
  }

  const inputStyle = (key: ApplyDetailKey): React.CSSProperties => ({
    width: "100%",
    padding: 9,
    border: `1px solid ${error?.key === key ? "#B03A14" : "#ccc"}`,
    borderRadius: 6,
    fontSize: 14,
    background: "#fff",
  });
  const invalid = (key: ApplyDetailKey) => error?.key === key || undefined;

  return (
    <div
      onClick={handleLater}
      style={{ position: "fixed", inset: 0, background: "rgba(20,33,61,0.55)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-details-title"
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", borderRadius: 12, padding: 20, maxWidth: 440, width: "100%", maxHeight: "92vh", overflowY: "auto" }}
      >
        <p style={{ margin: "0 0 6px", fontSize: 13.5, fontWeight: 700, color: "#2F6F4E" }}>✓ تم التقديم بنجاح</p>
        <h2 id="apply-details-title" style={{ margin: "0 0 6px", fontSize: 19 }}>كمّل بياناتك عشان الشركة تعرفك أكتر</h2>
        <p style={{ margin: "0 0 14px", color: "#4A5568", fontSize: 13.5 }}>الشركة هتشوف البيانات دي مع تقديمك.</p>

        <form onSubmit={handleSubmit} onChange={() => setError(null)} noValidate>
          {missing.includes("governorate") && (
            <div style={fieldStyle}>
              <label htmlFor="apply-governorate" style={labelStyle}>المحافظة</label>
              <select id="apply-governorate" value={governorate} onChange={(e) => setGovernorate(e.target.value)} aria-invalid={invalid("governorate")} style={inputStyle("governorate")}>
                <option value="">اختر المحافظة</option>
                {GOVERNORATES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          )}
          {missing.includes("jobTitle") && (
            <div style={fieldStyle}>
              <label htmlFor="apply-job-title" style={labelStyle}>المسمى الوظيفي</label>
              <input id="apply-job-title" type="text" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="مثال: محاسب، مندوب مبيعات" aria-invalid={invalid("jobTitle")} style={inputStyle("jobTitle")} />
            </div>
          )}
          {missing.includes("specialization") && (
            <div style={fieldStyle}>
              <label htmlFor="apply-specialization" style={labelStyle}>التخصص</label>
              <select id="apply-specialization" value={specSelect} onChange={(e) => setSpecSelect(e.target.value)} aria-invalid={invalid("specialization")} style={inputStyle("specialization")}>
                <option value="">اختر التخصص</option>
                {SPECIALIZATION_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
                <option value="other">أخرى</option>
              </select>
              {specSelect === "other" && (
                <input type="text" aria-label="اكتب تخصصك" value={specOther} onChange={(e) => setSpecOther(e.target.value)} placeholder="مثال: تخصص نادر مش موجود في القايمة" style={{ ...inputStyle("specialization"), marginTop: 8 }} />
              )}
            </div>
          )}
          {missing.includes("yearsOfExperience") && (
            <div style={fieldStyle}>
              <label htmlFor="apply-years" style={labelStyle}>سنين الخبرة</label>
              <input id="apply-years" type="number" min="0" max="99" inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value)} placeholder="اكتب 0 لو لسه من غير خبرة" aria-invalid={invalid("yearsOfExperience")} style={inputStyle("yearsOfExperience")} />
            </div>
          )}

          {!alreadyShared && (
            <div style={{ margin: "4px 0 14px", padding: "10px 12px", background: "#F8F6F0", border: "1px solid #14213D1F", borderRadius: 8 }}>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 6, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}>
                <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} style={{ marginTop: 5, flexShrink: 0 }} />
                أظهر بروفايلي لأصحاب العمل المسجلين في البحث عن كوادر (اختياري)
              </label>
              <ProfileVisibilityNotice />
            </div>
          )}

          {error && <div role="alert" style={{ color: "#B03A14", fontSize: 13.5, marginBottom: 12 }}>{error.message}</div>}

          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="submit"
              disabled={saving}
              style={{ flex: 1, padding: "12px 20px", background: "#14213D", color: "#fff", border: "none", borderRadius: 8, fontWeight: 700, fontSize: 14.5, fontFamily: "inherit", cursor: saving ? "wait" : "pointer", opacity: saving ? 0.7 : 1 }}
            >
              {saving ? "جاري الحفظ..." : "احفظ"}
            </button>
            <button
              type="button"
              onClick={handleLater}
              disabled={saving}
              style={{ padding: "12px 20px", border: "1px solid #14213D33", color: "#4A5568", background: "transparent", borderRadius: 8, fontSize: 14, fontFamily: "inherit", cursor: "pointer" }}
            >
              بعدين
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
