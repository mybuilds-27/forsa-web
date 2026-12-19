// بيانات مستند job_posts من حالة فورم PostJobTab.tsx — دالة pure (من غير Firebase ولا React)، بيستخدمها
// مسار التعديل (batch.update من العميل) ومسار النشر الجديد (callable submitJobPost) عشان الاتنين يبعتوا نفس
// القيم بالظبط. ترتيب المفاتيح نفس postData القديمة في PostJobTab.tsx.
//
// الحقول اللي السيرفر بيحددها بنفسه في النشر الجديد (SERVER_OWNED_JOB_KEYS) بتتشال بـtoSubmitJobPostPayload
// قبل النداء — functions/submitJobPost.js بيحسبها من الباقة والحساب، ومش بيقبلها من العميل.
// الاختبار: node web-next/scripts/test-job-post-data.mjs (بيشغّل validateJobInput بتاع السيرفر على الناتج).

export type JobScreeningQuestion = { id: string; text: string; type: "text" | "number"; required: boolean };

// قيم الفورم زي ما هي في الـstate (الأرقام نصوص من input type="number")
export type JobPostFormState = {
  companyName: string;
  showCompanyName: boolean;
  title: string;
  specSelect: string;
  keywords: string[];
  jobType: string;
  jobLevel: string;
  minExperience: string;
  maxExperience: string;
  governorate: string;
  citySelect: string;
  cityOther: string;
  vacancies: string;
  salaryNegotiable: boolean;
  salaryFrom: string;
  salaryTo: string;
  showSalary: boolean;
  description: string;
  hoursPerDay: string;
  daysOffPerMonth: string;
  socialInsurance: string;
  privateHealthInsurance: string;
  transportationAvailable: string;
  transportationAreas: string;
  housingForExpats: string;
  ageFrom: string;
  ageTo: string;
  needsCar: string;
  educationRequirement: string;
  educationField: string;
  // التخصص الدراسي بيتبعت بس لو المؤهل المختار بيسمح بيه (JOB_EDUCATION_FIELD_KEYS)
  educationFieldAllowed: boolean;
  requirements: string;
  receiveMethod: "platform" | "contact";
  contactMethod: string;
  contactValue: string;
  additionalBenefits: string;
  screeningQuestions: JobScreeningQuestion[];
};

export type JobPostContext = {
  // صاحب الوظيفة: uid الحالي في النشر، وemployerId الأصلي للوظيفة في التعديل (الأدمن بيعدّل وظايف شركات تانية)
  employerId: string;
  // الباقة الحية من employers/{employerId}.plan وقت الحفظ
  currentPlan: string;
  // وقت التعديل بس: الأدمن ميّز الوظيفة يدويًا (featuredByAdmin على المستند الحالي) فلازم featured تفضل true
  keepAdminFeatured: boolean;
};

export function buildJobPostFields(f: JobPostFormState, ctx: JobPostContext) {
  const city = f.citySelect === "other" ? f.cityOther.trim() : f.citySelect;
  return {
    employerId: ctx.employerId,
    companyName: f.companyName,
    showCompanyName: f.showCompanyName,
    title: f.title,
    specialization: f.specSelect,
    keywords: f.keywords,
    jobType: f.jobType,
    jobLevel: f.jobLevel,
    minExperience: f.minExperience ? Number(f.minExperience) : null,
    maxExperience: f.maxExperience ? Number(f.maxExperience) : null,
    governorate: f.governorate,
    city,
    vacancies: Number(f.vacancies || 1),
    salaryNegotiable: f.salaryNegotiable,
    salaryFrom: f.salaryNegotiable ? null : (f.salaryFrom ? Number(f.salaryFrom) : null),
    salaryTo: f.salaryNegotiable ? null : (f.salaryTo ? Number(f.salaryTo) : null),
    showSalary: f.showSalary,
    description: f.description,
    hoursPerDay: f.hoursPerDay ? Number(f.hoursPerDay) : null,
    daysOffPerMonth: f.daysOffPerMonth ? Number(f.daysOffPerMonth) : null,
    socialInsurance: f.socialInsurance,
    privateHealthInsurance: f.privateHealthInsurance,
    transportationAvailable: f.transportationAvailable,
    transportationAreas: f.transportationAreas || "",
    housingForExpats: f.housingForExpats,
    ageFrom: f.ageFrom ? Number(f.ageFrom) : null,
    ageTo: f.ageTo ? Number(f.ageTo) : null,
    needsCar: f.needsCar || "",
    educationRequirement: f.educationRequirement || "",
    educationField: f.educationFieldAllowed ? f.educationField.replace(/\s+/g, " ").trim() : "",
    requirements: f.requirements || "",
    receiveMethod: f.receiveMethod,
    contactMethod: f.receiveMethod === "contact" ? f.contactMethod : "",
    contactValue: f.receiveMethod === "contact" ? f.contactValue : "",
    additionalBenefits: f.additionalBenefits || "",
    screeningQuestions: f.screeningQuestions,
    featured: ctx.currentPlan === "premium" || ctx.keepAdminFeatured,
    isActive: true,
  };
}

export type JobPostFields = ReturnType<typeof buildJobPostFields>;

// مفاتيح بيحددها السيرفر في submitJobPost (صاحب الوظيفة من التوكن، والتمييز والمدة من الباقة، والتواريخ)
export const SERVER_OWNED_JOB_KEYS = ["employerId", "featured", "isActive", "expiresAt", "createdAt", "updatedAt"] as const;

export function toSubmitJobPostPayload(fields: Record<string, unknown>, jobId: string): Record<string, unknown> {
  const payload: Record<string, unknown> = { jobId };
  for (const [key, value] of Object.entries(fields)) {
    if ((SERVER_OWNED_JOB_KEYS as readonly string[]).includes(key)) continue;
    payload[key] = value;
  }
  return payload;
}
