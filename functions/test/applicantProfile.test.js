// اختبارات إخفاء أسماء الشركات والراتب المتوقع في getApplicantProfileForAutoCV على الدالة الفعلية من index.js مع Firestore وهمي
// (fakeFirestore.js): من غير emulator ولا بيانات حقيقية. التشغيل: من فولدر functions: npx jest test/applicantProfile.test.js
const { FakeFirestore } = require("./fakeFirestore");

let mockDb;
jest.mock("firebase-admin/firestore", () => ({ ...jest.requireActual("firebase-admin/firestore"), getFirestore: () => mockDb }));
const { getApplicantProfileForAutoCV } = require("../index");

const SEEKER = "seekerUid000000000000001";
const EMPLOYER = { uid: "employerUid0000000000001", token: { email: "hr@example.test" } };
const OTHER_EMPLOYER = { uid: "employerUid0000000000002", token: { email: "hr2@example.test" } };
const ADMIN = { uid: "adminUid", token: { email: "elshoghl27@gmail.com", email_verified: true } };
const JOB_1 = { jobTitle: "محاسب", titleEn: "Accountant", fromDate: "2020-01", toDate: "2022-05", isCurrent: false, responsibilities: "مراجعة الحسابات", responsibilitiesEn: "Reviewed accounts" };
const JOB_2 = { jobTitle: "مدير حسابات", fromDate: "2022-06", toDate: "", isCurrent: true, responsibilities: "" };
const STORED = [{ ...JOB_1, company: "شركة سرية", companyEn: "Secret Co" }, { ...JOB_2, company: "شركة تانية" }];

function seed(fields, privateFields = {}) {
  mockDb = new FakeFirestore();
  mockDb.seed(`job_seekers/${SEEKER}`, { fullName: "منى تجربة", bio: "نبذة", workExperience: STORED, ...fields });
  mockDb.seed(`job_seekers/${SEEKER}/private/contact`, { phone: "01000000001", email: "mona@example.test", ...privateFields });
  mockDb.seed(`applications/job1_${SEEKER}`, { employerId: EMPLOYER.uid, seekerId: SEEKER, jobPostId: "job1" });
}
const call = (auth) => getApplicantProfileForAutoCV.run({ auth, data: { seekerId: SEEKER } });

describe("getApplicantProfileForAutoCV: hideCompanyNames", () => {
  test("hidden: employer gets no company or companyEn, everything else stays", async () => {
    seed({ hideCompanyNames: true });
    const profile = await call(EMPLOYER);
    expect(profile.workExperience).toEqual([JOB_1, JOB_2]);
    expect(JSON.stringify(profile)).not.toMatch(/شركة|Secret/);
    expect(profile).toMatchObject({ fullName: "منى تجربة", bio: "نبذة", phone: "01000000001", email: "mona@example.test", hideCompanyNames: true });
  });

  test("hidden: the stored profile is not modified", async () => {
    seed({ hideCompanyNames: true });
    await call(EMPLOYER);
    expect(mockDb._read(`job_seekers/${SEEKER}`).workExperience).toEqual(STORED);
  });

  test("not hidden: employer gets company names", async () => {
    seed({ hideCompanyNames: false });
    expect((await call(EMPLOYER)).workExperience).toEqual(STORED);
  });

  test("missing field: employer gets company names", async () => {
    seed({});
    expect((await call(EMPLOYER)).workExperience).toEqual(STORED);
  });

  test("hidden: admin still gets company names", async () => {
    seed({ hideCompanyNames: true });
    expect((await call(ADMIN)).workExperience).toEqual(STORED);
  });

  test.each([["missing", undefined], ["empty", []], ["not a list", "x"], ["with a null row", [null]]])("hidden with work experience %s: no crash", async (_name, workExperience) => {
    seed({ hideCompanyNames: true, workExperience });
    expect((await call(EMPLOYER)).workExperience).toEqual(workExperience);
  });

  test("an employer the seeker did not apply to is still refused", async () => {
    seed({ hideCompanyNames: true });
    await expect(call(OTHER_EMPLOYER)).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("getApplicantProfileForAutoCV: expectedSalary", () => {
  test.each([["false", { showSalaryToEmployers: false }], ["missing", {}], ["not a real true", { showSalaryToEmployers: "true" }]])(
    "flag %s: employer gets no salary, from either doc",
    async (_name, flag) => {
      seed({ expectedSalary: 9000, ...flag });
      expect(await call(EMPLOYER)).not.toHaveProperty("expectedSalary");
      seed(flag, { expectedSalary: 9000 });
      const profile = await call(EMPLOYER);
      expect(profile).not.toHaveProperty("expectedSalary");
      expect(profile).toMatchObject({ fullName: "منى تجربة", phone: "01000000001", workExperience: STORED });
    }
  );

  test("shown: employer gets the salary", async () => {
    seed({ expectedSalary: 9000, showSalaryToEmployers: true });
    expect((await call(EMPLOYER)).expectedSalary).toBe(9000);
  });

  test("salary and company names are hidden independently", async () => {
    seed({ expectedSalary: 9000, showSalaryToEmployers: true, hideCompanyNames: true });
    expect(await call(EMPLOYER)).toMatchObject({ expectedSalary: 9000, workExperience: [JOB_1, JOB_2] });
  });

  test("hidden: admin gets the salary from the public doc or from private/contact", async () => {
    seed({ expectedSalary: 9000, showSalaryToEmployers: false });
    expect((await call(ADMIN)).expectedSalary).toBe(9000);
    seed({ showSalaryToEmployers: false }, { expectedSalary: 7000 });
    expect((await call(ADMIN)).expectedSalary).toBe(7000);
  });

  test("admin: the public value wins when the field exists, even null", async () => {
    seed({ expectedSalary: null }, { expectedSalary: 7000 });
    expect((await call(ADMIN)).expectedSalary).toBeNull();
  });

  test("admin: no salary anywhere stays absent", async () => {
    seed({});
    expect(await call(ADMIN)).not.toHaveProperty("expectedSalary");
  });
});
