import type { Article } from "./types";
import { article as cvArticle } from "./cv-article";
import { article as interviewArticle } from "./interview-questions";
import { article as fakeJobsArticle } from "./avoid-fake-jobs";
import { article as jobSearchArticle } from "./how-to-search-for-a-job";
import { article as salaryArticle } from "./salary-negotiation";
import { article as jobAdArticle } from "./how-to-write-a-job-ad";
import { article as first90DaysArticle } from "./first-90-days-at-a-new-job";
import { article as laborLawArticle } from "./labor-law-worker-rights";
import { article as freshGraduatesArticle } from "./jobs-for-fresh-graduates";
import { article as socialInsuranceArticle } from "./social-insurance-rights";
import { article as employmentContractArticle } from "./employment-contract-checklist";
import { article as careerChangeArticle } from "./changing-career-field";
import { article as terminationRightsArticle } from "./probation-and-termination-rights";
import { article as resignArticle } from "./how-to-resign-professionally";
import { article as linkedinArticle } from "./linkedin-profile-guide";
import { article as screeningArticle } from "./how-to-screen-job-applicants";
import { article as onboardingArticle } from "./employee-onboarding-first-90-days";
import { article as overtimeArticle } from "./overtime-pay-egypt-labor-law";
import { article as employerObligationsArticle } from "./employer-obligations-egypt-labor-law";
import { article as leaveRightsArticle } from "./leave-rights-egypt-labor-law";
import { article as endingEmploymentArticle } from "./ending-employment-employer-guide";
import { article as salesCsInterviewArticle } from "./sales-customer-service-interview-questions";
import { article as applicationMessageArticle } from "./job-application-message-whatsapp-email";
import { article as fairSalaryArticle } from "./how-to-set-fair-salary-small-business";
import { article as factoryJobsArticle } from "./factory-jobs-industrial-zones-egypt";
import { article as flexibleWorkArticle } from "./remote-part-time-flexible-work-egypt-labor-law";
import { article as minimumWageArticle } from "./minimum-wage-private-sector-egypt";
import { article as payslipArticle } from "./how-to-read-payslip-egypt";
import { article as noticePeriodArticle } from "./notice-period-egypt-labor-law";
import { article as insurancePrintArticle } from "./social-insurance-print-egypt";
import { article as accountantInterviewArticle } from "./accountant-interview-questions";
import { article as factoryInterviewArticle } from "./factory-worker-interview-questions";
import { article as hrInterviewArticle } from "./hr-interview-questions";
import { article as oshDecreeArticle } from "./osh-decree-249-2026";
import { article as workingWomenArticle } from "./working-women-rights-egypt-labor-law";
import { article as kaabAmalArticle } from "./kaab-amal-egypt";
import { article as annualRaiseArticle } from "./annual-raise-private-sector-egypt";
import { article as laborCourtsArticle } from "./labor-courts-egypt-complaint-guide";
import { article as workInjuryArticle } from "./work-injury-egypt-rights";
import { article as endOfServiceGratuityArticle } from "./end-of-service-gratuity-egypt";
import { article as salaryDeductionsArticle } from "./salary-deductions-penalties-egypt";
import { article as absenceFromWorkArticle } from "./absence-from-work-egypt-labor-law";
import { article as experienceCertificateArticle } from "./experience-certificate-rights-egypt";
import { article as pensionTypesArticle } from "./pension-types-egypt-social-insurance";
import { article as trainingFundArticle } from "./training-fund-contribution-egypt";
import { article as salaryChanges2027Article } from "./salary-changes-january-2027-egypt";
import { article as hrChecklist2027Article } from "./hr-checklist-2027-egypt";
import { article as fixedTermRenewalArticle } from "./fixed-term-contract-renewal-egypt";
import { article as insuranceFormsArticle } from "./social-insurance-form-1-form-6-egypt";

// إضافة مقال جديد: اعمل ملف جديد في المجلد ده (انسخ cv-article.ts)، وضيف سطر import فوق
// وسطر في المصفوفة تحت. الترتيب هنا مش مهم، المقالات بتتعرض الأحدث الأول حسب date.
const allArticles: Article[] = [cvArticle, interviewArticle, fakeJobsArticle, jobSearchArticle, salaryArticle, jobAdArticle, first90DaysArticle, laborLawArticle, freshGraduatesArticle, socialInsuranceArticle, employmentContractArticle, careerChangeArticle, terminationRightsArticle, resignArticle, linkedinArticle, screeningArticle, onboardingArticle, overtimeArticle, employerObligationsArticle, leaveRightsArticle, endingEmploymentArticle, salesCsInterviewArticle, applicationMessageArticle, fairSalaryArticle, factoryJobsArticle, flexibleWorkArticle, minimumWageArticle, payslipArticle, noticePeriodArticle, insurancePrintArticle, accountantInterviewArticle, factoryInterviewArticle, hrInterviewArticle, oshDecreeArticle, workingWomenArticle, kaabAmalArticle, annualRaiseArticle, laborCourtsArticle, workInjuryArticle, endOfServiceGratuityArticle, salaryDeductionsArticle, absenceFromWorkArticle, experienceCertificateArticle, pensionTypesArticle, trainingFundArticle, salaryChanges2027Article, hrChecklist2027Article, fixedTermRenewalArticle, insuranceFormsArticle];

const slugs = new Set<string>();
for (const a of allArticles) {
  if (slugs.has(a.slug)) {
    throw new Error(`slug مكرر في content/articles: ${a.slug}`);
  }
  slugs.add(a.slug);
}

export const articles: Article[] = [...allArticles].sort((a, b) => b.date.localeCompare(a.date));

export function getArticle(slug: string): Article | undefined {
  return articles.find((a) => a.slug === slug);
}

// آخر تعديل: updatedAt لو موجود وأحدث من تاريخ النشر، وإلا تاريخ النشر نفسه
export function articleModifiedDate(a: Article): string {
  return a.updatedAt && a.updatedAt > a.date ? a.updatedAt : a.date;
}

// مقالات ذات صلة: نفس التصنيف الأول (من الأحدث)، وبعدين الأحدث من الباقي، من غير المقال نفسه
export function getRelatedArticles(slug: string, count = 3): Article[] {
  const current = getArticle(slug);
  const others = articles.filter((a) => a.slug !== slug);
  const sameCategory = current?.category ? others.filter((a) => a.category === current.category) : [];
  const rest = others.filter((a) => !sameCategory.includes(a));
  return [...sameCategory, ...rest].slice(0, count);
}

// أحدث المقالات (اختياري: تصنيف معيّن) — articles مترتبة من الأحدث أصلًا
export function getLatestArticles(count: number, category?: Article["category"]): Article[] {
  return (category ? articles.filter((a) => a.category === category) : articles).slice(0, count);
}

// UTC صريح عشان التاريخ ميتزحزحش يوم حسب منطقة السيرفر وقت الـbuild.
export function formatArticleDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
