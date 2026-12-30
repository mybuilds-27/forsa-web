import { collection, doc, getDocs, query, updateDoc, where, writeBatch } from "firebase/firestore";
import * as XLSX from "xlsx";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "@/lib/firebase";
import { jobContactRef } from "@/lib/jobContact";
import type { ScreeningQuestion } from "@/components/ScreeningQuestionsModal";
import { fetchApplicantLiveProfile, mergeApplicantDisplay, type ApplicantDisplay } from "@/lib/applicantLiveProfile";
import { NOT_SPECIFIED } from "@/lib/profileFields";

// بيانات المتقدمين للـExcel من نفس مصدر كارت المتقدم والسيرة التلقائية (lib/applicantLiveProfile.ts): البروفايل
// الحي لو اتجاب، وإلا الـsnapshot. حد الـ5 نداءات في نفس الوقت والكاش جوه fetchApplicantLiveProfile نفسها.
async function applicantsDisplayData(applicants: { seekerId?: string; seekerSnapshot?: unknown }[]): Promise<ApplicantDisplay[]> {
  return Promise.all(
    applicants.map(async (a) => mergeApplicantDisplay(a.seekerSnapshot, a.seekerId ? await fetchApplicantLiveProfile(a.seekerId) : null))
  );
}

// إيقاف الوظيفة (يدوي من الزرار هنا، أو الإغلاق الكسول عند انتهاء expiresAt في
// CompanyTab.tsx) بيمسح أي تمييز يدوي من الأدمن معاه في نفس الكتابة — التمييز اليدوي مفروض
// يفضل شغال طول عمر الوظيفة الطبيعي بس، مش بعد ما تتقفل. إعادة التفعيل (makeActive: true)
// ميلمسش featured/featuredByAdmin خالص (لو كانت مميزة قبل ما تتوقف، إيقافها هو اللي مسحها).
export async function toggleJobActive(postId: string, makeActive: boolean): Promise<void> {
  await updateDoc(
    doc(db, "job_posts", postId),
    makeActive ? { isActive: true } : { isActive: false, featured: false, featuredByAdmin: false }
  );
}

// نفس RENEW_WINDOW_DAYS في functions/renewJobPost.js (السيرفر هو اللي بيقرر، وده للعرض بس)
const RENEW_WINDOW_DAYS = 3;

// "expired" = عدّى expiresAt، و"near" = باقي عليه 3 أيام أو أقل، وnull = مش وقت التجديد (أو من غير تاريخ انتهاء)
export function jobRenewState(expiresAt: { toMillis(): number } | null | undefined, now: number = Date.now()): "expired" | "near" | null {
  if (!expiresAt?.toMillis) return null;
  const left = expiresAt.toMillis() - now;
  if (left < 0) return "expired";
  return left <= RENEW_WINDOW_DAYS * 86400000 ? "near" : null;
}

// التجديد من السيرفر بس (renewJobPost): بيتحسب وظيفة من الحد الشهري، وقواعد Firestore بتمنع صاحب الوظيفة من تغيير
// expiresAt من المتصفح. بيرجّع تاريخ الانتهاء الجديد بالميلي ثانية.
export async function renewJobPost(postId: string): Promise<number> {
  const call = httpsCallable<{ jobId: string }, { jobId: string; expiresAtMillis: number }>(functions, "renewJobPost", { timeout: 30_000 });
  return (await call({ jobId: postId })).data.expiresAtMillis;
}

// تمييز/إلغاء تمييز وظيفة يدويًا من لوحة الأدمن، بغض النظر عن باقة صاحب العمل. featuredByAdmin
// علامة حماية بتمنع PostJobTab.tsx (وقت أي حفظ/تعديل لاحق) وpremiumExpiryReminders (لما باقة
// صاحب العمل تنتهي) من مسح التمييز ده تلقائيًا — شوف تعليقاتهم في الملفين دول.
export async function toggleJobFeatured(postId: string, makeFeatured: boolean): Promise<void> {
  await updateDoc(doc(db, "job_posts", postId), { featured: makeFeatured, featuredByAdmin: makeFeatured });
}

