// اختبارات أدوات الأدمن للشركات (companyAdmin.js) على Firestore وهمي في الذاكرة (test/fakeFirestore.js) — من غير
// emulator ولا بيانات حقيقية. التشغيل: من فولدر functions: npx jest test/companyAdmin.test.js
const { HttpsError } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");
const { FakeFirestore, FakeAuth, DELETE_FIELD } = require("./fakeFirestore");
const { createCompanyAdmin, removeEmployerFromCompany, COMPANY_ADMIN_MESSAGES: MSG } = require("../companyAdmin");
const { createEmployerBan } = require("../employerBan");
const { createSubmitJobPost, resolveCompany } = require("../submitJobPost");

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

const NOW = new Date("2026-12-19T10:00:00Z");
const MONTH = "2026-12";
const THIS_MONTH = Timestamp.fromDate(new Date("2026-12-05T10:00:00Z"));
const LAST_MONTH = Timestamp.fromDate(new Date("2026-11-20T10:00:00Z"));
const ADMIN_EMAIL = "admin@example.test";
const ADMIN_ACCOUNT_UID = "uidAdminAccount";

// نفس منطق assertAdminCaller في index.js بالظبط (index.js بيمرر الدالة الأصلية نفسها للـfactory)
function assertAdminCaller(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
  const email = request.auth.token.email || "";
  if (![ADMIN_EMAIL].includes(email) || request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "الإجراء ده للأدمن بس (بإيميل متأكد)");
  }
}

let jobSeq = 0;
function setup() {
  const db = new FakeFirestore();
  const auth = new FakeAuth();
  const ban = createEmployerBan({ getDb: () => db, getAuth: () => auth, serverTimestamp: () => Timestamp.fromDate(NOW), deleteField: () => DELETE_FIELD });
  const guardCalls = [];
  const api = createCompanyAdmin({
    getDb: () => db,
    startOfCairoMonth,
    assertAdminCaller: (request) => {
      guardCalls.push(db._docs.size); // عدد المستندات لحظة الفحص — لازم يكون قبل أي قراءة/كتابة
      assertAdminCaller(request);
    },
    isAdminUid: async (uid) => uid === ADMIN_ACCOUNT_UID,
    banEmployer: (uid, banned) => ban.setEmployerBannedCore(uid, banned),
    now: () => new Date(NOW.getTime()),
    serverTimestamp: () => Timestamp.fromDate(NOW),
  });
  const adminReq = (data) => ({ auth: { uid: "uidTheAdmin", token: { email: ADMIN_EMAIL, email_verified: true } }, data });
  const call = (name, data) => api[name](adminReq(data));
  const employer = (uid, extra = {}) => {
    db.seed(`employers/${uid}`, { companyName: `شركة ${uid}`, plan: "free", ...extra });
    auth.users.set(uid, { uid, email: `${uid}@example.test`, disabled: extra.banned === true });
  };
  const jobs = (uid, n, createdAt = THIS_MONTH) => {
    for (let i = 0; i < n; i++) db.seed(`job_posts/job${String(++jobSeq).padStart(17, "0")}`, { employerId: uid, createdAt, title: "وظيفة" });
  };
  const usage = (key) => db.data(`companies/${key}/job_usage/${MONTH}`);
  const activeJob = (uid, id) => db.seed(`job_posts/${id}`, { employerId: uid, isActive: true, featured: false, createdAt: LAST_MONTH, expiresAt: Timestamp.fromMillis(Date.now() + 864e6) });
  return { db, auth, api, call, employer, jobs, activeJob, usage, guardCalls };
}

