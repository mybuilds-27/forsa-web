// onCompanyWebsitePending الفعلي من index.js على Firestore/Auth وهميين: من غير emulator ولا بيانات حقيقية ولا أي إيميل بيتبعت.
// كل كتابة على company_link_reviews (من submitCompanyLinks وadminReview وadminClear الحقيقيين) بتشغّل الـtrigger بقبل وبعد،
// زي Firestore. التشغيل: من فولدر functions: npx jest test/companyWebsitePending.test.js
process.env.RESEND_API_KEY = "test-key";
const { FakeFirestore, FakeAuth } = require("./fakeFirestore");

let mockDb, mockAuth, mockPushes;
const mockLogs = [];
jest.mock("firebase-functions/logger", () => {
  const log = (...args) => void mockLogs.push(args.map((a) => a?.stack || JSON.stringify(a)).join(" "));
  return { ...jest.requireActual("firebase-functions/logger"), info: log, warn: log, error: log };
});
jest.mock("firebase-admin/firestore", () => ({
  ...jest.requireActual("firebase-admin/firestore"),
  getFirestore: () => mockDb,
  FieldValue: { serverTimestamp: () => "<now>", increment: (n) => `<+${n}>`, delete: () => "<delete>" },
}));
jest.mock("firebase-admin/auth", () => ({ getAuth: () => mockAuth }));
jest.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ sendEachForMulticast: async (m) => (mockPushes.push(m), { responses: m.tokens.map(() => ({ success: true })) }) }),
}));
const { onCompanyWebsitePending } = require("../index");
const { createCompanyLinks, deleteCompanyLinks, isNewPendingWebsite } = require("../companyLinks");

const ADMIN = "mohamedzakaria2727@gmail.com";
const REVIEW = "company_link_reviews/emp1";
const SITE = "https://example.test/";
const FACEBOOK = "https://www.facebook.com/company";
let emails, writes, api;

beforeEach(() => {
  mockLogs.length = 0;
  writes = [];
  mockDb = new FakeFirestore();
  const write = mockDb._write.bind(mockDb);
  mockDb._write = (path, data) => {
    if (path === REVIEW) writes.push([mockDb._read(path), data && { ...data }]);
    write(path, data);
  };
  mockAuth = new FakeAuth({ reportAdmin: { email: ADMIN } });
  mockPushes = [];
  emails = [];
  global.fetch = jest.fn(async (_url, init) => (emails.push(JSON.parse(init.body)), { ok: true, status: 200, text: async () => "" }));
  mockDb.seed("employers/emp1", { companyName: "شركة تجربة" });
  mockDb.seed("users/reportAdmin/fcmTokens/token1", { x: 1 });
  api = createCompanyLinks({ getDb: () => mockDb, isUnsafe: async () => false, assertAdminCaller: () => {}, logger: { info() {} } });
});

const fire = (before, after) => onCompanyWebsitePending.run({ data: { before: { data: () => before }, after: { data: () => after } }, params: { uid: "emp1" } });
const notifications = () => [...mockDb._docs].filter(([p, e]) => p.startsWith("notifications/") && e.data).map(([, e]) => e.data);
const sent = () => [emails.length, mockPushes.length, notifications().length];
// بينفّذ العملية ويشغّل الـtrigger على كل كتابة حصلت، ويرجّع عدد [إيميل، push، إشعار] الجديد
async function after(action) {
  const start = sent();
  writes.length = 0;
  await action();
  const happened = writes.splice(0);
  expect(happened.length).toBeGreaterThan(0);
  for (const [b, a] of happened) await fire(b, a);
  return sent().map((n, i) => n - start[i]);
}
const save = (links) => api.submitCompanyLinks({ auth: { uid: "emp1" }, data: { websiteURL: "", facebookURL: "", linkedinURL: "", instagramURL: "", ...links } });
const review = (decision, websiteURL = SITE) => api.adminReviewCompanyWebsite({ auth: { uid: "a" }, data: { uid: "emp1", websiteURL, decision } });
const clear = () => api.adminClearCompanyLinks({ auth: { uid: "a" }, data: { uid: "emp1" } });
const ONCE = [1, 1, 1];
const NONE = [0, 0, 0];

describe("بيبعت مرة واحدة لكل موقع جديد مستني مراجعة", () => {
  test("أول حفظ (كتابتين على نفس المستند: العداد وبعدين الموقع)", async () => {
    expect(await after(() => save({ websiteURL: SITE }))).toEqual(ONCE);
  });
  test("موقع تاني بدل اللي لسه مستني", async () => {
    await after(() => save({ websiteURL: SITE }));
    expect(await after(() => save({ websiteURL: "https://new.test/" }))).toEqual(ONCE);
  });
  test.each(["approve", "reject"])("موقع جديد بعد %s", async (decision) => {
    await after(() => save({ websiteURL: SITE }));
    await after(() => review(decision));
    expect(await after(() => save({ websiteURL: "https://new.test/" }))).toEqual(ONCE);
  });
});

