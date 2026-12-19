// شبكة أمان (من غير شبكة ولا Firebase): الحقول اللي PostJobTab.tsx بيبعتها لـsubmitJobPost (buildJobPostFields +
// toSubmitJobPostPayload في src/lib/jobPostData.ts) لازم تعدّي validateJobInput بتاع السيرفر
// (functions/submitJobPost.js) من غير أي تعديل. لو الاختبار ده فشل، النشر الجديد هيترفض بـinvalid-argument.
//
// التشغيل (Node 24، بيقرا ملف TypeScript مباشرة): node --test web-next/scripts/test-job-post-data.mjs
// محتاج functions/node_modules متسطّب (firebase-functions وfirebase-admin بيتحمّلوا مع submitJobPost.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildJobPostFields, toSubmitJobPostPayload, SERVER_OWNED_JOB_KEYS } from "../src/lib/jobPostData.ts";

const require = createRequire(import.meta.url);
const { validateJobInput } = require("../../functions/submitJobPost.js");

const JOB_ID = "AbCdEfGhIjKlMnOpQrSt"; // 20 حرف، نفس شكل doc(collection(...)).id

const NUMBER_KEYS = [
  "minExperience", "maxExperience", "vacancies", "salaryFrom", "salaryTo",
  "hoursPerDay", "daysOffPerMonth", "ageFrom", "ageTo",
];

// حالة الفورم بعد resetForm() + الحقول المطلوبة بس
function baseForm(overrides = {}) {
  return {
    companyName: "شركة اختبار",
    showCompanyName: true,
    title: "محاسب",
    specSelect: "محاسبة ومالية",
    keywords: [],
    jobType: "full_time",
    jobLevel: "",
    minExperience: "",
    maxExperience: "",
    governorate: "القاهرة",
    citySelect: "",
    cityOther: "",
    vacancies: "1",
    salaryNegotiable: false,
    salaryFrom: "",
    salaryTo: "",
    showSalary: true,
    description: "",
    hoursPerDay: "",
    daysOffPerMonth: "",
    socialInsurance: "",
    privateHealthInsurance: "",
    transportationAvailable: "",
    transportationAreas: "",
    housingForExpats: "",
    ageFrom: "",
    ageTo: "",
    needsCar: "",
    educationRequirement: "",
    educationField: "",
    educationFieldAllowed: false,
    requirements: "",
    receiveMethod: "platform",
    contactMethod: "",
    contactValue: "",
    additionalBenefits: "",
    screeningQuestions: [],
    ...overrides,
  };
}

const FREE_CTX = { employerId: "uid_free_employer", currentPlan: "free", keepAdminFeatured: false };
const PREMIUM_CTX = { employerId: "uid_premium_employer", currentPlan: "premium", keepAdminFeatured: false };

const CASES = {
  "a) platform apply, all optional numbers empty": [baseForm(), FREE_CTX],
  "b) contact via whatsapp with a number": [
    baseForm({ receiveMethod: "contact", contactMethod: "whatsapp", contactValue: "01000000000" }),
    FREE_CTX,
  ],
  "c) salary negotiable (salaryFrom/To empty)": [
    baseForm({ salaryNegotiable: true, salaryFrom: "", salaryTo: "", showSalary: false }),
    FREE_CTX,
  ],
  "d) all optional fields filled": [
    baseForm({
      keywords: ["كلمة1", "كلمة2", "كلمة3", "كلمة4", "كلمة5", "كلمة6", "كلمة7", "كلمة8"],
      jobLevel: "mid",
      minExperience: "2",
      maxExperience: "5",
      citySelect: "other",
      cityOther: "  مدينة نصر  ",
      vacancies: "3",
      salaryFrom: "8000",
      salaryTo: "12000",
      description: "وصف الوظيفة",
      hoursPerDay: "8",
      daysOffPerMonth: "4",
      socialInsurance: "yes",
      privateHealthInsurance: "yes",
      transportationAvailable: "yes",
      transportationAreas: "المعادي",
      housingForExpats: "no",
      ageFrom: "22",
      ageTo: "35",
      needsCar: "no",
      educationRequirement: "bachelor",
      educationField: "ت".repeat(60),
      educationFieldAllowed: true,
      requirements: "إجادة Excel",
      additionalBenefits: "مكافآت",
      screeningQuestions: [
        { id: "q1", text: "ما سنوات خبرتك؟", type: "number", required: true },
        { id: "q2", text: "لماذا تريد هذه الوظيفة؟", type: "text", required: false },
      ],
    }),
    FREE_CTX,
  ],
  "e) premium employer form state": [
    baseForm({ minExperience: "0", maxExperience: "0", daysOffPerMonth: "0" }),
    PREMIUM_CTX,
  ],
};

for (const [name, [form, ctx]] of Object.entries(CASES)) {
  test(name, () => {
    const fields = buildJobPostFields(form, ctx);
    const payload = toSubmitJobPostPayload(fields, JOB_ID);

    // مفيش ولا مفتاح من اللي السيرفر بيحددها
    for (const key of SERVER_OWNED_JOB_KEYS) assert.ok(!(key in payload), `server-owned key sent: ${key}`);
    assert.equal(payload.jobId, JOB_ID);

    // كل حقل رقمي رقم أو null، أبدًا نص
    for (const key of NUMBER_KEYS) {
      const v = payload[key];
      assert.ok(v === null || (typeof v === "number" && Number.isFinite(v)), `${key} must be number|null, got ${JSON.stringify(v)}`);
    }

    // validateJobInput بيرمي HttpsError لو أي حقل مرفوض
    const validated = validateJobInput(payload);

    // السيرفر بيكتب نفس القيم اللي العميل بعتها (مفيش حقل اتغيّر أو اتشال في السكة)
    for (const [key, value] of Object.entries(validated)) {
      assert.deepEqual(value, payload[key], `server would store a different ${key}`);
    }
  });
}

test("featured/employerId still built for the edit path (client write)", () => {
  const premium = buildJobPostFields(baseForm(), PREMIUM_CTX);
  assert.equal(premium.featured, true);
  assert.equal(premium.isActive, true);
  assert.equal(premium.employerId, PREMIUM_CTX.employerId);
  const adminFeatured = buildJobPostFields(baseForm(), { ...FREE_CTX, keepAdminFeatured: true });
  assert.equal(adminFeatured.featured, true);
  assert.equal(buildJobPostFields(baseForm(), FREE_CTX).featured, false);
});
