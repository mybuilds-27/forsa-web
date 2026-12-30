"use client";

import { useEffect, useMemo, useState } from "react";
import { deleteField, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { addSeekerSalaryWrite, readOwnSeekerProfile } from "@/lib/seekerContact";
import { SPECIALIZATION_OPTIONS, EXPERIENCE_LEVELS, SPECIALIZATION_KEYWORD_MAP } from "@/lib/constants";
import KeywordsPicker, { MAX_KEYWORDS } from "@/components/KeywordsPicker";
import { h3Style, descStyle, ghostBtnStyle, gridStyle, labelStyle, inputStyle, saveBtnStyle, savedMsgStyle } from "./sharedStyles";
import { MISSING_BORDER_COLOR, MissingTag, useScrollToField, type ScrollTarget } from "./missingFieldUI";
import { FIELD_OF_STUDY_MAX_LENGTH, fieldOfStudyLooksLikeContact, normalizeFieldOfStudy } from "@/lib/profileFields";

type Props = {
  initialData: any;
  onSaved: (partial: any) => void;
  isNewProfile?: boolean;
  missingKeys?: Set<string>;
  scrollTarget?: ScrollTarget;
};

export default function JobPreferencesTab({ initialData, onSaved, isNewProfile, missingKeys, scrollTarget }: Props) {
  const [jobTitle, setJobTitle] = useState("");
  const [specSelect, setSpecSelect] = useState("");
  const [specOther, setSpecOther] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("");
  const [educationLevel, setEducationLevel] = useState("");
  const [fieldOfStudy, setFieldOfStudy] = useState("");
  const [jobType, setJobType] = useState("");
  const [jobLevel, setJobLevel] = useState("");
  const [expectedSalary, setExpectedSalary] = useState("");
  const [showSalary, setShowSalary] = useState(false);
  const [keywords, setKeywords] = useState<string[]>([]);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  // قراءة private/contact فشلت (readOwnSeekerProfile): الراتب المخفي مش معروف، فالفورم مقفول لحد ما القراءة تنجح
  const loadFailed = initialData.privateContactFailed === true;
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    setJobTitle(initialData.jobTitle || "");
    const savedSpec = initialData.specialization || "";
    if (savedSpec && !SPECIALIZATION_OPTIONS.includes(savedSpec)) {
      setSpecSelect("other");
      setSpecOther(savedSpec);
    } else {
      setSpecSelect(savedSpec);
    }
    setYearsOfExperience(initialData.yearsOfExperience?.toString() || "");
    setEducationLevel(initialData.educationLevel || "");
    setFieldOfStudy(normalizeFieldOfStudy(initialData.fieldOfStudy));
    setJobType(initialData.jobType || "");
    setJobLevel(initialData.jobLevel || "");
    setExpectedSalary(initialData.expectedSalary?.toString() || "");
    setShowSalary(!!initialData.showSalaryToEmployers);
    setKeywords(Array.isArray(initialData.keywords) ? initialData.keywords : []);
  }, [initialData]);

  // نفس منطق اقتراح الكلمات في PostJobTab.tsx بالظبط، بس مصدر واحد بس هنا (تخصص الباحث عبر
  // SPECIALIZATION_KEYWORD_MAP) بدل المصدرين هناك — مفيش مطابقة نصية بالعنوان هنا لأن "المسمى
  // الوظيفي المطلوب" عند الباحث نص حر مفتوح، مش وصف وظيفة فعلي زي عنوان إعلان صاحب العمل.
  const keywordSuggestions = useMemo(() => {
    const fromSpec = SPECIALIZATION_KEYWORD_MAP[specSelect] || [];
    return fromSpec.filter((k) => !keywords.includes(k));
  }, [specSelect, keywords]);

  useScrollToField(scrollTarget, "jobTitle");
  useScrollToField(scrollTarget, "specialization");
  useScrollToField(scrollTarget, "yearsOfExperience");
  useScrollToField(scrollTarget, "educationLevel");
  useScrollToField(scrollTarget, "jobType");

  async function handleRetry() {
    const user = auth.currentUser;
    if (!user) return;
    setRetrying(true);
    try {
      const profile = await readOwnSeekerProfile(user.uid);
      // بيحدّث بيانات كل التابات (OnboardingForm) بالبروفايل الكامل، من غير أي كتابة
      if (profile.exists && !profile.data.privateContactFailed) onSaved(profile.data);
    } catch (err) {
      console.error("[JobPreferencesTab] فشلت إعادة تحميل البروفايل", err);
    }
    setRetrying(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || loadFailed) return;

    setError("");
    setSaved(false);

    const finalSpecialization = specSelect === "other" ? specOther.trim() : specSelect;

    // إجباري من دلوقتي فصاعدًا — باحثين قدام عندهم تخصص محفوظ بالفعل مش هيتأثروا (الشرط
    // بيعدي عادي)، وباحثين قدام من غير تخصص هيتمنعوا هنا بس أول مرة يحاولوا يحفظوا أي تعديل،
    // من غير أي تأثير على تصفحهم أو تقديمهم على وظايف قبل كده.
    if (!finalSpecialization) {
      setError("التخصص إجباري — اختاره من القايمة");
      return;
    }

    const cleanFieldOfStudy = normalizeFieldOfStudy(fieldOfStudy);
    if (fieldOfStudyLooksLikeContact(cleanFieldOfStudy)) {
      setError("اكتب اسم الكلية أو التخصص بس، من غير أرقام تليفون أو إيميل");
      return;
    }

    setSaving(true);

    const data: any = {
      jobTitle,
      specialization: finalSpecialization,
      // الخانة الفاضية = مفيش قيمة خالص، مش 0
      yearsOfExperience: yearsOfExperience === "" ? undefined : Number(yearsOfExperience),
      educationLevel,
      fieldOfStudy: cleanFieldOfStudy,
      jobType,
      jobLevel,
      expectedSalary: expectedSalary ? Number(expectedSalary) : null,
      showSalaryToEmployers: showSalary,
      keywords,
      updatedAt: serverTimestamp(),
      ...(isNewProfile ? { consentToShare: true } : {}),
    };

    // الراتب بيتكتب لوحده (معروض في العام، أو مخفي في private/contact) في نفس الـbatch. data نفسها بالراتب بتروح لـonSaved
    // عشان الحالة المحلية تفضل كاملة.
    const { expectedSalary: salary, ...publicData } = data;
    const batch = writeBatch(db);
    batch.set(
      doc(db, "job_seekers", user.uid),
      { ...publicData, yearsOfExperience: publicData.yearsOfExperience ?? deleteField() },
      { merge: true }
    );
    addSeekerSalaryWrite(batch, user.uid, salary, showSalary);
    await batch.commit();

    setSaving(false);
    setSaved(true);
    onSaved(data);
  }

  return (
    <form onSubmit={handleSubmit}>
      <h3 style={h3Style}>💼 البيانات الوظيفية</h3>
      <p style={descStyle}>نوع الوظيفة اللي بتدوّر عليها ومتطلباتها.</p>

      {loadFailed && (
        <div role="alert" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, color: "#B03A14", marginBottom: 14, fontSize: 14 }}>
          <span>حصلت مشكلة في تحميل بياناتك، جرّب تاني</span>
          <button type="button" onClick={handleRetry} disabled={retrying} style={ghostBtnStyle}>
            {retrying ? "جاري التحميل..." : "جرّب تاني"}
          </button>
        </div>
      )}

      <div style={{ ...gridStyle, ...(loadFailed && { opacity: 0.5 }) }} inert={loadFailed}>
        <div id="field-jobTitle">
          <label style={labelStyle}>المسمى الوظيفي المطلوب{missingKeys?.has("jobTitle") && <MissingTag />}</label>
          <input
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            required
            placeholder="مثال: محاسب، مندوب مبيعات"
            style={{ ...inputStyle, ...(missingKeys?.has("jobTitle") && { border: `1.5px solid ${MISSING_BORDER_COLOR}` }) }}
          />
        </div>
        <div id="field-specialization">
          <label style={labelStyle}>التخصص{missingKeys?.has("specialization") && <MissingTag />}</label>
          <select
            value={specSelect}
            onChange={(e) => setSpecSelect(e.target.value)}
            style={{ ...inputStyle, ...(missingKeys?.has("specialization") && { border: `1.5px solid ${MISSING_BORDER_COLOR}` }) }}
          >
            <option value="">اختر التخصص</option>
            {SPECIALIZATION_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            <option value="other">أخرى</option>
          </select>
        </div>
        {specSelect === "other" && (
          <div>
            <label style={labelStyle}>اكتب تخصصك</label>
            <input type="text" value={specOther} onChange={(e) => setSpecOther(e.target.value)} placeholder="مثال: تخصص نادر مش موجود في القايمة" style={inputStyle} />
          </div>
        )}
        {keywordSuggestions.length > 0 && (
          <div style={{ gridColumn: "1 / -1", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12, color: "#4A5568" }}>كلمات مقترحة من التخصص:</span>
            {keywordSuggestions.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => keywords.length < MAX_KEYWORDS && setKeywords([...keywords, kw])}
                disabled={keywords.length >= MAX_KEYWORDS}
                style={{
                  fontSize: 12.5,
                  padding: "3px 10px",
                  borderRadius: 999,
                  border: "1px solid #14213D33",
                  background: "#F1EAD9",
                  color: "#14213D",
                  cursor: keywords.length >= MAX_KEYWORDS ? "not-allowed" : "pointer",
                  opacity: keywords.length >= MAX_KEYWORDS ? 0.5 : 1,
                  fontFamily: "inherit",
                }}
              >
                + {kw}
              </button>
            ))}
          </div>
        )}
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={labelStyle}>الكلمات المفتاحية (اختياري) — بتساعدنا نرشّحلك وظايف مناسبة أكتر</label>
          <KeywordsPicker value={keywords} onChange={setKeywords} />
        </div>
        <div id="field-yearsOfExperience">
          <label style={labelStyle}>سنوات الخبرة (اختياري){missingKeys?.has("yearsOfExperience") && <MissingTag />}</label>
          <input
            type="number"
            min="0"
            value={yearsOfExperience}
            onChange={(e) => setYearsOfExperience(e.target.value)}
            style={{ ...inputStyle, ...(missingKeys?.has("yearsOfExperience") && { border: `1.5px solid ${MISSING_BORDER_COLOR}` }) }}
          />
        </div>
        <div id="field-educationLevel">
          <label style={labelStyle}>المؤهل الدراسي (اختياري){missingKeys?.has("educationLevel") && <MissingTag />}</label>
          <select
            value={educationLevel}
            onChange={(e) => setEducationLevel(e.target.value)}
            style={{ ...inputStyle, ...(missingKeys?.has("educationLevel") && { border: `1.5px solid ${MISSING_BORDER_COLOR}` }) }}
          >
            <option value="">تفضّل عدم التحديد</option>
            <option value="none">بدون مؤهل دراسي</option>
            <option value="literacy">محو أمية</option>
            <option value="primary">ابتدائية</option>
            <option value="preparatory">إعدادية</option>
            <option value="secondary">ثانوية عامة / دبلوم</option>
            <option value="bachelor">بكالوريوس/ليسانس</option>
            <option value="master">ماجستير</option>
            <option value="phd">دكتوراه</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>الكلية أو التخصص الدراسي (اختياري)</label>
          <input
            type="text"
            value={fieldOfStudy}
            onChange={(e) => setFieldOfStudy(e.target.value)}
            maxLength={FIELD_OF_STUDY_MAX_LENGTH}
            placeholder="مثال: تجارة، هندسة، حاسبات"
            style={inputStyle}
          />
        </div>
        <div id="field-jobType">
          <label style={labelStyle}>نوع الدوام المطلوب (اختياري){missingKeys?.has("jobType") && <MissingTag />}</label>
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            style={{ ...inputStyle, ...(missingKeys?.has("jobType") && { border: `1.5px solid ${MISSING_BORDER_COLOR}` }) }}
          >
            <option value="">تفضّل عدم التحديد</option>
            <option value="full_time">دوام كامل</option>
            <option value="part_time">دوام جزئي</option>
            <option value="remote">عن بعد</option>
            <option value="freelance">فريلانس</option>
            <option value="no_preference">لا يوجد تفضيل</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>مستوى الوظيفة المطلوب (اختياري)</label>
          <select value={jobLevel} onChange={(e) => setJobLevel(e.target.value)} style={inputStyle}>
            <option value="">تفضّل عدم التحديد</option>
            {Object.entries(EXPERIENCE_LEVELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={labelStyle}>الراتب المتوقع (اختياري)</label>
          <input type="number" min="0" value={expectedSalary} onChange={(e) => setExpectedSalary(e.target.value)} style={inputStyle} />
          <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" id="showSalaryCheck" checked={showSalary} onChange={(e) => setShowSalary(e.target.checked)} />
            <label htmlFor="showSalaryCheck" style={{ fontSize: 13.5 }}>أظهر الحد الأدنى للمرتب لأصحاب الأعمال</label>
          </div>
        </div>
      </div>

      {error && <div style={{ color: "#B03A14", marginBottom: 10, fontSize: 13.5 }}>{error}</div>}
      <button type="submit" disabled={saving || loadFailed} style={{ ...saveBtnStyle, ...(loadFailed && { opacity: 0.45, cursor: "not-allowed" }) }}>
        {saving ? "جاري الحفظ..." : "حفظ البيانات الوظيفية"}
      </button>
      {saved && <div style={savedMsgStyle}>✓ اتحفظت البيانات</div>}
    </form>
  );
}