async function expectHttpsError(promise, code, message) {
  let err;
  try {
    await promise;
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(HttpsError);
  expect(err.code).toBe(code);
  if (message) expect(err.message).toBe(message);
  return err;
}

describe("adminLinkEmployers", () => {
  test("ربط حسابين في نص الشهر: العداد = max(المخزّن، عد كل الحسابات)", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.jobs("uidA", 1);
    t.jobs("uidB", 2);
    t.jobs("uidB", 3, LAST_MONTH); // الشهر اللي فات مبيتحسبش
    t.db.seed(`companies/uidA/job_usage/${MONTH}`, { count: 1, month: MONTH });
    t.db.seed(`companies/uidB/job_usage/${MONTH}`, { count: 2, month: MONTH });

    const res = await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });

    expect(t.usage("uidA").count).toBe(3);
    expect(t.db.data("companies/uidA").members.sort()).toEqual(["uidA", "uidB"]);
    expect(t.db.data("employer_company/uidA").companyKey).toBe("uidA");
    expect(t.db.data("employer_company/uidB").companyKey).toBe("uidA");
    expect(res.companyKey).toBe("uidA");
    expect(res.memberCount).toBe(2);
    expect(res.usedThisMonth).toBe(3);
    expect(res.limit).toBe(2);
    // submitJobPost بيشوف الحساب التاني تحت نفس الشركة
    expect((await resolveCompany(t.db, "uidB")).companyKey).toBe("uidA");
  });

  test("العداد المخزّن أكبر من العد (وظايف اتمسحت) بيفضل زي ما هو", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.jobs("uidA", 1);
    t.jobs("uidB", 1);
    t.db.seed(`companies/uidA/job_usage/${MONTH}`, { count: 5, month: MONTH });
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    expect(t.usage("uidA").count).toBe(5);
  });

  test("بعد الربط، submitJobPost من الحساب التاني بيكمّل على عداد الشركة", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.jobs("uidA", 1);
    t.jobs("uidB", 1);
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    const submit = createSubmitJobPost({
      getDb: () => t.db,
      startOfCairoMonth,
      adminEmails: [ADMIN_EMAIL],
      logger: { warn: () => {}, info: () => {}, error: () => {} },
      isEnforced: () => true,
      now: () => new Date(NOW.getTime()),
      serverTimestamp: () => Timestamp.fromDate(NOW),
    });
    const job = {
      jobId: "jobLinkedAccount0001", title: "محاسب", specialization: "محاسبة", governorate: "القاهرة", jobType: "full_time",
      showCompanyName: true, salaryNegotiable: true, showSalary: false, receiveMethod: "platform",
    };
    // الشركة استهلكت 2 من 2 → الحساب التاني مرفوض (enforce) رغم إن حسابه لوحده نشر وظيفة واحدة بس
    await expectHttpsError(
      submit({ auth: { uid: "uidB", token: { email: "b@example.test", email_verified: true } }, data: job }),
      "resource-exhausted"
    );
  });

  test("رفض: حساب مرتبط بشركة تانية — ومفيش أي كتابة", async () => {
    const t = setup();
    ["uidA", "uidB", "uidC"].forEach((u) => t.employer(u));
    t.db.seed("employer_company/uidB", { companyKey: "uidC" });
    const before = JSON.stringify([...t.db._docs]);
    const err = await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] }), "failed-precondition", MSG.otherCompany);
    expect(err.details).toEqual({ employerId: "uidB" });
    expect(JSON.stringify([...t.db._docs])).toBe(before);
  });

  test("رفض: الحساب الرئيسي نفسه مرتبط بشركة تانية", async () => {
    const t = setup();
    ["uidA", "uidB", "uidC"].forEach((u) => t.employer(u));
    t.db.seed("employer_company/uidA", { companyKey: "uidC" });
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] }), "failed-precondition", MSG.otherCompany);
    expect(t.db.data("companies/uidA")).toBeUndefined();
  });

  test("رفض: حساب أدمن (كرئيسي أو كعضو)", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer(ADMIN_ACCOUNT_UID);
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: [ADMIN_ACCOUNT_UID] }), "permission-denied", MSG.adminAccount);
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: ADMIN_ACCOUNT_UID, memberUids: ["uidA"] }), "permission-denied", MSG.adminAccount);
    expect(t.db.data("employer_company/uidA")).toBeUndefined();
    expect(t.db.data(`companies/${ADMIN_ACCOUNT_UID}`)).toBeUndefined();
  });

  test("الربط بشركة محظورة (الدفعة B): الحساب الجديد بيتحظر بنفس حظر الحساب ويدخل bannedByCompany", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.activeJob("uidB", "jobB1");
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    const res = await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    expect(res.membersBanned).toBe(1);
    expect(t.db.data("employers/uidB").banned).toBe(true);
    expect(t.db.data("job_posts/jobB1")).toMatchObject({ isActive: false, deactivatedByBan: true });
    expect(t.auth.users.get("uidB").disabled).toBe(true);
    expect(t.db.data("companies/uidA").bannedByCompany.sort()).toEqual(["uidA", "uidB"]);
    expect(t.db.data("employer_company/uidB").companyKey).toBe("uidA");
  });

  test("الربط بشركة محظورة: حساب محظور لوحده قبلها مبيدخلش bannedByCompany", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB", { banned: true });
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    const res = await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    expect(res.membersBanned).toBe(0);
    expect(t.db.data("companies/uidA").bannedByCompany).toEqual(["uidA"]);
  });

  test("رفض: عضو عنده سجل شركة خاص (وكالة)", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.db.seed("companies/uidB", { members: ["uidB"], agency: true });
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] }), "failed-precondition", MSG.ownCompany);
  });

  test("رفض مدخلات: أقل من حسابين، حساب مش موجود، معرّف غير صالح", async () => {
    const t = setup();
    t.employer("uidA");
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidA"] }), "invalid-argument", MSG.tooFew);
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA" }), "invalid-argument", MSG.tooFew);
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidMissing"] }), "not-found", MSG.notFound);
    await expectHttpsError(t.call("adminLinkEmployers", { primaryUid: "a/b", memberUids: ["uidA"] }), "invalid-argument", MSG.badUid);
  });

  test("إضافة حساب تالت لشركة موجودة بيحافظ على الأعضاء والإعدادات", async () => {
    const t = setup();
    ["uidA", "uidB", "uidC"].forEach((u) => t.employer(u));
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    await t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: 7 });
    const res = await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidC"] });
    expect(t.db.data("companies/uidA").members.sort()).toEqual(["uidA", "uidB", "uidC"]);
    expect(res.limit).toBe(7);
  });
});

