// سعر الباقة المدفوعة وحدود الباقتين، في مكان واحد لصفحة /pricing.
//
// حد الوظائف الشهري (FREE_PLAN_MONTHLY_JOBS / PREMIUM_PLAN_MONTHLY_JOBS) هو المصدر الوحيد: PostJobTab.tsx
// بيطبّقه بيه (monthlyJobLimit، والشهر بتوقيت القاهرة من lib/cairoMonth.ts)، وكل النصوص اللي بتذكر عدد
// الوظائف بتقراه من هنا (jobsCountAr): الصفحة الرئيسية، /about، /faq، /terms، /why-free، نافذة الترقية،
// وفورم التسجيل.
//
// تنبيه: باقي الحدود لسه مكتوبة كأرقام كمان في الأماكن اللي بتطبّقها فعليًا — لو أي رقم اتغيّر لازم يتغيّر
// هنا وهناك مع بعض:
//   - activeDays: PostJobTab.tsx (expiresAt وقت النشر)
//   - invitationsPerMonth: InviteToJobModal.tsx (monthlyLimit) وlib/employerStats.ts
//   - contactRevealsPerMonth: MONTHLY_CONTACT_REVEAL_LIMIT في SeekerDetailModal.tsx
//   - featured: PostJobTab.tsx (featured = الباقة المدفوعة)
//   - نصوص نافذة الترقية: UpgradeModal.tsx
// السعر والمدة مش موجودين في أي مكان تاني في الكود: المدة الافتراضية لتفعيل الباقة من لوحة الأدمن 3 أشهر
// (adminSetEmployerPlan في functions/index.js)، والسعر بيتفق عليه وقت طلب الترقية.
export const PREMIUM_PRICE_EGP = 1000;
export const PREMIUM_DURATION_MONTHS = 3;

// عدد الوظائف المسموح بنشرها في الشهر (بتوقيت القاهرة). الأدمن مستثنى في PostJobTab.tsx.
export const FREE_PLAN_MONTHLY_JOBS = 2;
export const PREMIUM_PLAN_MONTHLY_JOBS = 10;

export function monthlyJobLimit(plan: string | null | undefined): number {
  return plan === "premium" ? PREMIUM_PLAN_MONTHLY_JOBS : FREE_PLAN_MONTHLY_JOBS;
}

// عدد الوظائف بالعربي الفصيح بالمثنى والتمييز الصحيح: 1 وظيفة واحدة، 2 وظيفتان/وظيفتين، 3 لـ10 "وظائف"،
// 11 فأكتر "وظيفة". form: "nom" للرفع (وظيفتان)، و"acc" للنصب والجر (انشر وظيفتين، بدلًا من وظيفتين).
export function jobsCountAr(n: number, form: "nom" | "acc" = "acc"): string {
  if (n === 1) return "وظيفة واحدة";
  if (n === 2) return form === "nom" ? "وظيفتان" : "وظيفتين";
  if (n >= 3 && n <= 10) return `${n} وظائف`;
  return `${n} وظيفة`;
}

export const FREE_JOBS_NOM = jobsCountAr(FREE_PLAN_MONTHLY_JOBS, "nom");
export const FREE_JOBS_ACC = jobsCountAr(FREE_PLAN_MONTHLY_JOBS, "acc");
export const PREMIUM_JOBS_NOM = jobsCountAr(PREMIUM_PLAN_MONTHLY_JOBS, "nom");

export type PlanLimits = {
  jobsPerMonth: number;
  activeDays: number;
  invitationsPerMonth: number;
  // 0 = مش متاح في الباقة دي
  contactRevealsPerMonth: number;
  featured: boolean;
};

export const FREE_PLAN_LIMITS: PlanLimits = {
  jobsPerMonth: FREE_PLAN_MONTHLY_JOBS,
  activeDays: 30,
  invitationsPerMonth: 5,
  contactRevealsPerMonth: 0,
  featured: false,
};

export const PREMIUM_PLAN_LIMITS: PlanLimits = {
  jobsPerMonth: PREMIUM_PLAN_MONTHLY_JOBS,
  activeDays: 60,
  invitationsPerMonth: 30,
  contactRevealsPerMonth: 30,
  featured: true,
};
