// اختبارات renewJobPost على Firestore وهمي في الذاكرة (fakeFirestore.js): من غير emulator ولا أي بيانات حقيقية.
// التشغيل: من فولدر functions: npx jest test/renewJobPost.test.js
const { Timestamp } = require("firebase-admin/firestore");
const { FakeFirestore } = require("./fakeFirestore");
const { createRenewJobPost, cairoDateAr } = require("../renewJobPost");
const { hashKey } = require("../submitJobPost");

const NOW = new Date("2026-12-12T10:00:00Z");
const MONTH = "2026-12";
const ADMIN = "admin@example.test";
const DAY = 86400000;
const startOfCairoMonth = () => new Date("2026-11-30T22:00:00Z"); // بداية ديسمبر 2026 بتوقيت القاهرة
const at = (days) => Timestamp.fromMillis(NOW.getTime() + days * DAY);
const CREATED = at(-29);
const LIMIT_MSG = "وصلتم للحد الشهري للوظائف في باقتكم. يمكنكم التجديد بداية الشهر القادم أو الترقية للباقة المدفوعة.";

function setup() {
  const db = new FakeFirestore();
  const logs = [];
  const handler = createRenewJobPost({
    getDb: () => db,
    startOfCairoMonth,
    adminEmails: [ADMIN],
    logger: { warn: (msg, payload) => logs.push({ msg, payload }) },
    now: () => new Date(NOW.getTime()),
    serverTimestamp: () => Timestamp.fromDate(NOW),
  });
  const call = (uid, jobId = "j1", token = {}) =>
    handler({ auth: { uid, token: { email: `${uid}@example.test`, email_verified: true, ...token } }, data: { jobId } });
  const seedJob = (extra = {}, id = "j1") =>
    db.seed(`job_posts/${id}`, { employerId: "u1", title: "محاسب", isActive: false, featured: false, createdAt: CREATED, expiresAt: at(-1), ...extra });
  db.seed("employers/u1", { plan: "free" });
  return { db, logs, call, seedJob, handler, job: (id = "j1") => db.data(`job_posts/${id}`), usage: (key = "u1") => db.data(`companies/${key}/job_usage/${MONTH}`) };
}
const days = (job) => (job.expiresAt.toMillis() - NOW.getTime()) / DAY;
// بيتأكد كمان إن الوظيفة والعداد زي ما هم بعد الرفض
async function expectRefused(t, promise, code) {
  const before = [t.job(), t.usage()];
  const err = await promise.then(() => null, (e) => e);
  expect(err).toMatchObject({ code });
  expect([t.job(), t.usage()]).toEqual(before);
  return err;
}