describe("adminUnlinkEmployer", () => {
  test("فك الربط: العدادين اتحسبوا من جديد (الشركة بتفضل max، والحساب بياخد وظايفه هو)", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.jobs("uidA", 1);
    t.jobs("uidB", 2);
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    expect(t.usage("uidA").count).toBe(3);

    const res = await t.call("adminUnlinkEmployer", { uid: "uidB" });

    expect(t.db.data("employer_company/uidB")).toBeUndefined();
    expect(t.db.data("companies/uidA").members).toEqual(["uidA"]);
    expect(t.usage("uidA").count).toBe(3); // العداد بيزيد بس: فك الربط مبيرجّعش وظايف للشركة
    expect(t.usage("uidB").count).toBe(2);
    expect(res.account.companyKey).toBe("uidB");
    expect(res.account.usedThisMonth).toBe(2);
    expect((await resolveCompany(t.db, "uidB")).companyKey).toBe("uidB");
  });

  test("فك الربط بيرفع عداد ناقص للطرفين (مفيش عداد مخزّن)", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.db.seed("companies/uidA", { members: ["uidA", "uidB"] });
    t.db.seed("employer_company/uidA", { companyKey: "uidA" });
    t.db.seed("employer_company/uidB", { companyKey: "uidA" });
    t.jobs("uidA", 2);
    t.jobs("uidB", 1);
    await t.call("adminUnlinkEmployer", { uid: "uidB" });
    expect(t.usage("uidA").count).toBe(2);
    expect(t.usage("uidB").count).toBe(1);
  });

  test("رفض: حساب مش مرتبط، والحساب الرئيسي قبل باقي الحسابات", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    await expectHttpsError(t.call("adminUnlinkEmployer", { uid: "uidA" }), "failed-precondition", MSG.notLinked);
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    await expectHttpsError(t.call("adminUnlinkEmployer", { uid: "uidA" }), "failed-precondition", MSG.primaryWithMembers);
    expect(t.db.data("employer_company/uidA").companyKey).toBe("uidA");
  });

  test("الحساب الرئيسي لوحده: فك الربط بيشيل الربط بس وسجل الشركة بيفضل", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    await t.call("adminSetCompanyAgency", { companyKey: "uidA", agency: true });
    await t.call("adminUnlinkEmployer", { uid: "uidB" });
    await t.call("adminUnlinkEmployer", { uid: "uidA" });
    expect(t.db.data("employer_company/uidA")).toBeUndefined();
    expect(t.db.data("companies/uidA").agency).toBe(true);
  });
});

