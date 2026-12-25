"use client";

import { useState } from "react";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { friendlyErrorMessage } from "@/lib/errorMessages";
import { englishCvUpdate, readEnglishCvFields, str, workExperienceRows, type EnglishExperienceFields } from "@/lib/englishCv";
import { FIELD_OF_STUDY_MAX_LENGTH, fieldOfStudyLooksLikeContact } from "@/lib/profileFields";
import { descStyle, inputStyle, labelStyle, saveBtnStyle, savedMsgStyle } from "./profile-tabs/sharedStyles";
import { useScrollToField, type ScrollTarget } from "./profile-tabs/missingFieldUI";

type Props = {
  data: Record<string, unknown>;
  open: boolean;
  onToggle: () => void;
  onSaved: (partial: Record<string, unknown>) => void;
  scrollTarget: ScrollTarget;
};

// قسم اختياري قابل للفتح تحت تابات البروفايل (OnboardingForm.tsx): النص الإنجليزي اللي بيظهر في CVPreviewEnglish. مش
// محسوب في نسبة اكتمال البروفايل.
export default function EnglishCvSection({ data, open, onToggle, onSaved, scrollTarget }: Props) {
  useScrollToField(scrollTarget, "englishCv");

  return (
    <div style={{ marginTop: 24, border: "1px solid #14213D22", borderRadius: 10 }}>
      <button
        type="button"
        id="field-englishCv"
        aria-expanded={open}
        onClick={onToggle}
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          padding: "14px 20px",
          background: "none",
          border: "none",
          color: "#14213D",
          fontFamily: "inherit",
          fontSize: 16,
          fontWeight: 700,
          textAlign: "right",
          cursor: "pointer",
        }}
      >
        <span>بيانات السيرة الذاتية بالإنجليزي (اختياري)</span>
        <span aria-hidden>{open ? "▲" : "▼"}</span>
      </button>
      {open && <EnglishCvForm data={data} onSaved={onSaved} />}
    </div>
  );
}

function EnglishCvForm({ data, onSaved }: Pick<Props, "data" | "onSaved">) {
  const [fields, setFields] = useState(() => readEnglishCvFields(data));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const rows = workExperienceRows(data);

  function updateExperience(index: number, key: keyof EnglishExperienceFields, value: string) {
    setFields((prev) => ({ ...prev, experience: prev.experience.map((row, i) => (i === index ? { ...row, [key]: value } : row)) }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;

    setSaved(false);
    setError("");
    // نفس فحص "الكلية أو التخصص الدراسي" العربي في JobPreferencesTab.tsx
    if (fieldOfStudyLooksLikeContact(fields.collegeEn)) {
      setError("اكتب اسم الكلية أو التخصص بس، من غير أرقام تليفون أو إيميل");
      return;
    }

    setSaving(true);
    try {
      const update = { ...englishCvUpdate(data, fields), updatedAt: serverTimestamp() };
      await setDoc(doc(db, "job_seekers", user.uid), update, { merge: true });
      setSaved(true);
      onSaved(update);
    } catch (err) {
      console.error("English CV save failed", err);
      setError(friendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ padding: "0 20px 20px" }}>
      <p style={descStyle}>
        اكتب البيانات دي بالإنجليزي عشان تظهر في السيرة الذاتية الإنجليزي. أي خانة تسيبها فاضية هيظهر مكانها النص اللي في بروفايلك.
      </p>

      <div style={responsiveGridStyle}>
        <Field label="الاسم بالكامل" original={data.fullName} value={fields.fullNameEn} onChange={(v) => setFields({ ...fields, fullNameEn: v })} />
        <Field label="المسمى الوظيفي" original={data.jobTitle} value={fields.jobTitleEn} onChange={(v) => setFields({ ...fields, jobTitleEn: v })} />
        <Field
          label="الكلية أو التخصص الدراسي"
          original={data.fieldOfStudy}
          value={fields.collegeEn}
          maxLength={FIELD_OF_STUDY_MAX_LENGTH}
          onChange={(v) => setFields({ ...fields, collegeEn: v })}
        />
        <Field label="نبذة مختصرة عن نفسك" original={data.bio} value={fields.summaryEn} multiline onChange={(v) => setFields({ ...fields, summaryEn: v })} />
      </div>

      {rows.map((row, i) => (
        <fieldset key={i} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 14, margin: "14px 0 0", minWidth: 0 }}>
          <legend style={{ fontSize: 13.5, fontWeight: 700, padding: "0 6px" }}>الخبرة رقم {i + 1}</legend>
          <div style={responsiveGridStyle}>
            <Field label="المسمى الوظيفي" original={row.jobTitle} value={fields.experience[i].titleEn} onChange={(v) => updateExperience(i, "titleEn", v)} />
            <Field label="اسم الشركة" original={row.company} value={fields.experience[i].companyEn} onChange={(v) => updateExperience(i, "companyEn", v)} />
            <Field label="أهم المسؤوليات" original={row.responsibilities} value={fields.experience[i].responsibilitiesEn} multiline onChange={(v) => updateExperience(i, "responsibilitiesEn", v)} />
          </div>
        </fieldset>
      ))}

      {error && <div style={{ color: "#B03A14", marginTop: 10, fontSize: 13.5 }}>{error}</div>}
      <button type="submit" disabled={saving} style={saveBtnStyle}>
        {saving ? "جاري الحفظ..." : "حفظ البيانات الإنجليزي"}
      </button>
      {saved && <div style={savedMsgStyle}>✓ اتحفظت البيانات</div>}
    </form>
  );
}

const responsiveGridStyle: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 14 };

type FieldProps = {
  label: string;
  // النص المكتوب في البروفايل، بيتعرض تحت العنوان عشان الباحث يترجمه
  original: unknown;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  multiline?: boolean;
};

function Field({ label, original, value, onChange, maxLength, multiline }: FieldProps) {
  const originalText = str(original);
  return (
    <label style={{ display: "block", minWidth: 0, ...(multiline && { gridColumn: "1 / -1" }) }}>
      <span style={labelStyle}>{label}</span>
      {originalText && (
        <span style={{ display: "block", marginBottom: 4, fontSize: 12.5, color: "#4A5568", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          في بروفايلك: <bdi>{originalText}</bdi>
        </span>
      )}
      {multiline ? (
        <textarea dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, minHeight: 80 }} />
      ) : (
        <input dir="ltr" type="text" value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
      )}
    </label>
  );
}
