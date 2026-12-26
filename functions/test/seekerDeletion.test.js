// اختبارات حذف حساب باحث (seekerDeletion.js) على Firestore وAuth وStorage وهميين (fakeFirestore.js): من غير emulator ولا
// بيانات حقيقية. التشغيل: من فولدر functions: npx jest test/seekerDeletion.test.js
const { HttpsError } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");
const { FakeFirestore, FakeAuth, FakeBucket, DELETE_FIELD } = require("./fakeFirestore");
const { createSeekerDeletion, newApplicantMessage, deletionRecordId } = require("../seekerDeletion");

const UID = "seekerUid000000000000001";
const OTHER = "seekerUid000000000000002";
const EMP = "employerUid0000000000001";
const NAME = "منى تجربة";
const EMAIL = "mona@example.test";
const PHONE = "+201000000001";
const START = Date.UTC(2026, 11, 12, 8);
const HOUR = 3600000;
const ADMIN = { auth: { uid: "adminUid", token: { email: "admin@example.test", email_verified: true } } };
const RECORD = `account_deletions/${deletionRecordId(UID)}`;

function seedSeeker(t, uid, name, email, phone) {
  const { db, bucket } = t;
  const n = uid.slice(-1); // المعرّفات التلقائية في الحقيقة عشوائية ومفيهاش uid
  t.auth.users.set(uid, { uid, email, phoneNumber: phone, disabled: false, metadata: { creationTime: new Date(START - 1000 * HOUR).toUTCString() } });
  db.seed(`users/${uid}`, { email, displayName: name, userType: "job_seeker" });
  db.seed(`users/${uid}/fcmTokens/tok-${n}`, { a: 1 });
  db.seed(`job_seekers/${uid}`, { fullName: name, consentToShare: true });
  db.seed(`job_seekers/${uid}/private/contact`, { phone: phone.replace("+20", "0"), email });
  for (const job of ["j1", "j2"]) {
    db.seed(`applications/${job}_${uid}`, { seekerId: uid, employerId: EMP, jobPostId: job, seekerSnapshot: { fullName: name, email }, screeningAnswers: { q: "a" } });
    db.seed(`job_contact_views/${job}/viewers/${uid}`, { fullName: name });
  }
  db.seed(`saved_jobs/j1_${uid}`, { seekerId: uid });
  db.seed(`invitations/j1_${uid}`, { seekerId: uid, employerId: EMP });
  db.seed(`contact_reveals/${EMP}_${uid}`, { seekerId: uid, employerId: EMP });
  db.seed(`notifications/own-${n}`, { userId: uid, type: "status_changed", message: "x" });
  db.seed(`notifications/new-${n}`, { userId: EMP, type: "new_applicant", message: newApplicantMessage("محاسب", name), seekerId: uid });
  db.seed(`notifications/old-${n}`, { userId: EMP, type: "new_applicant", message: newApplicantMessage('مدير "أول"', name) });
  db.seed(`error_logs/e-${n}`, { uid, message: "m" });
  db.seed(`job_reports/r-${n}`, { reporterId: uid, employerId: EMP, reason: "سبب", details: "تفاصيل" });
  bucket.files.add(`cvs/${uid}/cv.pdf`).add(`cvs/${uid}/old.pdf`).add(`photos/${uid}/me.png`);
}

const COUNTERS = {
  "job_views/j1": { count: 9 },
  "site_visits/2026-12-12": { count: 5 },
  "file_downloads/f": { count: 3 },
  "template_usage/t": { copy: 2 },
  "registration_funnel_events/x": { step: "role_selected", role: "job_seeker" },
  "job_reports/visitor": { reporterId: null, reason: "سبب" },
};