describe("adminSetCompanyAgency / adminSetCompanyLimit", () => {
  test("وكالة: الحد الافتراضي 20 (حتى لو فيه حساب مدفوع)، والـoverride بيغلب", async () => {
    const t = setup();
    t.employer("uidA", { plan: "premium" });
    const res = await t.call("adminSetCompanyAgency", { companyKey: "uidA", agency: true });
    expect(res.agency).toBe(true);
    expect(res.limit).toBe(20);
    expect(t.db.data("companies/uidA").members).toEqual(["uidA"]);
    expect((await t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: 35 })).limit).toBe(35);
    expect((await t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: null })).limit).toBe(20);
    expect((await t.call("adminSetCompanyAgency", { companyKey: "uidA", agency: false })).limit).toBe(10); // باقة مدفوعة
  });

  test("الحد المخصص: 0 و500 وnull مقبولين، وغيرهم مرفوض من غير أي كتابة", async () => {
    const t = setup();
    t.employer("uidA");
    expect((await t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: 0 })).limit).toBe(0);
    expect((await t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: 500 })).limit).toBe(500);
    expect((await t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: null })).limit).toBe(2);
    for (const bad of [-1, 501, 2.5, "10", undefined, true, NaN, Infinity]) {
      await expectHttpsError(t.call("adminSetCompanyLimit", { companyKey: "uidA", monthlyJobsOverride: bad }), "invalid-argument", MSG.badLimit);
    }
    expect(t.db.data("companies/uidA").monthlyJobsOverride).toBeNull();
    await expectHttpsError(t.call("adminSetCompanyAgency", { companyKey: "uidA", agency: "yes" }), "invalid-argument", MSG.badAgency);
  });

  test("رفض: عضو مش رئيسي، حساب أدمن، حساب مش موجود", async () => {
    const t = setup();
    t.employer("uidA");
    t.employer("uidB");
    t.employer(ADMIN_ACCOUNT_UID);
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    await expectHttpsError(t.call("adminSetCompanyAgency", { companyKey: "uidB", agency: true }), "failed-precondition", MSG.memberNotKey);
    await expectHttpsError(t.call("adminSetCompanyLimit", { companyKey: ADMIN_ACCOUNT_UID, monthlyJobsOverride: 5 }), "permission-denied", MSG.adminCompany);
    await expectHttpsError(t.call("adminSetCompanyLimit", { companyKey: "uidMissing", monthlyJobsOverride: 5 }), "not-found", MSG.notFound);
    expect(t.db.data("companies/uidB")).toBeUndefined();
  });
});

describe("adminGetCompany / adminListCompanies", () => {
  test("adminGetCompany: أسماء وباقات وأعداد بس — مفيش تليفون ولا إيميل", async () => {
    const t = setup();
    t.employer("uidA", { plan: "premium", phone: "01000000001", email: "a@example.test" });
    t.employer("uidB");
    t.db.seed("employers/uidA/private/contact", { contactPerson: "مسؤول", phone: "01000000002" });
    t.db.seed("users/uidA", { email: "owner@example.test", phoneNumber: "+201000000003" });
    t.jobs("uidA", 1);
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });

    const res = await t.call("adminGetCompany", { uid: "uidB" });
    const json = JSON.stringify(res);
    for (const leak of ["0100000000", "+20", "@example.test", "phone", "email", "contactPerson", "مسؤول"]) {
      expect(json).not.toContain(leak);
    }
    expect(Object.keys(res.members[0]).sort()).toEqual(["companyName", "employerId", "isPrimary", "plan"]);
    expect(res).toMatchObject({ companyKey: "uidA", memberCount: 2, limit: 10, usedThisMonth: 1, usageSource: "counter", agency: false, banned: false });
  });

  test("adminGetCompany لحساب لوحده: الشركة = الحساب نفسه، والاستهلاك من إعادة العد", async () => {
    const t = setup();
    t.employer("uidSolo");
    t.jobs("uidSolo", 2);
    const res = await t.call("adminGetCompany", { uid: "uidSolo" });
    expect(res).toMatchObject({ companyKey: "uidSolo", hasCompanyRecord: false, memberCount: 1, limit: 2, usedThisMonth: 2, usageSource: "recount" });
    expect(t.db.data("companies/uidSolo")).toBeUndefined(); // القراءة مبتكتبش حاجة
  });

  test("adminListCompanies: أعداد المجموعات التلاتة وملخص كل شركة", async () => {
    const t = setup();
    ["uidA", "uidB", "uidC"].forEach((u) => t.employer(u));
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    await t.call("adminSetCompanyAgency", { companyKey: "uidC", agency: true });
    t.db.seed("company_signals/verified_phone_abc", { type: "verified_phone" });
    const res = await t.call("adminListCompanies", {});
    expect(res.counts).toEqual({ companies: 2, employerCompanyLinks: 2, companySignals: 1 });
    expect(res.companies.map((c) => c.companyKey).sort()).toEqual(["uidA", "uidC"]);
    expect(res.truncated).toBe(false);
  });
});