describe("مبيبعتش", () => {
  test.each(["approve", "reject"])("%s", async (decision) => {
    await after(() => save({ websiteURL: SITE }));
    expect(await after(() => review(decision))).toEqual(NONE);
  });
  test("مسح الأدمن لروابط الشركة، ولا حفظ نفس الموقع المرفوض بعده", async () => {
    await after(() => save({ websiteURL: SITE }));
    expect(await after(clear)).toEqual(NONE);
    expect(await after(() => save({ websiteURL: SITE, facebookURL: FACEBOOK }))).toEqual(NONE);
  });
  test("صاحب العمل شال الموقع، وحذف الحساب", async () => {
    await after(() => save({ websiteURL: SITE }));
    expect(await after(() => save({ facebookURL: FACEBOOK }))).toEqual(NONE);
    await after(() => save({ websiteURL: SITE }));
    expect(await after(() => deleteCompanyLinks(mockDb, "emp1"))).toEqual(NONE);
  });
  test("السوشيال بس اتغيّر والموقع لسه مستني", async () => {
    await after(() => save({ websiteURL: SITE }));
    expect(await after(() => save({ websiteURL: SITE, facebookURL: FACEBOOK }))).toEqual(NONE);
  });
  test("سوشيال من غير موقع خالص", async () => {
    expect(await after(() => save({ facebookURL: FACEBOOK }))).toEqual(NONE);
  });
  test("pending من غير رابط، أو حدث من غير بيانات", async () => {
    expect(isNewPendingWebsite(undefined, { websiteStatus: "pending" })).toBe(false);
    await onCompanyWebsitePending.run({ data: undefined, params: { uid: "emp1" } });
    expect(sent()).toEqual(NONE);
  });
});

describe("المحتوى", () => {
  const pending = (websiteURL = SITE) => fire(undefined, { websiteURL, websiteStatus: "pending" });
  // الرابط من غير المسافات صفرية العرض اللي بتمنع برنامج البريد يحوّله للينك
  const shown = (s) => s.replaceAll("\u200B", "");

  test("الإشعار والـpush والإيميل", async () => {
    await pending();
    const message = "رابط موقع جديد بانتظار المراجعة: شركة تجربة";
    expect(notifications()).toEqual([{ userId: "reportAdmin", type: "company_website_pending_admin", message, link: "/admin", read: false, createdAt: "<now>" }]);
    expect(mockPushes).toHaveLength(1);
    expect(mockPushes[0]).toMatchObject({ tokens: ["token1"], notification: { title: "🔗 رابط موقع بانتظار المراجعة", body: message }, webpush: { fcmOptions: { link: "https://www.elshoghl.com/admin" } } });
    expect(emails).toHaveLength(1);
    const { to, subject, html, text } = emails[0];
    expect(to).toBe(ADMIN);
    expect(subject).toBe("🔗 رابط موقع بانتظار المراجعة: شركة تجربة");
    for (const body of [html, text]) {
      expect(body).toContain("شركة تجربة");
      expect(shown(body)).toContain(SITE);
      expect(body).not.toContain("undefined");
    }
    expect(html).toContain('<a href="https://www.elshoghl.com/admin"');
    expect(text).toContain("https://www.elshoghl.com/admin");
  });
  test("رابط الشركة نص مش لينك", async () => {
    await pending();
    const { html, text } = emails[0];
    expect([...shown(html).matchAll(/href="([^"]*)"/g)].map((m) => m[1]).filter((h) => h.includes("example.test"))).toEqual([]);
    for (const body of [html, text]) expect(body).not.toMatch(/https:\/\/example|example\.test/);
  });
  test("كل القيم بتتهرّب في الـHTML", async () => {
    mockDb.seed("employers/emp1", { companyName: `<img src=x onerror="a()">\n & 'شركة'` });
    await pending(`https://example.test/?a=1&b="><script>x</script>'`);
    const { html, subject } = emails[0];
    expect(html).not.toMatch(/<img src=x|<script/);
    expect(html).toContain("&lt;img src=x onerror=&quot;a()&quot;&gt; &amp; &#39;شركة&#39;");
    expect(shown(html)).toContain("https://example.test/?a=1&amp;b=&quot;&gt;&lt;script&gt;x&lt;/script&gt;&#39;");
    expect(subject).not.toContain("\n");
  });
  test.each([["من غير اسم", {}], ["اسم فاضي", { companyName: "  " }], ["من غير مستند", undefined]])("%s = «شركة»", async (_name, employer) => {
    mockDb.seed("employers/emp1", employer);
    await pending();
    expect(emails[0].subject).toBe("🔗 رابط موقع بانتظار المراجعة: شركة");
    expect(notifications()[0].message).toBe("رابط موقع جديد بانتظار المراجعة: شركة");
  });
});

describe("الحصة والأخطاء", () => {
  const pending = () => fire(undefined, { websiteURL: SITE, websiteStatus: "pending" });
  const noLinkInLogs = () => expect(mockLogs.join("\n")).not.toContain("example.test");

  test("حصة الإيميلات خلصت: الإشعار والـpush بس", async () => {
    mockDb.seed(`email_quota/day-${new Date().toISOString().slice(0, 10)}`, { count: 15 });
    await pending();
    expect(sent()).toEqual([0, 1, 1]);
    noLinkInLogs();
  });
  test("الإيميل فشل: الإشعار والـpush بيوصلوا", async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, text: async () => "x" }));
    await pending();
    global.fetch = jest.fn(async () => Promise.reject(new Error("network")));
    await pending();
    expect(sent()).toEqual([0, 2, 2]);
    expect(mockLogs).toHaveLength(2);
    noLinkInLogs();
  });
  test("حساب الأدمن مش موجود: الإيميل بيتبعت", async () => {
    mockAuth = new FakeAuth();
    await pending();
    expect(sent()).toEqual([1, 0, 0]);
    expect(mockLogs).toHaveLength(1);
    noLinkInLogs();
  });
});
