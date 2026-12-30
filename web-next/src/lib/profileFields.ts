// نص الخانة الناقصة في واجهات صاحب العمل والأدمن
export const NOT_SPECIFIED = "غير محدد";

// سنوات الخبرة لو الباحث حددها فعلًا (0 قيمة حقيقية)، أو null. البيانات القديمة فيها 0 معناها "ماتحددتش" كمان: الـ0 كان بيتكتب
// تلقائي في seekerSnapshot وفي تاب البيانات الوظيفية. التاب ده المسمى الوظيفي فيه إجباري، فـ0 من غير مسمى وظيفي = أكيد
// ماتحددتش. 0 ومعاه مسمى وظيفي مفيش طريقة نعرف أصله، فبيفضل 0.
export function knownYearsOfExperience(data: { yearsOfExperience?: unknown; jobTitle?: unknown }): number | null {
  const raw = data.yearsOfExperience;
  if (typeof raw !== "number" && (typeof raw !== "string" || !raw.trim())) return null;
  const years = Number(raw);
  if (!Number.isFinite(years) || years < 0) return null;
  if (years === 0 && !(typeof data.jobTitle === "string" && data.jobTitle.trim())) return null;
  return years;
}

export type SkillEntry = {
  name: string;
  level: string;
};

// بيقبل الشكل القديم (مصفوفة نصوص) والجديد (مصفوفة {name, level}) ويوحّدهم
export function normalizeEntries(raw: any): SkillEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): SkillEntry | null => {
      if (typeof entry === "string") {
        const name = entry.trim();
        return name ? { name, level: "" } : null;
      }
      if (entry && typeof entry.name === "string" && entry.name.trim()) {
        return { name: entry.name.trim(), level: entry.level || "" };
      }
      return null;
    })
    .filter((entry): entry is SkillEntry => entry !== null);
}

export function formatEntries(entries: SkillEntry[], levelLabels: Record<string, string>): string {
  return entries
    .map((e) => (e.level ? `${e.name} (${levelLabels[e.level] || e.level})` : e.name))
    .join(" • ");
}

// ═══ الكلية أو التخصص الدراسي (fieldOfStudy) — نص حر اختياري في مستند job_seekers العام ═══
export const FIELD_OF_STUDY_MAX_LENGTH = 60;

// trim + ضغط المسافات المكررة + قص عند 60 حرف. الفاضي بيرجع "".
export function normalizeFieldOfStudy(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, FIELD_OF_STUDY_MAX_LENGTH).trim();
}

// تسلسل أرقام (إنجليزي 0-9 أو عربي ٠-٩) ممكن يكون بينها فواصل (مسافات، نقط، شرط، أقواس، /، +).
const DIGIT_RUN = /[0-9٠-٩](?:[\s.\-–_/()+]*[0-9٠-٩])*/g;

// true لو النص شكله فيه رقم تليفون (8 أرقام أو أكتر في تسلسل واحد) أو إيميل (@) — الحقل ده بيظهر
// لأصحاب الأعمال في بحث الكوادر، فمينفعش يبقى طريق لبيانات تواصل برا private/contact.
export function fieldOfStudyLooksLikeContact(text: string): boolean {
  if (/[@＠]/.test(text)) return true;
  return (text.match(DIGIT_RUN) || []).some((run) => (run.match(/[0-9٠-٩]/g) || []).length >= 8);
}

// عرض المؤهل مع الكلية/التخصص: "المؤهل" + "بكالوريوس · تجارة"، أو "التخصص الدراسي" + "تجارة" لو
// المؤهل فاضي، أو null لو الاتنين فاضيين.
export function educationDisplay(
  levelLabel: string,
  fieldOfStudy: unknown
): { label: "المؤهل" | "التخصص الدراسي"; value: string } | null {
  const field = normalizeFieldOfStudy(fieldOfStudy);
  if (levelLabel) return { label: "المؤهل", value: field ? `${levelLabel} · ${field}` : levelLabel };
  if (field) return { label: "التخصص الدراسي", value: field };
  return null;
}