describe("الأدمن بس", () => {
  const CALLS = {
    adminGetCompany: { uid: "uidA" },
    adminListCompanies: {},
    adminLinkEmployers: { primaryUid: "uidA", memberUids: ["uidB"] },
    adminUnlinkEmployer: { uid: "uidB" },
    adminSetCompanyAgency: { companyKey: "uidA", agency: true },
    adminSetCompanyLimit: { companyKey: "uidA", monthlyJobsOverride: 5 },
    adminSetCompanyBanned: { companyKey: "uidA", banned: true },
  };
  const CALLERS = [
    ["من غير تسجيل دخول", undefined, "unauthenticated"],
    ["صاحب عمل عادي", { uid: "uidA", token: { email: "a@example.test", email_verified: true } }, "permission-denied"],
    ["إيميل الأدمن من غير تأكيد", { uid: "uidX", token: { email: ADMIN_EMAIL, email_verified: false } }, "permission-denied"],
  ];

  for (const name of Object.keys(CALLS)) {
    test(`${name}: مرفوض لغير الأدمن قبل أي قراءة أو كتابة`, async () => {
      for (const [, auth, code] of CALLERS) {
        const t = setup();
        t.employer("uidA");
        t.employer("uidB");
        const before = JSON.stringify([...t.db._docs]);
        await expectHttpsError(t.api[name]({ auth, data: CALLS[name] }), code);
        expect(JSON.stringify([...t.db._docs])).toBe(before);
        expect(t.auth.calls).toEqual([]);
        expect(t.guardCalls).toEqual([2]); // الفحص اتنادى مرة واحدة، والمستندات زي ما هي
      }
    });
  }
});

