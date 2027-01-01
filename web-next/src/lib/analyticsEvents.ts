import { track } from "@vercel/analytics";

// الأحداث الأساسية الثلاثة في Vercel Analytics: signup_completed وjob_apply وjob_posted. بتتبعت خصائص قيمها
// ثابتة بس، من غير أي uid أو إيميل أو تليفون أو اسم أو نص وظيفة.
// المفتاح (uid أو jobId) بيفضل في ذاكرة الصفحة بس عشان نمنع التكرار (StrictMode، إعادة محاولة، ضغطتين)، ومبيتبعتش.
const sentKeys = new Set<string>();

function trackOnce(key: string, name: string, data: Record<string, string>) {
  if (sentKeys.has(key)) return;
  sentKeys.add(key);
  try {
    track(name, data);
  } catch {
    // فشل التتبع مينفعش يأثر على التسجيل أو التقديم أو النشر
  }
}

// بتتنادى بس لما يكون مؤكد إن الحساب جديد (createUserWithEmailAndPassword نجحت، أو isNewUser من فايربيز)
export function trackSignupCompleted(uid: string, role: "job_seeker" | "employer") {
  trackOnce(`signup:${uid}`, "signup_completed", { role: role === "employer" ? "employer" : "seeker" });
}

// site = تقديم من الموقع نفسه (applications). الباقي = تواصل مباشر مع صاحب العمل.
const APPLY_METHODS = ["site", "email", "whatsapp", "phone"];

// مكان الزرار في صفحة الوظيفة: top = الزرار الكبير تحت العنوان، lower = الزراير اللي تحت. بيتبعت من صفحة الوظيفة بس.
export type ApplyPlacement = "top" | "lower";

// مرة واحدة لكل وظيفة وطريقة في نفس تحميل الصفحة
export function trackJobApply(jobId: string, method: string, placement?: ApplyPlacement) {
  if (!APPLY_METHODS.includes(method)) return;
  trackOnce(`apply:${jobId}:${method}`, "job_apply", placement ? { method, placement } : { method });
}

// بتتنادى بس لما السيرفر (submitJobPost) يرجّع created: true
export function trackJobPosted(jobId: string, plan: string) {
  trackOnce(`posted:${jobId}`, "job_posted", { plan: plan === "premium" ? "premium" : "free" });
}

// حاسبة رصيد الإجازات: أول نتيجة صحيحة في نفس تحميل الصفحة، من غير أي خاصية ولا أي حاجة من اللي الزائر كتبه
export function trackLeaveCalcUsed() {
  trackOnce("leave_calc", "leave_calc_used", {});
}

// حاسبة القيمة المضافة والخصم: أول نتيجة صحيحة في نفس تحميل الصفحة، من غير أي خاصية ولا أي حاجة من اللي الزائر كتبه
export function trackVatCalcUsed() {
  trackOnce("vat_calc", "vat_calc_used", {});
}

// صفحات القواميس: أول بحث (حرفين أو أكتر) في كل قاموس في نفس تحميل الصفحة، من غير كلمة البحث
export type GlossarySearchEvent = "hr_glossary_search" | "accounting_glossary_search";

export function trackGlossarySearch(event: GlossarySearchEvent) {
  trackOnce(event, event, {});
}
