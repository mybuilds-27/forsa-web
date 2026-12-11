import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";
import { normalizeEntries, normalizeFieldOfStudy, type SkillEntry } from "@/lib/profileFields";

// بيانات المتقدم اللي كارت المتقدم (ApplicantCard.tsx) وملف Excel (jobPostActions.ts) والسيرة الذاتية التلقائية
// (AutoCVModal في ApplicantCard.tsx) بيعرضوها، من مصدر واحد: البروفايل الحي job_seekers/{uid} + private/contact
// عن طريق getApplicantProfileForAutoCV (نفس التحقق: الأدمن، أو صاحب عمل عنده تقديم من الباحث ده).
// seekerSnapshot على مستند التقديم نسخة متجمّدة وقت التقديم — غالبًا الباحث قدّم ببروفايل ناقص وكمّله بعدين.
//
// القاعدة: لو الجلب نجح، قيم البروفايل الحي زي ما هي لكل الحقول حتى الفاضية (نفس اللي السيرة التلقائية بتعرضه،
// وأي تليفون/إيميل/CV الباحث شاله بنفسه مبيرجعش). لو الجلب فشل أو مرجّعش بروفايل: الـsnapshot كله زي الأول.
// نسبة المطابقة لسه بتتحسب من الـsnapshot زي ما هي (applicantMatch.ts، مفيش تغيير).

export type ApplicantDisplay = {
  fullName: string;
  jobTitle: string;
  specialization: string;
  city: string;
  governorate: string;
  yearsOfExperience: number;
  educationLevel: string;
  fieldOfStudy: string;
  militaryStatus: string;
  skills: SkillEntry[];
  languages: SkillEntry[];
  photoURL: string | null;
  phone: string;
  email: string;
  cvFileURL: string | null;
};

type LiveProfile = Record<string, unknown>;

// 5 نداءات بحد أقصى في نفس الوقت لكل الصفحة (كروت المتقدمين + Excel + السيرة التلقائية مع بعض)، والباقي بيستنى
// في طابور بالترتيب.
const MAX_IN_FLIGHT = 5;
let inFlight = 0;
const waiting: (() => void)[] = [];

// المكان بيتسلّم مباشرة لأول واحد مستني (inFlight مبيقلّش في النص)، عشان نداء جديد ميسبقوش ويعدّي الحد.
async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((resolve) => waiting.push(resolve));
  else inFlight++;
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else inFlight--;
  }
}

// كاش للجلسة: نتيجة واحدة لكل باحث بيشاركها الكارت والـExcel والسيرة التلقائية. الفشل بيتشال من الكاش عشان
// المحاولة الجاية تعيد الطلب، والنتيجة null (= استخدم الـsnapshot).
const cache = new Map<string, Promise<LiveProfile | null>>();

export function fetchApplicantLiveProfile(seekerId: string): Promise<LiveProfile | null> {
  let pending = cache.get(seekerId);
  if (!pending) {
    pending = withSlot(() => httpsCallable(functions, "getApplicantProfileForAutoCV")({ seekerId }))
      .then((r) => (r.data && typeof r.data === "object" ? (r.data as LiveProfile) : null))
      .catch((err) => {
        console.error("[applicantLiveProfile] فشل جلب البروفايل الحي للمتقدم", err);
        return null;
      })
      .then((profile) => {
        if (!profile) cache.delete(seekerId);
        return profile;
      });
    cache.set(seekerId, pending);
  }
  return pending;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function fromSource(p: Record<string, unknown>, militaryStatus: string): ApplicantDisplay {
  return {
    fullName: str(p.fullName),
    jobTitle: str(p.jobTitle),
    specialization: str(p.specialization),
    city: str(p.city),
    governorate: str(p.governorate),
    // نفس عرض السيرة التلقائية (yearsOfExperience || 0)
    yearsOfExperience: Number(p.yearsOfExperience) || 0,
    educationLevel: str(p.educationLevel),
    fieldOfStudy: normalizeFieldOfStudy(p.fieldOfStudy),
    militaryStatus,
    skills: normalizeEntries(p.skills),
    languages: normalizeEntries(p.languages),
    photoURL: str(p.photoURL) || null,
    phone: str(p.phone),
    email: str(p.email),
    cvFileURL: str(p.cvFileURL) || null,
  };
}

export function mergeApplicantDisplay(snapshot: unknown, live: LiveProfile | null): ApplicantDisplay {
  if (live) {
    // نفس قاعدة buildSeekerSnapshot: موقف التجنيد للذكور بس
    return fromSource(live, live.gender === "male" ? str(live.militaryStatus) : "");
  }
  const s = (snapshot && typeof snapshot === "object" ? snapshot : {}) as Record<string, unknown>;
  return fromSource(s, str(s.militaryStatus));
}

// "المدينة - المحافظة" من غير شرطة يتيمة: "-" بس لو الاتنين فاضيين.
export function formatCityGovernorate(city: string, governorate: string): string {
  return [city, governorate].filter(Boolean).join(" - ") || "-";
}