describe("renewJobPost", () => {
  test("owner renews an expired free job: 30 days, active, usage +1, createdAt and other fields unchanged", async () => {
    const t = setup();
    t.seedJob();
    t.db.seed(`companies/u1/job_usage/${MONTH}`, { count: 1 });
    const res = await t.call("u1");
    const job = t.job();
    expect(res).toEqual({ jobId: "j1", expiresAtMillis: job.expiresAt.toMillis() });
    expect(days(job)).toBe(30);
    expect(job).toMatchObject({ employerId: "u1", title: "محاسب", isActive: true, featured: false, featuredByAdmin: false, renewCount: 1 });
    expect(job.renewedAt.toMillis()).toBe(NOW.getTime());
    expect(job.createdAt.toMillis()).toBe(CREATED.toMillis());
    expect(t.usage()).toMatchObject({ count: 2, month: MONTH, lastJobId: "j1" });
    expect(t.logs).toHaveLength(0);
  });

  test("premium: 60 days and featured; renewCount adds up", async () => {
    const t = setup();
    t.db.seed("employers/u1", { plan: "premium", planExpiresAt: at(40) });
    t.seedJob({ renewCount: 2 });
    await t.call("u1");
    expect(days(t.job())).toBe(60);
    expect(t.job()).toMatchObject({ featured: true, renewCount: 3 });
  });

  test("premium plan whose date has passed is treated as free", async () => {
    const t = setup();
    t.db.seed("employers/u1", { plan: "premium", planExpiresAt: at(-1) });
    t.seedJob({ featured: true });
    await t.call("u1");
    expect(days(t.job())).toBe(30);
    expect(t.job().featured).toBe(false);
  });

  test("non-owner, unauthenticated, missing job and bad id are refused", async () => {
    const t = setup();
    t.seedJob();
    await expectRefused(t, t.call("other"), "permission-denied");
    await expectRefused(t, t.handler({ auth: null, data: { jobId: "j1" } }), "unauthenticated");
    await expectRefused(t, t.call("u1", "nope"), "not-found");
    await expectRefused(t, t.call("u1", "a/b"), "invalid-argument");
    await expectRefused(t, t.call("u1", null), "invalid-argument");
    // إيميل أدمن مش متأكد = مش أدمن
    await expectRefused(t, t.call("other", "j1", { email: ADMIN, email_verified: false }), "permission-denied");
  });

  test("banned account, banned company and deactivatedByBan are refused, for the admin too", async () => {
    const admin = ["adm", "j1", { email: ADMIN }];
    const a = setup();
    a.seedJob();
    a.db.seed("employers/u1", { plan: "free", banned: true });
    await expectRefused(a, a.call("u1"), "permission-denied");
    await expectRefused(a, a.call(...admin), "permission-denied");

    const b = setup();
    b.seedJob();
    b.db.seed("employer_company/u1", { companyKey: "c1" });
    b.db.seed("companies/c1", { members: ["c1", "u1"], banned: true });
    await expectRefused(b, b.call("u1"), "permission-denied");

    const c = setup();
    c.seedJob({ deactivatedByBan: true });
    await expectRefused(c, c.call("u1"), "permission-denied");
    await expectRefused(c, c.call(...admin), "permission-denied");
  });

  test("too early: refused with the date it becomes renewable; exactly 3 days before is allowed", async () => {
    const t = setup();
    t.seedJob({ isActive: true, expiresAt: Timestamp.fromMillis(NOW.getTime() + 3 * DAY + 1) });
    const err = await expectRefused(t, t.call("u1"), "failed-precondition");
    expect(err.message).toBe("يمكنكم تجديد هذه الوظيفة بدءًا من ١٢ ديسمبر ٢٠٢٦.");
    expect(err.message).toContain(cairoDateAr(NOW.getTime()));
    expect(err.details).toEqual({ reason: "too_early", renewableAtMillis: NOW.getTime() + 1 });

    t.seedJob({ isActive: true, expiresAt: at(3) });
    await t.call("u1");
    expect(days(t.job())).toBe(30); // من النهاردة، مش من تاريخ الانتهاء القديم
  });

  test("a job with no expiry date is refused", async () => {
    const t = setup();
    t.seedJob({ expiresAt: null });
    await expectRefused(t, t.call("u1"), "failed-precondition");
  });

  test("limit reached: refused and logged with action renew, whatever SUBMIT_JOB_ENFORCE says", async () => {
    const t = setup();
    t.seedJob();
    t.db.seed(`companies/u1/job_usage/${MONTH}`, { count: 2 });
    delete process.env.SUBMIT_JOB_ENFORCE;
    const err = await expectRefused(t, t.call("u1"), "resource-exhausted");
    expect(err.message).toBe(LIMIT_MSG);
    expect(t.logs).toEqual([{ msg: "submitJobPost_would_block", payload: { action: "renew", companyKeyHash: hashKey("u1"), count: 2, limit: 2, month: MONTH } }]);
  });

  test("first use this month: seeds from the jobs of all linked accounts and uses the company limit", async () => {
    const t = setup();
    t.seedJob();
    t.db.seed("employer_company/u1", { companyKey: "c1" });
    t.db.seed("companies/c1", { members: ["c1", "u1"] });
    t.db.seed("job_posts/a", { employerId: "c1", createdAt: at(-2) });
    await t.call("u1");
    expect(t.usage("c1").count).toBe(2); // وظيفة الشهر ده + التجديد
    expect(t.usage("u1")).toBeUndefined();
    t.seedJob({}, "j2");
    await expect(t.call("u1", "j2")).rejects.toMatchObject({ code: "resource-exhausted" });
    // حساب مرتبط باقته سارية = حد 10، بس مدة الوظيفة من باقة صاحبها
    t.db.seed("employers/c1", { plan: "premium" });
    await t.call("u1", "j2");
    expect(days(t.job("j2"))).toBe(30);
    expect(t.usage("c1").count).toBe(3);
  });

  test("two clicks at once renew and count once; two jobs at limit-1: one succeeds", async () => {
    const codes = (r) => r.map((x) => (x.status === "fulfilled" ? "ok" : x.reason.code)).sort();
    const t = setup();
    t.seedJob();
    expect(codes(await Promise.allSettled([t.call("u1"), t.call("u1")]))).toEqual(["failed-precondition", "ok"]);
    expect(t.usage().count).toBe(1);
    expect(t.job().renewCount).toBe(1);
    t.seedJob({}, "x");
    t.seedJob({}, "y");
    expect(codes(await Promise.allSettled([t.call("u1", "x"), t.call("u1", "y")]))).toEqual(["ok", "resource-exhausted"]);
    expect(t.usage().count).toBe(2);
  });

  test("admin renews any job, by the owner's plan, without the limit or the counter", async () => {
    const t = setup();
    t.seedJob();
    t.db.seed(`companies/u1/job_usage/${MONTH}`, { count: 2 });
    await t.call("adm", "j1", { email: ADMIN });
    expect(days(t.job())).toBe(30);
    expect(t.job().employerId).toBe("u1");
    expect(t.usage().count).toBe(2);
  });

  test("admin-featured job keeps it while running, loses it once expired", async () => {
    const t = setup();
    t.seedJob({ isActive: true, featured: true, featuredByAdmin: true, expiresAt: at(2) });
    await t.call("u1");
    expect(t.job()).toMatchObject({ featured: true, featuredByAdmin: true });
    t.seedJob({ featured: true, featuredByAdmin: true });
    await t.call("u1");
    expect(t.job()).toMatchObject({ featured: false, featuredByAdmin: false });
  });
});
