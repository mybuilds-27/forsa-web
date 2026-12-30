import type { User } from "firebase/auth";
import { doc, serverTimestamp, setDoc, writeBatch, type DocumentData } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { knownYearsOfExperience } from "@/lib/profileFields";
import { addSeekerContactWrite, readOwnSeekerProfile } from "@/lib/seekerContact";
import { buildSeekerSnapshot } from "@/lib/seekerSnapshot";

// بيانات الباحث وقت التقديم، مشتركة بين صفحة الوظيفة (ApplyButton.tsx) وتاب الوظائف (JobsTab.tsx):
// 1) الاسم والموبايل لازم يكونوا محفوظين قبل أي تقديم. submitApplication هي المكان الوحيد اللي بيكتب في applications.
// 2) بعد التقديم، لو المحافظة أو المسمى أو التخصص أو سنين الخبرة ناقصين بيظهر ApplyDetailsModal (مش شرط للتقديم).

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export type ApplyContact = { fullName: string; phone: string };

export function hasApplyContact(data: DocumentData): boolean {
  return !!text(data.fullName) && !!text(data.phone);
}

// قراءة بروفايل الباحث نفسه. لو private/contact ماتقراش والموبايل مش معروف بنرمي خطأ بدل ما نعتبره ناقص،
// عشان رقم محفوظ فعلًا ميتكتبش فوقه.
async function readProfileForApply(uid: string): Promise<DocumentData> {
  const { data } = await readOwnSeekerProfile(uid);
  if (data.privateContactFailed && !text(data.phone)) throw new Error("seeker contact read failed");
  return data;
}

// الاسم في المستند العام والموبايل في private/contact بس (شوف lib/seekerContact.ts)، في batch واحد. merge عشان باقي
// حقول البروفايل متتمسحش.
export async function saveApplyContact(uid: string, contact: ApplyContact): Promise<void> {
  const fullName = contact.fullName.trim();
  const phone = contact.phone.trim();
  if (!fullName || !phone) throw new Error("name and phone are required");
  const batch = writeBatch(db);
  batch.set(doc(db, "job_seekers", uid), { fullName, updatedAt: serverTimestamp() }, { merge: true });
  addSeekerContactWrite(batch, uid, { phone });
  await batch.commit();
}

// أول خطوة في أي تقديم. الناقص بيتكمّل من حساب الدخول لو متاح (جوجل بيدّي الاسم، والتسجيل بالتليفون بيدّي الرقم) وبيتحفظ.
// ready: false = لسه فيه ناقص، والقيم المعروفة راجعة عشان تتعرض في فورم الاسم والموبايل.
export async function prepareApplyProfile(
  user: Pick<User, "uid" | "displayName" | "phoneNumber">
): Promise<{ ready: true; profile: DocumentData } | { ready: false; contact: ApplyContact }> {
  const profile = await readProfileForApply(user.uid);
  if (hasApplyContact(profile)) return { ready: true, profile };
  const contact = {
    fullName: text(profile.fullName) || text(user.displayName),
    phone: text(profile.phone) || text(user.phoneNumber),
  };
  if (!contact.fullName || !contact.phone) return { ready: false, contact };
  await saveApplyContact(user.uid, contact);
  return { ready: true, profile: { ...profile, ...contact } };
}

// بترجع البروفايل اللي التقديم اتعمل بيه، أو null من غير أي كتابة لو الاسم أو الموبايل ناقص.
export async function submitApplication(
  uid: string,
  jobId: string,
  employerId: string,
  answers: Record<string, string>
): Promise<DocumentData | null> {
  // مدموج مع private/contact عشان seekerSnapshot (اللي صاحب العمل بيشوفه) فيه الهاتف والإيميل والـCV
  const profile = await readProfileForApply(uid);
  if (!hasApplyContact(profile)) return null;
  await setDoc(doc(db, "applications", `${jobId}_${uid}`), {
    jobPostId: jobId,
    employerId,
    seekerId: uid,
    seekerSnapshot: buildSeekerSnapshot(profile),
    screeningAnswers: answers,
    appliedAt: serverTimestamp(),
  });
  return profile;
}

// ═══ خطوة "كمّل بياناتك" بعد التقديم ═══
export const APPLY_DETAIL_KEYS = ["governorate", "jobTitle", "specialization", "yearsOfExperience"] as const;
export type ApplyDetailKey = (typeof APPLY_DETAIL_KEYS)[number];
export type ApplyDetails = Record<ApplyDetailKey, string>;

export function missingApplyDetails(data: DocumentData): ApplyDetailKey[] {
  return APPLY_DETAIL_KEYS.filter((key) => (key === "yearsOfExperience" ? knownYearsOfExperience(data) === null : !text(data[key])));
}

const DETAIL_ERRORS: Record<ApplyDetailKey, string> = {
  governorate: "اختار المحافظة",
  jobTitle: "اكتب المسمى الوظيفي",
  specialization: "اكتب التخصص أو اختاره من القايمة",
  yearsOfExperience: "اكتب سنين الخبرة، ولو لسه من غير خبرة اكتب 0",
};

// أول خانة ظاهرة فيها مشكلة، أو null. الخانة الفاضية في سنين الخبرة مش صفر.
export function applyDetailsError(keys: readonly ApplyDetailKey[], values: ApplyDetails): { key: ApplyDetailKey; message: string } | null {
  for (const key of keys) {
    const value = values[key].trim();
    if (!value || (key === "yearsOfExperience" && !/^\d{1,2}$/.test(value))) return { key, message: DETAIL_ERRORS[key] };
  }
  return null;
}

// الخانات اللي اتعرضت بس. consentToShare بيتكتب true لو الباحث علّم عليه، ومن غير كده مبيتكتبش خالص (مش false).
export async function saveApplyDetails(
  uid: string,
  keys: readonly ApplyDetailKey[],
  values: ApplyDetails,
  shareProfile: boolean
): Promise<void> {
  const problem = applyDetailsError(keys, values);
  if (problem) throw new Error(problem.message);
  const update: DocumentData = { updatedAt: serverTimestamp() };
  for (const key of keys) update[key] = key === "yearsOfExperience" ? Number(values[key]) : values[key].trim();
  if (shareProfile) {
    update.consentToShare = true;
    update.consentDate = serverTimestamp();
  }
  await setDoc(doc(db, "job_seekers", uid), update, { merge: true });
}