function setup() {
  const db = new FakeFirestore();
  const t = { db, auth: new FakeAuth(), bucket: new FakeBucket(), logs: [], time: START };
  const log = (...a) => t.logs.push(a);
  Object.assign(
    t,
    createSeekerDeletion({
      getDb: () => db,
      getAuth: () => t.auth,
      getBucket: () => t.bucket,
      logger: { info: log, warn: log, error: log },
      adminEmails: ["admin@example.test"],
      assertAdminCaller: (request) => {
        if (!request.auth) throw new HttpsError("unauthenticated", "x");
        if (request.auth.token.email !== "admin@example.test") throw new HttpsError("permission-denied", "x");
      },
      phoneKey: (v) => (/^01\d{9}$/.test(v) ? `+20${v.slice(1)}` : v),
      phoneVariants: (p) => [p, p.replace("+20", "0")],
      now: () => t.time,
      serverTimestamp: () => Timestamp.fromMillis(t.time),
      deleteField: () => DELETE_FIELD,
    })
  );
  seedSeeker(t, UID, NAME, EMAIL, PHONE);
  seedSeeker(t, OTHER, "سارة تجربة", "sara@example.test", "+201000000002");
  db.seed(`employers/${EMP}`, { companyName: "شركة" });
  for (const [path, data] of Object.entries(COUNTERS)) db.seed(path, data);
  t.remove = (data = { uid: UID, confirmName: NAME }, who = ADMIN) => t.adminDeleteSeeker({ ...who, data });
  t.find = (search, who = ADMIN) => t.adminFindSeeker({ ...who, data: { search } });
  // كل مستند (غير سجل الحذف) لسه فيه أي أثر للباحث، في المسار أو البيانات
  t.traces = (uid = UID, name = NAME, email = EMAIL) =>
    [...db._docs]
      .filter(([p, e]) => e.data !== undefined && !p.startsWith("account_deletions/"))
      .filter(([p, e]) => [uid, name, email].some((s) => (p + JSON.stringify(e.data)).includes(s)))
      .map(([p]) => p);
  return t;
}

const FULL_COUNTS = {
  employerNotificationsAnonymized: 2, applications: 2, savedJobs: 1, invitations: 1, contactReveals: 1, notifications: 1,
  errorLogs: 1, jobReportsAnonymized: 1, jobViewers: 2, files: 3, profile: 1, userDoc: 1, authUser: 1,
};

