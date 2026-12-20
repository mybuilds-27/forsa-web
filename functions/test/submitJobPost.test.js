// اختبارات submitJobPost على Firestore وهمي في الذاكرة (test/fakeFirestore.js) — من غير emulator ولا بيانات حقيقية.
// التشغيل: من فولدر functions: npx jest test/submitJobPost.test.js
const { Timestamp } = require("firebase-admin/firestore");
const { FakeFirestore } = require("./fakeFirestore");
const {
  createSubmitJobPost,
  cairoMonthKey,
  hashKey,
  postIndexNow,
  isJobDescriptionIndexable,
  INDEXNOW_KEY,
  INDEXNOW_TIMEOUT_MS,
} = require("../submitJobPost");

// نسخة من cairoOffsetMs/startOfCairoMonth في index.js (مش متصدّرين من هناك)
function cairoOffsetMs(date) {
  const cairo = new Date(date.toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  const utc = new Date(date.toLocaleString("en-US", { timeZone: "UTC" }));
  return cairo.getTime() - utc.getTime();
}
function startOfCairoMonth(now = new Date()) {
  const cairoNow = new Date(now.getTime() + cairoOffsetMs(now));
  const monthStartAsUtc = Date.UTC(cairoNow.getUTCFullYear(), cairoNow.getUTCMonth(), 1);
  const firstGuess = monthStartAsUtc - cairoOffsetMs(now);
  return new Date(monthStartAsUtc - cairoOffsetMs(new Date(firstGuess)));
}

const NOW = new Date("2026-12-12T10:00:00Z");
const MONTH = "2026-12";
const ADMIN = "admin@example.test";
let seq = 0;
const newJobId = () => `job${String(++seq).padStart(17, "0")}`; // 20 حرف

function baseJob(extra = {}) {
  return {
    companyName: "شركة اختبار",
    showCompanyName: true,
    title: "محاسب",
    specialization: "محاسبة",
    keywords: ["اكسل"],
    jobType: "full_time",
    jobLevel: "",
    minExperience: 1,
    maxExperience: 3,
    governorate: "القاهرة",
    city: "",
    vacancies: 1,
    salaryNegotiable: false,
    salaryFrom: 5000,
    salaryTo: 7000,
    showSalary: true,
    description: "وصف",
    hoursPerDay: 8,
    daysOffPerMonth: 4,
    socialInsurance: "yes",
    privateHealthInsurance: "",
    transportationAvailable: "",
    transportationAreas: "",
    housingForExpats: "",
    ageFrom: null,
    ageTo: null,
    needsCar: "",
    educationRequirement: "",
    educationField: "",
    requirements: "",
    receiveMethod: "platform",
    contactMethod: "",
    contactValue: "",
    additionalBenefits: "",
    screeningQuestions: [],
    ...extra,
  };
}

function setup({ enforce = false, ...overrides } = {}) {
  const db = new FakeFirestore();
  const logs = [];
  const logger = { warn: (msg, payload) => logs.push({ msg, payload }), info: () => {}, error: () => {} };
  const handler = createSubmitJobPost({
    getDb: () => db,
    startOfCairoMonth,
    adminEmails: [ADMIN],
    logger,
    isEnforced: () => enforce,
    now: () => new Date(NOW.getTime()),
    serverTimestamp: () => Timestamp.fromDate(NOW),
    ...overrides,
  });
  const call = (uid, data, token = {}) => handler({ auth: { uid, token: { email: `${uid}@example.test`, email_verified: true, ...token } }, data });
  return { db, logs, call };
}

const usage = (db, key) => db.data(`companies/${key}/job_usage/${MONTH}`);
const jobAt = (date) => Timestamp.fromDate(new Date(date));
async function expectCode(promise, code) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("submitJobPost", () => {
  test("helpers: Cairo month key and month start", () => {
    expect(startOfCairoMonth(NOW).toISOString()).toBe("2026-11-30T22:00:00.000Z");
    expect(cairoMonthKey(startOfCairoMonth, NOW)).toBe("2026-12");
    // بعد منتصف ليل القاهرة يوم 1 (لسه 31 بالـUTC) = الشهر الجديد
    expect(cairoMonthKey(startOfCairoMonth, new Date("2026-12-31T22:30:00Z"))).toBe("2027-01");
  });

  test("new job under the limit: created by the server like the client batch, counter = 1", async () => {
    const { db, logs, call } = setup();
    db.seed("employers/u1", { plan: "free" });
    const jobId = newJobId();
    const res = await call("u1", { jobId, ...baseJob({ receiveMethod: "contact", contactMethod: "whatsapp", contactValue: "01000000000", extraField: "x" }) });
    expect(res).toEqual({ jobId, created: true, duplicate: false });
    const job = db.data(`job_posts/${jobId}`);
    expect(job.employerId).toBe("u1");
    expect(job.createdVia).toBe("server");
    expect(job.isActive).toBe(true);
    expect(job.featured).toBe(false);
    expect(job.createdAt.toMillis()).toBe(NOW.getTime());
    expect(Math.round((job.expiresAt.toMillis() - NOW.getTime()) / 86400000)).toBe(30);
    expect(job.extraField).toBeUndefined();
    expect(job.contactMethod).toBe("whatsapp");
    expect(db.data(`job_posts/${jobId}/private/contact`)).toEqual({ contactMethod: "whatsapp", contactValue: "01000000000" });
    expect(usage(db, "u1").count).toBe(1);
    expect(logs).toHaveLength(0);
  });

  test("premium account: featured and 60 days, platform job has no private/contact", async () => {
    const { db, call } = setup();
    db.seed("employers/p1", { plan: "premium" });
    const jobId = newJobId();
    await call("p1", { jobId, ...baseJob() });
    const job = db.data(`job_posts/${jobId}`);
    expect(job.featured).toBe(true);
    expect(Math.round((job.expiresAt.toMillis() - NOW.getTime()) / 86400000)).toBe(60);
    expect(db.data(`job_posts/${jobId}/private/contact`)).toBeUndefined();
  });

  test("at the limit in SHADOW: created and logged (hash, count, limit only)", async () => {
    const { db, logs, call } = setup({ enforce: false });
    db.seed("employers/u2", { plan: "free" });
    db.seed(`companies/u2/job_usage/${MONTH}`, { count: 2 });
    const jobId = newJobId();
    const res = await call("u2", { jobId, ...baseJob() });
    expect(res.created).toBe(true);
    expect(db.data(`job_posts/${jobId}`)).toBeDefined();
    expect(usage(db, "u2").count).toBe(3);
    expect(logs).toEqual([{ msg: "submitJobPost_would_block", payload: { companyKeyHash: hashKey("u2"), count: 2, limit: 2, month: MONTH } }]);
    expect(JSON.stringify(logs)).not.toMatch(/u2|شركة|0100/);
  });

  test("at the limit in ENFORCE: rejected, nothing created, counter unchanged", async () => {
    const { db, logs, call } = setup({ enforce: true });
    db.seed("employers/u3", { plan: "free" });
    db.seed(`companies/u3/job_usage/${MONTH}`, { count: 2 });
    const jobId = newJobId();
    await expectCode(call("u3", { jobId, ...baseJob({ receiveMethod: "contact", contactMethod: "phone", contactValue: "0100" }) }), "resource-exhausted");
    expect(db.data(`job_posts/${jobId}`)).toBeUndefined();
    expect(db.data(`job_posts/${jobId}/private/contact`)).toBeUndefined();
    expect(usage(db, "u3").count).toBe(2);
    expect(logs).toHaveLength(0);
  });

  test("idempotent retry: same jobId twice counts once; another employer with that jobId is refused", async () => {
    const { db, call } = setup({ enforce: true });
    db.seed("employers/u4", { plan: "free" });
    const jobId = newJobId();
    const first = await call("u4", { jobId, ...baseJob() });
    const second = await call("u4", { jobId, ...baseJob() });
    expect(first.created).toBe(true);
    expect(second).toEqual({ jobId, created: false, duplicate: true });
    expect(usage(db, "u4").count).toBe(1);
    await expectCode(call("someoneElse", { jobId, ...baseJob() }), "already-exists");
    expect(db.data(`job_posts/${jobId}`).employerId).toBe("u4");
  });

  test("two concurrent submits at limit-1 in ENFORCE: exactly one succeeds", async () => {
    const { db, call } = setup({ enforce: true });
    db.seed("employers/u5", { plan: "free" });
    db.seed(`companies/u5/job_usage/${MONTH}`, { count: 1 });
    const a = newJobId();
    const b = newJobId();
    const results = await Promise.allSettled([call("u5", { jobId: a, ...baseJob() }), call("u5", { jobId: b, ...baseJob() })]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.code).toBe("resource-exhausted");
    expect([db.data(`job_posts/${a}`), db.data(`job_posts/${b}`)].filter(Boolean)).toHaveLength(1);
    expect(usage(db, "u5").count).toBe(2);
    expect(db.transactionAttempts).toBeGreaterThanOrEqual(3); // واحدة على الأقل اتعادت بسبب التعارض
  });

  test("delete-and-resubmit does not free a slot", async () => {
    const { db, call } = setup({ enforce: true });
    db.seed("employers/u6", { plan: "free" });
    const j1 = newJobId();
    await call("u6", { jobId: j1, ...baseJob() });
    db.remove(`job_posts/${j1}`); // المسح زي deleteJobPost في الموقع
    const j2 = newJobId();
    await call("u6", { jobId: j2, ...baseJob() });
    expect(usage(db, "u6").count).toBe(2);
    db.remove(`job_posts/${j2}`);
    await expectCode(call("u6", { jobId: newJobId(), ...baseJob() }), "resource-exhausted");
    expect(usage(db, "u6").count).toBe(2);
  });

  test("banned account and banned company are refused with no details", async () => {
    const { db, call } = setup();
    db.seed("employers/b1", { plan: "free", banned: true });
    const j1 = newJobId();
    const err1 = await call("b1", { jobId: j1, ...baseJob() }).catch((e) => e);
    expect(err1.code).toBe("permission-denied");
    expect(err1.message).toBe("لا يمكن نشر وظائف من هذا الحساب حاليًا.");
    expect(err1.details).toBeUndefined();
    expect(db.data(`job_posts/${j1}`)).toBeUndefined();

    // حساب جديد مش محظور، بس مربوط بشركة محظورة
    db.seed("employers/b2", { plan: "free" });
    db.seed("employer_company/b2", { companyKey: "c-banned" });
    db.seed("companies/c-banned", { members: ["old1", "b2"], banned: true });
    const j2 = newJobId();
    const err2 = await call("b2", { jobId: j2, ...baseJob() }).catch((e) => e);
    expect(err2.code).toBe("permission-denied");
    expect(err2.message).toBe("لا يمكن نشر وظائف من هذا الحساب حاليًا.");
    expect(db.data(`job_posts/${j2}`)).toBeUndefined();
  });

  test("admin (verified email) is exempt from the limit and the counter; unverified admin email is not", async () => {
    const { db, call } = setup({ enforce: true });
    db.seed("employers/adm", { plan: "free" });
    db.seed(`companies/adm/job_usage/${MONTH}`, { count: 50 });
    const jobId = newJobId();
    const res = await call("adm", { jobId, ...baseJob() }, { email: ADMIN, email_verified: true });
    expect(res.created).toBe(true);
    expect(usage(db, "adm").count).toBe(50);
    await expectCode(call("adm", { jobId: newJobId(), ...baseJob() }, { email: ADMIN, email_verified: false }), "resource-exhausted");
  });

  test("seed: first use this month counts all member accounts' jobs created since the Cairo month start", async () => {
    const { db, logs, call } = setup();
    db.seed("employers/m1", { plan: "free" });
    db.seed("employers/m2", { plan: "free" });
    db.seed("employer_company/m2", { companyKey: "m1" });
    db.seed("companies/m1", { members: ["m1", "m2"] });
    db.seed("job_posts/a1", { employerId: "m1", createdAt: jobAt("2026-12-01T08:00:00Z") });
    db.seed("job_posts/a2", { employerId: "m1", createdAt: jobAt("2026-11-30T22:30:00Z") }); // 1 ديسمبر بتوقيت القاهرة
    db.seed("job_posts/a3", { employerId: "m2", createdAt: jobAt("2026-12-10T08:00:00Z") });
    db.seed("job_posts/old", { employerId: "m1", createdAt: jobAt("2026-11-30T21:30:00Z") }); // 30 نوفمبر بتوقيت القاهرة
    db.seed("job_posts/other", { employerId: "x9", createdAt: jobAt("2026-12-05T08:00:00Z") });
    await call("m2", { jobId: newJobId(), ...baseJob() });
    expect(db.data(`companies/u-none/job_usage/${MONTH}`)).toBeUndefined();
    expect(usage(db, "m1").count).toBe(4); // 3 الشهر ده + الجديدة
    expect(logs).toHaveLength(1); // 3 ≥ 2: كانت هتترفض
    expect(logs[0].payload).toMatchObject({ count: 3, limit: 2 });
  });

  test("company limit: agency default 20, override wins, any linked active premium = 10, expired premium = 2", async () => {
    const { db, call } = setup({ enforce: true });
    db.seed("employers/g1", { plan: "free" });
    db.seed("companies/g1", { members: ["g1"], agency: true, monthlyJobsOverride: null });
    db.seed(`companies/g1/job_usage/${MONTH}`, { count: 19 });
    await call("g1", { jobId: newJobId(), ...baseJob() });
    expect(usage(db, "g1").count).toBe(20);
    await expectCode(call("g1", { jobId: newJobId(), ...baseJob() }), "resource-exhausted");

    db.seed("employers/o1", { plan: "free" });
    db.seed("companies/o1", { members: ["o1"], agency: true, monthlyJobsOverride: 5 });
    db.seed(`companies/o1/job_usage/${MONTH}`, { count: 5 });
    await expectCode(call("o1", { jobId: newJobId(), ...baseJob() }), "resource-exhausted");

    // حساب مجاني مربوط بشركة فيها حساب باقته المدفوعة سارية → 10 للشركة كلها
    db.seed("employers/f1", { plan: "free" });
    db.seed("employers/pp", { plan: "premium", planExpiresAt: jobAt("2027-03-01T00:00:00Z") });
    db.seed("employer_company/f1", { companyKey: "pp" });
    db.seed("companies/pp", { members: ["pp", "f1"] });
    db.seed(`companies/pp/job_usage/${MONTH}`, { count: 9 });
    const fj = newJobId();
    await call("f1", { jobId: fj, ...baseJob() });
    expect(db.data(`job_posts/${fj}`).featured).toBe(false); // التمييز من باقة الحساب اللي بينشر
    await expectCode(call("f1", { jobId: newJobId(), ...baseJob() }), "resource-exhausted");

    db.seed("employers/ex", { plan: "premium", planExpiresAt: jobAt("2026-12-01T00:00:00Z") });
    db.seed(`companies/ex/job_usage/${MONTH}`, { count: 2 });
    await expectCode(call("ex", { jobId: newJobId(), ...baseJob() }), "resource-exhausted");
  });

  test("validation mirrors the form; unauthenticated is refused", async () => {
    const { db, call } = setup();
    db.seed("employers/v1", { plan: "free" });
    const bad = [
      { jobId: "short", ...baseJob() },
      { jobId: newJobId(), ...baseJob({ title: "  " }) },
      { jobId: newJobId(), ...baseJob({ specialization: "" }) },
      { jobId: newJobId(), ...baseJob({ governorate: "" }) },
      { jobId: newJobId(), ...baseJob({ jobType: "" }) },
      { jobId: newJobId(), ...baseJob({ minExperience: 5, maxExperience: 2 }) },
      { jobId: newJobId(), ...baseJob({ receiveMethod: "contact", contactMethod: "whatsapp", contactValue: " " }) },
      { jobId: newJobId(), ...baseJob({ keywords: ["1", "2", "3", "4", "5", "6", "7", "8", "9"] }) },
      { jobId: newJobId(), ...baseJob({ hoursPerDay: 25 }) },
      { jobId: newJobId(), ...baseJob({ vacancies: 0 }) },
      { jobId: newJobId(), ...baseJob({ educationField: "x".repeat(61) }) },
    ];
    for (const data of bad) await expectCode(call("v1", data), "invalid-argument");
    const handler = createSubmitJobPost({ getDb: () => db, startOfCairoMonth, adminEmails: [], logger: { warn() {} } });
    await expectCode(handler({ auth: null, data: { jobId: newJobId(), ...baseJob() } }), "unauthenticated");
    expect([...db._docs.keys()].filter((p) => p.startsWith("job_posts/"))).toHaveLength(0);
  });
});

describe("IndexNow بعد إنشاء وظيفة جديدة", () => {
  const words = (n) => Array(n).fill("كلمة").join(" ");
  const LONG = words(120);
  // الإرسال الحقيقي (postIndexNow) بـfetch وهمي: مفيش أي اتصال بالشبكة
  function setupPing(fetchResult = async () => ({ ok: true, status: 200 }), opts = {}) {
    const requests = [];
    const fetchImpl = (url, init) => {
      requests.push({ url, init });
      return fetchResult(url, init);
    };
    const t = setup({ pingIndexNow: (payload, o) => postIndexNow(payload, { ...o, fetchImpl }), ...opts });
    t.db.seed("employers/u1", { plan: "free" });
    return { ...t, requests };
  }

  test("مفتاح IndexNow له ملف في web-next/public محتواه المفتاح بالظبط", () => {
    const file = require("path").join(__dirname, "..", "..", "web-next", "public", `${INDEXNOW_KEY}.txt`);
    expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
    expect(require("fs").readFileSync(file, "utf8")).toBe(INDEXNOW_KEY);
    expect(INDEXNOW_TIMEOUT_MS).toBe(3000);
  });

  test("عد الكلمات زي الموقع: 120 حد الفهرسة، ورموز Markdown والنقط مش كلمات", () => {
    expect(isJobDescriptionIndexable(words(120))).toBe(true);
    expect(isJobDescriptionIndexable(words(119))).toBe(false);
    expect(isJobDescriptionIndexable(Array(119).fill("- كلمة").join("\n"))).toBe(false);
    expect(isJobDescriptionIndexable(`## ${words(119)} • **`)).toBe(false);
    expect(isJobDescriptionIndexable("")).toBe(false);
    expect(isJobDescriptionIndexable(undefined)).toBe(false);
  });

  test.each([["الظل", false], ["الرفض", true]])("وظيفة جديدة قابلة للفهرسة (وضع %s): إشعار واحد بالمحتوى المظبوط", async (_, enforce) => {
    const { requests, logs, call } = setupPing(undefined, { enforce });
    const jobId = newJobId();
    expect(await call("u1", { jobId, ...baseJob({ description: LONG }) })).toEqual({ jobId, created: true, duplicate: false });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://api.indexnow.org/indexnow");
    expect(requests[0].init.method).toBe("POST");
    expect(requests[0].init.headers["Content-Type"]).toContain("application/json");
    expect(JSON.parse(requests[0].init.body)).toEqual({
      host: "www.elshoghl.com",
      key: INDEXNOW_KEY,
      keyLocation: `https://www.elshoghl.com/${INDEXNOW_KEY}.txt`,
      urlList: [`https://www.elshoghl.com/jobs/${jobId}`],
    });
    expect(logs).toHaveLength(0);
  });

  test("وظيفة الأدمن: إشعار واحد، وإعادة نفس الوظيفة من غير إشعار", async () => {
    const { requests, call } = setupPing();
    const data = { jobId: newJobId(), ...baseJob({ description: LONG }) };
    await call("adm", data, { email: ADMIN });
    await call("adm", data, { email: ADMIN });
    expect(requests).toHaveLength(1);
  });

  test("وصف قصير: الوظيفة بتتنشر من غير إشعار", async () => {
    const { requests, db, call } = setupPing();
    const jobId = newJobId();
    expect((await call("u1", { jobId, ...baseJob({ description: words(119) }) })).created).toBe(true);
    expect(db.data(`job_posts/${jobId}`)).toBeDefined();
    expect(requests).toHaveLength(0);
  });

  test("إعادة نفس jobId (ورا بعض أو في نفس اللحظة): إشعار واحد للإنشاء بس", async () => {
    const { requests, call } = setupPing();
    const data = { jobId: newJobId(), ...baseJob({ description: LONG }) };
    const both = await Promise.all([call("u1", data), call("u1", data)]);
    expect(both.filter((r) => r.created)).toHaveLength(1);
    expect((await call("u1", data)).duplicate).toBe(true);
    expect(requests).toHaveLength(1);
  });

  test("رفض (الحد في وضع الرفض، بيانات غلط، محظور): من غير إشعار", async () => {
    const { requests, db, call } = setupPing(undefined, { enforce: true });
    db.seed(`companies/u1/job_usage/${MONTH}`, { count: 2 });
    db.seed("employers/b1", { plan: "free", banned: true });
    await expectCode(call("u1", { jobId: newJobId(), ...baseJob({ description: LONG }) }), "resource-exhausted");
    await expectCode(call("u1", { jobId: newJobId(), ...baseJob({ description: LONG, title: "" }) }), "invalid-argument");
    await expectCode(call("b1", { jobId: newJobId(), ...baseJob({ description: LONG }) }), "permission-denied");
    expect(requests).toHaveLength(0);
  });

  test.each([
    ["رمى خطأ شبكة", async () => { throw new Error("network down"); }, { error: "network down" }],
    ["رمى خطأ متزامن", () => { throw new Error("sync boom"); }, { error: "sync boom" }],
    ["رد 429", async () => ({ ok: false, status: 429 }), { status: 429 }],
    ["معلّق وبيتجاهل الـabort", () => new Promise(() => {}), { error: "timeout" }],
  ])("الإشعار %s: الوظيفة والعداد والنتيجة زي النجاح، وسطر warn واحد", async (_, fetchResult, logged) => {
    const { requests, logs, db, call } = setupPing(fetchResult, { indexNowTimeoutMs: 30 });
    const jobId = newJobId();
    expect(await call("u1", { jobId, ...baseJob({ description: LONG }) })).toEqual({ jobId, created: true, duplicate: false });
    expect(db.data(`job_posts/${jobId}`).employerId).toBe("u1");
    expect(usage(db, "u1").count).toBe(1);
    expect(logs).toEqual([{ msg: "submitJobPost_indexnow_failed", payload: { jobId, ...logged } }]);
    if (logged.error === "timeout") expect(requests[0].init.signal.aborted).toBe(true);
  });
});
