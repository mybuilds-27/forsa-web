// onNewJobReport وadminDeleteEmployer الفعليين من index.js على Firestore/Auth/Storage وهميين: من غير emulator ولا بيانات حقيقية ولا
// أي إيميل بيتبعت. الـsnapshots (__snapshots__/indexUnchanged.test.js.snap) اتسجلت على الكود قبل ميزة روابط الشركة، فأي فرق في
// بلاغ الوظيفة العادي أو في حذف صاحب العمل بيفشّل الاختبار. التشغيل: من فولدر functions: npx jest test/indexUnchanged.test.js
process.env.RESEND_API_KEY = "test-key";
const { FakeFirestore, FakeAuth } = require("./fakeFirestore");

let mockDb, mockAuth, mockPushes, mockDeletedPrefixes;
jest.mock("firebase-admin/firestore", () => ({
  ...jest.requireActual("firebase-admin/firestore"),
  getFirestore: () => mockDb,
  FieldValue: { serverTimestamp: () => "<now>", increment: (n) => `<+${n}>`, delete: () => "<delete>" },
}));
jest.mock("firebase-admin/auth", () => ({ getAuth: () => mockAuth }));
jest.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => (mockPushes.push(m), { responses: m.tokens.map(() => ({ success: true })) }) }),
}));
jest.mock("firebase-admin/storage", () => ({
  getStorage: () => ({ bucket: () => ({ deleteFiles: async (o) => void mockDeletedPrefixes.push(o.prefix) }) }),
}));
const { onNewJobReport, adminDeleteEmployer } = require("../index");

const REPORT_ADMIN = "mohamedzakaria2727@gmail.com";
const EMP = "employerUid0000000000001";
const OTHER = "employerUid0000000000002";
let emails;

const dump = () => Object.fromEntries([...mockDb._docs].filter(([, e]) => e.data !== undefined).map(([p, e]) => [p, e.data]).sort(([a], [b]) => (a < b ? -1 : 1)));
const quotaKey = (path) => path.replace(/\d{4}-\d{2}(-\d{2})?/, "<date>");

beforeEach(() => {
  mockDb = new FakeFirestore();
  mockAuth = new FakeAuth({ reportAdmin: { email: REPORT_ADMIN }, [EMP]: { email: "hr@example.test" } });
  mockPushes = [];
  mockDeletedPrefixes = [];
  emails = [];
  global.fetch = jest.fn(async (url, init) => (emails.push({ url, method: init.method, ...JSON.parse(init.body) }), { ok: true, status: 200, text: async () => "" }));
});

const JOB_REPORT = { jobId: "job1", employerId: EMP, jobTitle: "محاسب <عام>", reason: "معلومات الوظيفة غلط", details: "تفاصيل & تجربة", reporterId: null, createdAt: "x" };

async function sendReport(report) {
  mockDb.seed("users/reportAdmin/fcmTokens/token1", { x: 1 });
  await onNewJobReport.run({ data: { data: () => report }, params: { reportId: "r1" } });
  const docs = Object.fromEntries(Object.entries(dump()).map(([p, d]) => [quotaKey(p), d]));
  return { emails, pushes: mockPushes, docs };
}

describe("onNewJobReport: بلاغ وظيفة عادي زي الأول بالظبط", () => {
  test("بلاغ كامل", async () => {
    expect(await sendReport(JOB_REPORT)).toMatchSnapshot();
  });
  // بلاغ الشركة نفس الشكل بنصوص الشركة ولينك صفحتها، ومفيش أي ذكر لوظيفة
  test("بلاغ شركة", async () => {
    const out = await sendReport({ type: "company", jobId: "", employerId: EMP, jobTitle: "شركة <تجربة>", reason: "رابط مضلل", details: "", reporterId: null });
    expect(out.emails).toHaveLength(1);
    const { to, subject, html, text } = out.emails[0];
    expect(to).toBe(REPORT_ADMIN);
    expect(subject).toBe("🚩 بلاغ عن شركة: شركة <تجربة>");
    for (const body of [html, text]) {
      expect(body).toContain(`https://www.elshoghl.com/companies/${EMP}`);
      expect(body).not.toMatch(/\/jobs\/|وظيفة|undefined/);
    }
    expect(html).toContain("شركة &lt;تجربة&gt;");
    expect(out.pushes[0].notification).toEqual({ title: "🚩 بلاغ عن شركة", body: 'بلاغ جديد عن شركة "شركة <تجربة>"' });
  });
  test("بلاغ شركة بمعرّف مزيف: اللينك بيفضل على صفحة شركة في موقعنا", async () => {
    const out = await sendReport({ type: "company", employerId: '../x"><a href="https://evil.test', jobTitle: "x", reason: "y" });
    expect(out.emails[0].html).toContain('href="https://www.elshoghl.com/companies/..%2Fx%22%3E%3Ca%20href%3D%22https%3A%2F%2Fevil.test"');
  });
  test("من غير تفاصيل ولا عنوان ولا سبب", async () => {
    expect(await sendReport({ jobId: "job1", employerId: EMP, reporterId: "u1", createdAt: "x" })).toMatchSnapshot();
  });
});