describe("seeker deletion", () => {
  test("full deletion removes every item of this seeker only, keeps reports and employer notifications anonymized", async () => {
    const t = setup();
    const otherBefore = t.traces(OTHER, "سارة تجربة", "sara@example.test");
    expect(await t.remove()).toEqual({ deleted: true, counts: FULL_COUNTS });
    expect(t.traces()).toEqual([]);
    expect([...t.bucket.files].filter((f) => f.includes(UID))).toEqual([]);
    expect(t.auth.users.has(UID)).toBe(false);
    expect(t.db.data(`job_reports/r-1`)).toEqual({ reporterId: null, employerId: EMP, reason: "سبب", details: "تفاصيل" });
    expect(t.db.data(`notifications/new-1`)).toEqual({ userId: EMP, type: "new_applicant", message: 'تقدّم مرشح جديد على وظيفة "محاسب"' });
    expect(t.db.data(`notifications/old-1`).message).toBe('تقدّم مرشح جديد على وظيفة "مدير "أول""');
    // الباحث التاني والعدادات زي ما هم
    expect(t.traces(OTHER, "سارة تجربة", "sara@example.test")).toEqual(otherBefore);
    expect([...t.bucket.files].filter((f) => f.includes(OTHER))).toHaveLength(3);
    expect(t.auth.users.get(OTHER).disabled).toBe(false);
    for (const [path, data] of Object.entries(COUNTERS)) expect(t.db.data(path)).toEqual(data);
    expect(t.db.data(RECORD)).toMatchObject({ status: "completed", source: "admin", uid: UID, runs: 1, counts: FULL_COUNTS });
  });

  test("more documents than one batch are all removed", async () => {
    const t = setup();
    for (let i = 0; i < 850; i++) t.db.seed(`error_logs/x${i}`, { uid: UID });
    expect((await t.remove()).counts.errorLogs).toBe(851);
    expect(t.traces()).toEqual([]);
  });

  test("sign-in is locked and the profile hidden before any data is deleted; the Auth user goes last", async () => {
    const t = setup();
    t.db.batch = () => {
      throw Object.assign(new Error("down"), { code: 14 });
    };
    await expect(t.remove()).rejects.toMatchObject({ code: "internal" });
    expect(t.auth.users.get(UID).disabled).toBe(true);
    expect(t.auth.calls.map((c) => c[0])).toEqual(["updateUser", "revokeRefreshTokens"]);
    expect(t.db.data(`job_seekers/${UID}`).consentToShare).toBe(false);
    expect(t.db.data(`applications/j1_${UID}`)).toBeDefined();
  });

  test("a file deletion error is not ignored; a second run completes and counts add up", async () => {
    const t = setup();
    t.bucket.failOn = "old.pdf";
    await expect(t.remove()).rejects.toMatchObject({ code: "internal", message: expect.stringContaining("لم يكتمل الحذف") });
    expect(t.db.data(RECORD)).toMatchObject({ status: "started", uid: UID, lastErrorStep: "files", lastErrorCode: "503" });
    expect(t.auth.users.has(UID)).toBe(true);
    expect(t.db.data(`job_seekers/${UID}`)).toBeDefined();
    t.bucket.failOn = null;
    await t.remove();
    expect(t.traces()).toEqual([]);
    expect([...t.bucket.files].filter((f) => f.includes(UID))).toEqual([]);
    const record = t.db.data(RECORD);
    expect(record).toMatchObject({ status: "completed", runs: 2 });
    expect(record.counts).toMatchObject({ applications: 2, errorLogs: 1, authUser: 1 });
    expect(record.lastErrorCode).toBeUndefined();
  });

  test("Storage not reachable: nothing is deleted at all", async () => {
    const t = setup();
    const before = t.traces();
    t.bucket.getFiles = async () => {
      throw Object.assign(new Error("no bucket"), { code: 404 });
    };
    await expect(t.remove()).rejects.toMatchObject({ code: "internal" });
    expect(t.traces()).toEqual(before);
    expect(t.db.data(RECORD)).toBeUndefined();
    expect(t.auth.users.get(UID).disabled).toBe(false);
  });

  test("Auth user already deleted is fine; so is an account without a profile (confirmed by uid)", async () => {
    const t = setup();
    t.auth.users.delete(UID);
    expect((await t.remove()).counts).toMatchObject({ applications: 2, authUser: 0 });
    expect(t.traces()).toEqual([]);
    const bare = "bareUid00000000000000001";
    t.auth.users.set(bare, { uid: bare, disabled: false });
    await expect(t.remove({ uid: bare, confirmName: "" })).rejects.toMatchObject({ code: "failed-precondition" });
    expect((await t.remove({ uid: bare, confirmName: bare })).counts.authUser).toBe(1);
  });

  test("shared core accepts a self call and refuses unsafe uids", async () => {
    const t = setup();
    for (const uid of ["", undefined, "a/b", "../../../../../../../x", "short"]) {
      await expect(t.deleteSeeker({ uid, source: "self" })).rejects.toMatchObject({ code: "invalid-argument" });
    }
    await t.deleteSeeker({ uid: UID, source: "self" });
    expect(t.traces()).toEqual([]);
    expect(t.db.data(RECORD).source).toBe("self");
  });

  test("refused: not signed in, not admin, wrong confirmation, employer, admin account, unknown", async () => {
    const t = setup();
    const before = t.db._docs.size;
    const notAdmin = { auth: { uid: UID, token: { email: EMAIL, email_verified: true } } };
    await expect(t.remove(undefined, {})).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(t.remove(undefined, notAdmin)).rejects.toMatchObject({ code: "permission-denied" });
    await expect(t.find(EMAIL, notAdmin)).rejects.toMatchObject({ code: "permission-denied" });
    for (const confirmName of ["منى", "", undefined, UID]) {
      await expect(t.remove({ uid: UID, confirmName })).rejects.toMatchObject({ code: "failed-precondition" });
    }
    t.auth.users.set("adminUid0000000000000001", { uid: "adminUid0000000000000001", email: "admin@example.test" });
    await expect(t.remove({ uid: "adminUid0000000000000001", confirmName: "adminUid0000000000000001" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(t.remove({ uid: "nobodyUid000000000000001", confirmName: "x" })).rejects.toMatchObject({ code: "not-found" });
    expect(t.db._docs.size).toBe(before);
    t.db.seed(`employers/${UID}`, { companyName: "x" });
    await expect(t.remove()).rejects.toMatchObject({ code: "failed-precondition", message: expect.stringContaining("صاحب عمل") });
    t.db.remove(`employers/${UID}`);
    t.db.seed("job_posts/j9", { employerId: UID });
    await expect(t.remove()).rejects.toMatchObject({ code: "failed-precondition" });
    expect(t.auth.calls).toEqual([]);
    expect(t.db.data(`users/${UID}`)).toBeDefined();
  });

  test("search by email, phone or uid returns name, uid, sign-up date and applications count only", async () => {
    const t = setup();
    const expected = { results: [{ uid: UID, name: NAME, createdAtMillis: START - 1000 * HOUR, applications: 2 }] };
    for (const search of [EMAIL, " MONA@example.test ", PHONE, "01000000001", UID]) expect(await t.find(search)).toEqual(expected);
    // رقم تواصل في البروفايل بس، ونفس الرقم عند صاحب عمل مبيظهرش
    t.db.seed(`job_seekers/${OTHER}/private/contact`, { phone: "01000000009" });
    t.db.seed(`employers/${EMP}/private/contact`, { phone: "01000000009" });
    expect((await t.find("01000000009")).results.map((r) => r.uid)).toEqual([OTHER]);
    for (const search of ["nobody@example.test", "01000000008", "nobodyUid000000000000001", "كلام"]) {
      await expect(t.find(search)).rejects.toMatchObject({ code: "not-found" });
    }
    await expect(t.find("  ")).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(t.find(EMP)).rejects.toMatchObject({ code: "not-found" });
    t.auth.users.set(EMP, { uid: EMP, email: "emp@example.test" });
    await expect(t.find("emp@example.test")).rejects.toMatchObject({ code: "failed-precondition" });
  });

  test("daily follow-up finishes a failed run, cleans late writes, then removes the uid from the record", async () => {
    const t = setup();
    t.bucket.failOn = "cv.pdf";
    await expect(t.remove()).rejects.toThrow();
    t.time += 5 * 60000;
    expect(await t.followUp()).toEqual({ resumed: 0, verified: 0, failed: 0 }); // ممكن يكون لسه شغال
    t.time += HOUR;
    expect(await t.followUp()).toEqual({ resumed: 0, verified: 0, failed: 1 });
    t.bucket.failOn = null;
    t.time += HOUR;
    expect(await t.followUp()).toEqual({ resumed: 1, verified: 0, failed: 0 });
    expect(t.traces()).toEqual([]);
    expect(t.db.data(RECORD)).toMatchObject({ status: "completed", uid: UID, source: "admin" });

    // كتابة متأخرة من جهاز تاني لسه معاه توكن، وإشعار متأخر عند صاحب العمل
    t.db.seed(`users/${UID}`, { email: EMAIL });
    t.db.seed("notifications/late", { userId: EMP, type: "new_applicant", message: newApplicantMessage("محاسب", NAME), seekerId: UID });
    t.time += HOUR;
    expect((await t.followUp()).verified).toBe(0); // لسه مفاتش ساعتين
    t.time += 23 * HOUR;
    expect(await t.followUp()).toEqual({ resumed: 0, verified: 1, failed: 0 });
    expect(t.traces()).toEqual([]);
    const record = t.db.data(RECORD);
    expect(record).toMatchObject({ status: "verified", source: "admin" });
    expect(record.uid).toBeUndefined();
    expect(JSON.stringify(record) + RECORD).not.toMatch(new RegExp(`${UID}|${NAME}|${EMAIL}`));
    expect(await t.followUp()).toEqual({ resumed: 0, verified: 0, failed: 0 });
  });

  test("logs contain no uid, name, email or phone, even when errors do", async () => {
    const t = setup();
    const leaky = () => Object.assign(new Error(`users/${UID} ${NAME} ${EMAIL}`), { code: `bad ${UID}` });
    const deleteUser = t.auth.deleteUser.bind(t.auth);
    t.auth.deleteUser = async () => {
      throw leaky();
    };
    await expect(t.remove()).rejects.toMatchObject({ message: expect.not.stringContaining(UID) });
    t.auth.getUserByEmail = async () => {
      throw leaky();
    };
    await expect(t.find(EMAIL)).rejects.toMatchObject({ code: "internal" });
    t.time += HOUR;
    await t.followUp();
    t.auth.deleteUser = deleteUser;
    t.time += HOUR;
    await t.followUp();
    const text = JSON.stringify(t.logs);
    expect(t.logs.length).toBeGreaterThan(4);
    expect(text).toContain('"code":"unknown"');
    expect(text).toContain('"applications":2');
    expect(text).not.toMatch(new RegExp(`${UID}|${NAME}|${EMAIL}|01000000001`));
  });
});