describe("adminSetCompanyBanned (الدفعة B)", () => {
  async function linkedCompany(t, extra = {}) {
    ["uidA", "uidB", "uidC"].forEach((u) => t.employer(u, extra[u] || {}));
    t.activeJob("uidA", "jobA1");
    t.activeJob("uidB", "jobB1");
    t.activeJob("uidC", "jobC1");
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB", "uidC"] });
  }

  test("حظر الشركة بيحظر كل الحسابات بنفس حظر الحساب الواحد", async () => {
    const t = setup();
    await linkedCompany(t);
    const res = await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    expect(res).toMatchObject({ banned: true, membersBanned: 3, alreadyBannedIndividually: 0, bannedByCompanyCount: 3 });
    const company = t.db.data("companies/uidA");
    expect(company.banned).toBe(true);
    expect(company.bannedAt).toBeDefined();
    expect(company.bannedByCompany.sort()).toEqual(["uidA", "uidB", "uidC"]);
    for (const u of ["uidA", "uidB", "uidC"]) {
      expect(t.db.data(`employers/${u}`)).toMatchObject({ banned: true });
      expect(t.auth.users.get(u).disabled).toBe(true);
    }
    for (const j of ["jobA1", "jobB1", "jobC1"]) expect(t.db.data(`job_posts/${j}`)).toMatchObject({ isActive: false, deactivatedByBan: true });
    expect(t.auth.calls.filter((c) => c[0] === "revokeRefreshTokens").map((c) => c[1]).sort()).toEqual(["uidA", "uidB", "uidC"]);
  });

  test("فك حظر الشركة بيفك اللي حظرهم هو بس", async () => {
    const t = setup();
    await linkedCompany(t);
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    const res = await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: false });
    expect(res).toMatchObject({ banned: false, membersUnbanned: 3, bannedByCompanyCount: 0 });
    const company = t.db.data("companies/uidA");
    expect(company.banned).toBe(false);
    expect("bannedAt" in company).toBe(false);
    expect(company.bannedByCompany).toEqual([]);
    for (const u of ["uidA", "uidB", "uidC"]) {
      expect(t.db.data(`employers/${u}`).banned).toBe(false);
      expect(t.auth.users.get(u).disabled).toBe(false);
    }
    for (const j of ["jobA1", "jobB1", "jobC1"]) expect(t.db.data(`job_posts/${j}`).isActive).toBe(true);
  });

  test("محظور لوحده ← حظر الشركة ← فك حظر الشركة = بيفضل محظور", async () => {
    const t = setup();
    await linkedCompany(t, { uidB: { banned: true } });
    const res = await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    expect(res).toMatchObject({ membersBanned: 2, alreadyBannedIndividually: 1 });
    expect(t.db.data("companies/uidA").bannedByCompany.sort()).toEqual(["uidA", "uidC"]);
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: false });
    expect(t.db.data("employers/uidB").banned).toBe(true);
    expect(t.auth.users.get("uidB").disabled).toBe(true);
    expect(t.db.data("employers/uidA").banned).toBe(false);
    expect(t.db.data("employers/uidC").banned).toBe(false);
  });

  test("التكرار آمن: حظر مرتين وفك مرتين", async () => {
    const t = setup();
    await linkedCompany(t);
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    const again = await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    expect(again).toMatchObject({ membersBanned: 0, alreadyBannedIndividually: 0, bannedByCompanyCount: 3 });
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: false });
    const again2 = await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: false });
    expect(again2).toMatchObject({ membersUnbanned: 0, banned: false });
    for (const u of ["uidA", "uidB", "uidC"]) expect(t.db.data(`employers/${u}`).banned).toBe(false);
  });

  test("إعادة الحظر بتكمّل حساب في bannedByCompany لسه مش محظور (محاولة وقفت في النص)", async () => {
    const t = setup();
    await linkedCompany(t);
    t.db.seed("companies/uidA", { ...t.db.data("companies/uidA"), banned: true, bannedByCompany: ["uidB"] });
    const res = await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    expect(res.membersBanned).toBe(3);
    for (const u of ["uidA", "uidB", "uidC"]) expect(t.db.data(`employers/${u}`).banned).toBe(true);
  });

  test("أكتر من دفعة (25 حساب) بتتحظر وبتتفك كلها", async () => {
    const t = setup();
    const uids = Array.from({ length: 25 }, (_, i) => `uidM${String(i).padStart(2, "0")}`);
    uids.forEach((u) => t.employer(u));
    t.db.seed("companies/uidM00", { members: uids, banned: false });
    uids.forEach((u) => t.db.seed(`employer_company/${u}`, { companyKey: "uidM00" }));
    expect((await t.call("adminSetCompanyBanned", { companyKey: "uidM00", banned: true })).membersBanned).toBe(25);
    expect(uids.every((u) => t.db.data(`employers/${u}`).banned === true)).toBe(true);
    expect((await t.call("adminSetCompanyBanned", { companyKey: "uidM00", banned: false })).membersUnbanned).toBe(25);
    expect(uids.every((u) => t.db.data(`employers/${u}`).banned === false)).toBe(true);
  });

  test("فك ربط حساب محظور بحظر الشركة: بيفضل محظور ويتشال من bannedByCompany", async () => {
    const t = setup();
    await linkedCompany(t);
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    const res = await t.call("adminUnlinkEmployer", { uid: "uidC" });
    expect(res).toMatchObject({ removedFromCompanyBan: true, remainsBanned: true });
    expect(t.db.data("employers/uidC").banned).toBe(true);
    expect(t.db.data("companies/uidA").bannedByCompany.sort()).toEqual(["uidA", "uidB"]);
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: false });
    expect(t.db.data("employers/uidC").banned).toBe(true); // فك حظر الشركة مبيلمسوش
    expect(t.db.data("employers/uidB").banned).toBe(false);
  });

  test("فك ربط حساب مش محظور: remainsBanned false", async () => {
    const t = setup();
    await linkedCompany(t);
    const res = await t.call("adminUnlinkEmployer", { uid: "uidB" });
    expect(res).toMatchObject({ removedFromCompanyBan: false, remainsBanned: false });
  });

  test("رفض: banned مش boolean، عضو مش رئيسي، شركة فيها حساب أدمن", async () => {
    const t = setup();
    await linkedCompany(t);
    await expectHttpsError(t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: "yes" }), "invalid-argument", MSG.badBanned);
    await expectHttpsError(t.call("adminSetCompanyBanned", { companyKey: "uidB", banned: true }), "failed-precondition", MSG.memberNotKey);
    t.db.seed("companies/uidA", { ...t.db.data("companies/uidA"), members: ["uidA", "uidB", "uidC", ADMIN_ACCOUNT_UID] });
    await expectHttpsError(t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true }), "permission-denied", MSG.adminInCompany);
    expect(t.db.data("companies/uidA").banned).toBe(false);
    expect(t.db.data("employers/uidA").banned).toBeUndefined();
  });

  test("حساب لوحده (من غير سجل شركة): حظر الشركة = حظر الحساب، وفكه بيرجّعه", async () => {
    const t = setup();
    t.employer("uidSolo");
    t.activeJob("uidSolo", "jobS1");
    expect((await t.call("adminSetCompanyBanned", { companyKey: "uidSolo", banned: true })).membersBanned).toBe(1);
    expect(t.db.data("employers/uidSolo").banned).toBe(true);
    await t.call("adminSetCompanyBanned", { companyKey: "uidSolo", banned: false });
    expect(t.db.data("employers/uidSolo").banned).toBe(false);
    expect(t.db.data("job_posts/jobS1").isActive).toBe(true);
  });
});