function seedEmployers() {
  for (const [uid, n] of [[EMP, 1], [OTHER, 2]]) {
    mockDb.seed(`employers/${uid}`, { companyName: `شركة ${n}`, plan: "free" });
    mockDb.seed(`employers/${uid}/private/contact`, { phone: "0100000000" + n });
    mockDb.seed(`users/${uid}`, { userType: "employer" });
    mockDb.seed(`users/${uid}/fcmTokens/t${n}`, { x: 1 });
    mockDb.seed(`job_posts/job${n}`, { employerId: uid, title: "وظيفة" });
    mockDb.seed(`job_posts/job${n}/private/contact`, { contactValue: "x" });
    mockDb.seed(`job_views/job${n}`, { count: 3 });
    mockDb.seed(`job_contact_views/job${n}/viewers/s1`, { fullName: "x" });
    mockDb.seed(`applications/job${n}_s1`, { employerId: uid, seekerId: "s1" });
    mockDb.seed(`invitations/i${n}`, { employerId: uid });
    mockDb.seed(`contact_reveals/c${n}`, { employerId: uid });
    mockDb.seed(`job_reports/r${n}`, { employerId: uid });
    mockDb.seed(`notifications/n${n}`, { userId: uid });
    mockDb.seed(`saved_jobs/s1_job${n}`, { seekerId: "s1", jobId: `job${n}` });
    mockDb.seed(`employer_company/${uid}`, { companyKey: OTHER });
    mockDb.seed(`company_public/${uid}`, { companyKey: OTHER });
  }
  mockDb.seed(`companies/${OTHER}`, { members: [OTHER, EMP], bannedByCompany: [], banned: false });
}
const deleteEmployer = (auth) =>
  adminDeleteEmployer.run({ auth: auth || { uid: "reportAdmin", token: { email: REPORT_ADMIN, email_verified: true } }, data: { employerId: EMP, confirmCompanyName: "شركة 1" } });
const outcome = (result) => ({ result, docs: dump(), authCalls: mockAuth.calls, prefixes: mockDeletedPrefixes });

describe("adminDeleteEmployer", () => {
  test("كل اللي بيتمسح واللي بيفضل زي الأول بالظبط", async () => {
    seedEmployers();
    expect(outcome(await deleteEmployer())).toMatchSnapshot();
  });

  const LINK_DOCS = (uid) => [`company_links/${uid}`, `company_link_reviews/${uid}`];
  function seedLinks() {
    for (const uid of [EMP, OTHER]) LINK_DOCS(uid).forEach((p) => mockDb.seed(p, { websiteURL: "https://example.test/" }));
  }
  test("مستندين الروابط بيتمسحوا لصاحب العمل ده بس، وكل حاجة تانية نفس النتيجة من غيرهم بالظبط", async () => {
    seedEmployers();
    const plain = outcome(await deleteEmployer());
    mockDb = new FakeFirestore();
    mockAuth = new FakeAuth({ reportAdmin: { email: REPORT_ADMIN }, [EMP]: { email: "hr@example.test" } });
    mockDeletedPrefixes = [];
    seedEmployers();
    seedLinks();
    const withLinks = outcome(await deleteEmployer());
    for (const p of LINK_DOCS(EMP)) expect(withLinks.docs).not.toHaveProperty([p]);
    for (const p of LINK_DOCS(OTHER)) {
      expect(withLinks.docs[p]).toEqual({ websiteURL: "https://example.test/" });
      delete withLinks.docs[p];
    }
    expect(withLinks).toEqual(plain);
  });
  test("مش أدمن: مفيش أي حاجة بتتمسح", async () => {
    seedEmployers();
    seedLinks();
    const before = dump();
    await expect(deleteEmployer({ uid: EMP, token: { email: "hr@example.test", email_verified: true } })).rejects.toMatchObject({ code: "permission-denied" });
    expect(dump()).toEqual(before);
  });
});
