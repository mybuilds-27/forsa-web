import { deleteField, doc, getDoc, type DocumentData, type WriteBatch } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "./firebase";

// بيانات تواصل الباحث (الهاتف والإيميل والـCV) بتتنقل من مستند job_seekers/{uid} العام (اللي أي صاحب
// عمل بيقدر يقراه لو consentToShare) لمستند فرعي job_seekers/{uid}/private/contact، قاعدته للباحث
// نفسه والأدمن بس. الكتابة في الفرعي بس (المرحلة 5أ — المستند العام مبقاش بيتكتب فيه الحقول دي)،
// والقراءة من الفرعي ولو الحقل مش موجود فيه بترجع للعام — لحد ما الحقول تتمسح من العام (5ب).
export const SEEKER_CONTACT_FIELDS = ["phone", "email", "cvFileURL"] as const;
export type SeekerContactField = (typeof SEEKER_CONTACT_FIELDS)[number];
export type SeekerContact = Partial<Record<SeekerContactField, string>>;

export function seekerContactRef(uid: string) {
  return doc(db, "job_seekers", uid, "private", "contact");
}

// بيدمج المستند الفرعي فوق العام: أي حقل موجود في الفرعي (حتى لو فاضي — الباحث مسحه عمدًا) بياخد
// قيمته، والحقل المش موجود فيه خالص بيرجع لقيمة العام.
// الراتب المتوقع بالعكس: العام ليه الأولوية لو الحقل موجود فيه (حتى null)، وإلا الخاص. الهاتف والإيميل والـCV مكانهم
// الخاص دايمًا، فأي قيمة في العام نسخة قديمة. إنما الراتب مكانه بيتغيّر حسب اختيار الباحث: المعروض في العام بس، والمخفي في
// الخاص بس (شوف addSeekerSalaryWrite). فوجوده في العام معناه إنه معروض، أو مخفي لسه ما اتنقلش، أو اتكتب من صفحة قديمة
// مفتوحة من قبل التعديل ده، وفي كل الحالات دي هو الأحدث.
export function mergeSeekerContact(publicData: DocumentData | null | undefined, privateData: DocumentData | null | undefined) {
  const merged: DocumentData = { ...(publicData || {}) };
  if (privateData) {
    for (const field of SEEKER_CONTACT_FIELDS) {
      if (typeof privateData[field] === "string") merged[field] = privateData[field];
    }
    if (!("expectedSalary" in merged) && "expectedSalary" in privateData) merged.expectedSalary = privateData.expectedSalary;
  }
  return merged;
}

// نسخة من غير الحقول التلاتة — للكتابة في المستند العام (من المرحلة 5أ الحقول دي بتتكتب في
// private/contact بس)، ولبيانات باحثين بتوصل لصاحب عمل من المستند العام (البحث عن الكوادر ومين
// شاف الوظيفة) عشان محدش يستخدمها من هناك بالغلط لحد ما تتمسح من العام فعليًا (5ب).
export function withoutSeekerContact<T extends DocumentData>(data: T): T {
  const copy: DocumentData = { ...data };
  for (const field of SEEKER_CONTACT_FIELDS) delete copy[field];
  return copy as T;
}

async function readPrivateContact(uid: string): Promise<{ data: DocumentData | null; failed: boolean }> {
  try {
    const snap = await getDoc(seekerContactRef(uid));
    return { data: snap.exists() ? snap.data() : null, failed: false };
  } catch (err) {
    // فشل قراءة الفرعي ميمنعش عرض البروفايل — بنرجع لقيم المستند العام
    console.error("[seekerContact] فشل قراءة job_seekers/{uid}/private/contact، هيتعرض المستند العام", err);
    return { data: null, failed: true };
  }
}

// بروفايل الباحث (لنفسه، أو للأدمن) مدموج مع بيانات التواصل من المستند الفرعي. exists = المستند
// العام موجود (المعيار القديم لـ"عنده بروفايل"). privateContactFailed جوه data (للعرض بس، مبيتكتبش في Firestore): قراءة الفرعي
// فشلت، فالراتب المخفي مش معروف. JobPreferencesTab بيمنع الحفظ وقتها عشان راتب فاضي ميتكتبش فوق الحقيقي.
export async function readOwnSeekerProfile(uid: string): Promise<{ exists: boolean; data: DocumentData }> {
  const [publicSnap, privateContact] = await Promise.all([getDoc(doc(db, "job_seekers", uid)), readPrivateContact(uid)]);
  const publicData = publicSnap.exists() ? publicSnap.data() : null;
  const data = { ...mergeSeekerContact(publicData, privateContact.data), privateContactFailed: privateContact.failed };
  return { exists: publicSnap.exists(), data };
}

// بيانات التواصل بس لباحث معيّن (للأدمن في ReporterInfo وadminExports) — الفرعي ولو مش موجود العام
export async function readSeekerContactWithFallback(uid: string, publicData: DocumentData | null | undefined): Promise<DocumentData> {
  const { data: privateData } = await readPrivateContact(uid);
  return mergeSeekerContact(publicData, privateData);
}

// بيضيف كتابة الحقول دي في المستند الفرعي على نفس الـbatch اللي بيكتب باقي البروفايل في المستند
// العام، فالاتنين بيتحفظوا مع بعض أو بيفشلوا مع بعض. القيمة الفاضية بتتكتب زي ما هي (مسح عمدي).
export function addSeekerContactWrite(batch: WriteBatch, uid: string, contact: SeekerContact) {
  const fields: SeekerContact = {};
  for (const field of SEEKER_CONTACT_FIELDS) {
    if (typeof contact[field] === "string") fields[field] = contact[field];
  }
  if (Object.keys(fields).length > 0) batch.set(seekerContactRef(uid), fields, { merge: true });
}

// بيضيف كتابة الراتب المتوقع على نفس الـbatch في مكان واحد بس: معروض لأصحاب العمل = المستند العام، ومخفي = private/contact.
// الحقل بيتشال من المكان التاني في نفس الـbatch، فصاحب العمل ميقدرش يقرا راتب مخفي.
export function addSeekerSalaryWrite(batch: WriteBatch, uid: string, salary: number | null, shown: boolean) {
  batch.set(doc(db, "job_seekers", uid), { expectedSalary: shown ? salary : deleteField() }, { merge: true });
  batch.set(seekerContactRef(uid), { expectedSalary: !shown && salary !== null ? salary : deleteField() }, { merge: true });
}

export type RevealSeekerContactResult =
  | { status: "allowed"; phone: string | null; email: string | null; cvFileURL: string | null }
  | { status: "limit-reached"; limit: number }
  | { status: "email-unverified"; email: string };

// كشف بيانات التواصل لصاحب العمل عن طريق Cloud Function (بتتحقق من الباقة والحد الشهري وتسجّل
// contact_reveals على السيرفر). الأخطاء (HttpsError) بتترمي زي ما هي وكودها في err.code بصيغة
// "functions/permission-denied" وهكذا.
export async function revealSeekerContact(seekerId: string): Promise<RevealSeekerContactResult> {
  const call = httpsCallable<{ seekerId: string }, RevealSeekerContactResult>(functions, "revealSeekerContact");
  const result = await call({ seekerId });
  return result.data;
}