describe("removeEmployerFromCompany (تنضيف adminDeleteEmployer)", () => {
  test("عضو: بيتشال الربط ومن members وbannedByCompany", async () => {
    const t = setup();
    ["uidA", "uidB", "uidC"].forEach((u) => t.employer(u));
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB", "uidC"] });
    await t.call("adminSetCompanyBanned", { companyKey: "uidA", banned: true });
    const res = await removeEmployerFromCompany(t.db, "uidB", () => Timestamp.fromDate(NOW));
    expect(res).toEqual({ linkRemoved: true, companiesUpdated: 1, companyDeleted: false });
    expect(t.db.data("employer_company/uidB")).toBeUndefined();
    expect(t.db.data("companies/uidA").members.sort()).toEqual(["uidA", "uidC"]);
    expect(t.db.data("companies/uidA").bannedByCompany.sort()).toEqual(["uidA", "uidC"]);
  });

  test("مفتاح شركة لوحده (وكالة): سجل الشركة وعدّاداتها بيتمسحوا", async () => {
    const t = setup();
    t.employer("uidAg");
    await t.call("adminSetCompanyAgency", { companyKey: "uidAg", agency: true });
    t.db.seed(`companies/uidAg/job_usage/${MONTH}`, { count: 4 });
    const res = await removeEmployerFromCompany(t.db, "uidAg", () => Timestamp.fromDate(NOW));
    expect(res).toEqual({ linkRemoved: false, companiesUpdated: 1, companyDeleted: true });
    expect(t.db.data("companies/uidAg")).toBeUndefined();
    expect(t.db.data(`companies/uidAg/job_usage/${MONTH}`)).toBeUndefined();
  });

  test("الحساب الرئيسي وفيه أعضاء تانيين: سجل الشركة بيفضل من غيره", async () => {
    const t = setup();
    ["uidA", "uidB"].forEach((u) => t.employer(u));
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    const res = await removeEmployerFromCompany(t.db, "uidA", () => Timestamp.fromDate(NOW));
    expect(res).toMatchObject({ linkRemoved: true, companyDeleted: false });
    expect(t.db.data("companies/uidA").members).toEqual(["uidB"]);
    expect(t.db.data("employer_company/uidB").companyKey).toBe("uidA");
  });

  test("حساب من غير شركة: مفيش حاجة بتتغيّر", async () => {
    const t = setup();
    t.employer("uidX");
    const before = JSON.stringify([...t.db._docs]);
    expect(await removeEmployerFromCompany(t.db, "uidX")).toEqual({ linkRemoved: false, companiesUpdated: 0, companyDeleted: false });
    expect(JSON.stringify([...t.db._docs])).toBe(before);
  });

  test("index.js بينادي removeEmployerFromCompany جوه adminDeleteEmployer قبل مسح مستند صاحب العمل", () => {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "index.js"), "utf8");
    const start = src.indexOf("exports.adminDeleteEmployer");
    const end = src.indexOf("});", src.indexOf("return { deleted: true, counts };", start));
    const body = src.slice(start, end);
    expect(body.indexOf("removeEmployerFromCompany(db, employerId)")).toBeGreaterThan(0);
    expect(body.indexOf("removeEmployerFromCompany(db, employerId)")).toBeLessThan(body.indexOf("await db.recursiveDelete(ref);"));
  });
});