// الوظيفة وبيانات تواصلها (job_posts/{id}/private/contact) بيتمسحوا في نفس الـbatch — مسح مستند الأب لوحده
// مبيمسحش الـsubcollection في Firestore. قاعدة delete بتاعة private/contact بتقرا الوظيفة بـget (قبل الـbatch).
export async function deleteJobPost(postId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(jobContactRef(postId));
  batch.delete(doc(db, "job_posts", postId));
  await batch.commit();
}

export async function fetchApplicants(postId: string, employerId: string): Promise<any[]> {
  const snap = await getDocs(
    query(
      collection(db, "applications"),
      where("jobPostId", "==", postId),
      where("employerId", "==", employerId)
    )
  );
  return snap.docs.map((d) => d.data());
}

// ملف Excel حقيقي (.xlsx) بدل CSV — CSV كان بيتكسر على أجهزة كتير في مصر لأن إعدادات
// المنطقة بتاعة وندوز غالبًا بتستخدم الفاصلة المنقوطة (;) مش الفاصلة العادية (,) كفاصل
// افتراضي، فإكسيل كان بيحط كل الأعمدة في عمود واحد بدل ما يفصلها. .xlsx بيحدد الأعمدة
// بشكل صريح جوه الملف نفسه، فمش بيعتمد على إعدادات المنطقة خالص.
export async function exportApplicantsExcel(
  postId: string,
  jobTitle: string,
  employerId: string,
  screeningQuestions: ScreeningQuestion[] = []
): Promise<void> {
  const applicants = await fetchApplicants(postId, employerId);
  if (applicants.length === 0) {
    alert("لسه مفيش متقدمين على الإعلان ده.");
    return;
  }

  const baseHeaders = ["الاسم", "المسمى الوظيفي", "التخصص", "المحافظة", "المدينة", "سنوات الخبرة", "التليفون", "الإيميل", "لينك السيرة الذاتية"];
  const cvColumnIndex = baseHeaders.indexOf("لينك السيرة الذاتية");
  const questionHeaders = screeningQuestions.map((q) => q.text);
  const headers = [...baseHeaders, ...questionHeaders];

  const display = await applicantsDisplayData(applicants);
  const rows = applicants.map((a, i) => {
    const s = display[i];
    const baseRow = [
      s.fullName || "",
      s.jobTitle || "",
      s.specialization || "",
      s.governorate || "",
      s.city || "",
      s.yearsOfExperience ?? NOT_SPECIFIED,
      s.phone || "",
      s.email || "",
      // النص المعروض بس — الـhyperlink الفعلي بيتحط على الخلية نفسها تحت بعد بناء الشيت
      s.cvFileURL ? "عرض السيرة الذاتية" : "",
    ];
    const answerRow = screeningQuestions.map((q) => a.screeningAnswers?.[q.id] || "");
    return [...baseRow, ...answerRow];
  });

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  worksheet["!cols"] = [
    { wch: 22 }, { wch: 20 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 16 }, { wch: 24 }, { wch: 20 },
    ...questionHeaders.map(() => ({ wch: 22 })),
  ];

  // لينك سيرة ذاتية فعلي قابل للدوسة — aoa_to_sheet بيحط نص عادي بس، فبنضيف الـhyperlink
  // على مستوى كل خلية لوحدها (صف الهيدر index 0، فبيانات الصف i بتبدأ من الصف i+1)
  display.forEach((s, i) => {
    if (!s.cvFileURL) return;
    const cellAddress = XLSX.utils.encode_cell({ r: i + 1, c: cvColumnIndex });
    const cell = worksheet[cellAddress];
    if (cell) cell.l = { Target: s.cvFileURL };
  });

  const workbook = XLSX.utils.book_new();
  // عرض الشيت من اليمين للشمال عشان يناسب المحتوى العربي بشكل طبيعي
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, "المتقدمين");

  XLSX.writeFile(workbook, `applicants-${jobTitle}.xlsx`);
}
