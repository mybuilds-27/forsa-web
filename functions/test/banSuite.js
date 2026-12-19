// مجموعة اختبارات سلوك adminSetEmployerBanned (حظر/فك حظر حساب صاحب عمل واحد). مكتوبة على مستوى الـhandler عشان
// تشتغل زي ما هي على أي تنفيذ: الكود القديم في index.js (قبل الـrefactor)، والجديد (employerBan.js). makeEnv() بيرجّع
// { db, auth, call(request), TS, ADMIN_EMAIL } — TS هي القيمة اللي serverTimestamp بيرجّعها في التنفيذ ده.
// (الملف ده مش test بنفسه؛ employerBan.test.js بيشغّله.)
const { HttpsError } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");

const DAY = 24 * 3600 * 1000;

function runBanSuite(label, makeEnv) {
  const future = () => Timestamp.fromMillis(Date.now() + 10 * DAY);
  const past = () => Timestamp.fromMillis(Date.now() - DAY);

  function seedEmployer(env, uid = "uidE", extra = {}) {
    env.db.seed(`employers/${uid}`, { companyName: "شركة", plan: "free", ...extra });
  }
  const adminReq = (env, data) => ({ auth: { uid: "uidTheAdmin", token: { email: env.ADMIN_EMAIL, email_verified: true } }, data });
  async function codeOf(promise) {
    try {
      await promise;
    } catch (e) {
      expect(e).toBeInstanceOf(HttpsError);
      return e.code;
    }
    return "resolved";
  }

  describe(`adminSetEmployerBanned [${label}]`, () => {
    test("حظر: العلامة وbannedAt، الوظايف النشطة بتتقفل وتتعلّم، والباقي زي ما هو، وAuth بيتعطل والجلسات تتلغي", async () => {
      const env = makeEnv();
      seedEmployer(env);
      env.auth.users.set("uidE", { uid: "uidE", email: "e@example.test", disabled: false });
      env.db.seed("job_posts/j1", { employerId: "uidE", isActive: true, featured: true, featuredByAdmin: true, expiresAt: future(), title: "أ" });
      env.db.seed("job_posts/j2", { employerId: "uidE", isActive: true, featured: false, expiresAt: past(), title: "ب" }); // نشطة ومنتهية
      env.db.seed("job_posts/j3", { employerId: "uidE", isActive: false, featured: false, expiresAt: future(), title: "ج" }); // واقفة
      env.db.seed("job_posts/j4", { employerId: "uidOther", isActive: true, featured: true, expiresAt: future(), title: "د" });

      const res = await env.call(adminReq(env, { employerId: "uidE", banned: true }));

      expect(res).toEqual({ banned: true, jobsDeactivated: 2 });
      expect(env.db.data("employers/uidE")).toMatchObject({ banned: true, bannedAt: env.TS });
      expect(env.db.data("job_posts/j1")).toMatchObject({ isActive: false, featured: false, featuredByAdmin: false, deactivatedByBan: true });
      expect(env.db.data("job_posts/j2")).toMatchObject({ isActive: false, featured: false, featuredByAdmin: false, deactivatedByBan: true });
      expect(env.db.data("job_posts/j3")).toEqual({ employerId: "uidE", isActive: false, featured: false, expiresAt: expect.anything(), title: "ج" });
      expect(env.db.data("job_posts/j4")).toMatchObject({ isActive: true, featured: true });
      expect(env.db.data("job_posts/j4").deactivatedByBan).toBeUndefined();
      expect(env.auth.calls).toEqual([["updateUser", "uidE", { disabled: true }], ["revokeRefreshTokens", "uidE"]]);
    });

    test("فك الحظر: Auth الأول، العلامة بتتشال، والمعلّمة غير المنتهية بس بترجع نشطة", async () => {
      const env = makeEnv();
      seedEmployer(env, "uidE", { banned: true, bannedAt: Timestamp.fromMillis(1) });
      env.auth.users.set("uidE", { uid: "uidE", email: "e@example.test", disabled: true });
      env.db.seed("job_posts/j1", { employerId: "uidE", isActive: false, featured: false, featuredByAdmin: false, deactivatedByBan: true, expiresAt: future() });
      env.db.seed("job_posts/j2", { employerId: "uidE", isActive: false, featured: false, deactivatedByBan: true, expiresAt: past() });
      env.db.seed("job_posts/j3", { employerId: "uidE", isActive: false, featured: false, expiresAt: future() }); // وقفها بنفسه قبل الحظر

      const res = await env.call(adminReq(env, { employerId: "uidE", banned: false }));

      expect(res).toEqual({ banned: false, jobsReactivated: 1, jobsSkippedExpired: 1 });
      const emp = env.db.data("employers/uidE");
      expect(emp.banned).toBe(false);
      expect("bannedAt" in emp).toBe(false);
      expect(env.db.data("job_posts/j1")).toMatchObject({ isActive: true, featured: false, featuredByAdmin: false });
      expect("deactivatedByBan" in env.db.data("job_posts/j1")).toBe(false);
      expect(env.db.data("job_posts/j2").isActive).toBe(false);
      expect("deactivatedByBan" in env.db.data("job_posts/j2")).toBe(false);
      expect(env.db.data("job_posts/j3").isActive).toBe(false);
      expect(env.auth.calls).toEqual([["updateUser", "uidE", { disabled: false }]]);
      expect(env.auth.users.get("uidE").disabled).toBe(false);
    });

    test("التكرار آمن: حظر مرتين وفك حظر مرتين", async () => {
      const env = makeEnv();
      seedEmployer(env);
      env.auth.users.set("uidE", { uid: "uidE", email: "e@example.test", disabled: false });
      env.db.seed("job_posts/j1", { employerId: "uidE", isActive: true, featured: true, expiresAt: future() });
      expect(await env.call(adminReq(env, { employerId: "uidE", banned: true }))).toEqual({ banned: true, jobsDeactivated: 1 });
      expect(await env.call(adminReq(env, { employerId: "uidE", banned: true }))).toEqual({ banned: true, jobsDeactivated: 0 });
      expect(env.db.data("job_posts/j1")).toMatchObject({ isActive: false, deactivatedByBan: true });
      expect(await env.call(adminReq(env, { employerId: "uidE", banned: false }))).toEqual({ banned: false, jobsReactivated: 1, jobsSkippedExpired: 0 });
      expect(await env.call(adminReq(env, { employerId: "uidE", banned: false }))).toEqual({ banned: false, jobsReactivated: 0, jobsSkippedExpired: 0 });
      expect(env.db.data("job_posts/j1").isActive).toBe(true);
      expect(env.db.data("employers/uidE").banned).toBe(false);
    });

    test("أكتر من 400 وظيفة (أكتر من batch) بتتقفل كلها", async () => {
      const env = makeEnv();
      seedEmployer(env);
      env.auth.users.set("uidE", { uid: "uidE", email: "e@example.test" });
      for (let i = 0; i < 450; i++) env.db.seed(`job_posts/k${String(i).padStart(4, "0")}`, { employerId: "uidE", isActive: true, featured: false, expiresAt: future() });
      const res = await env.call(adminReq(env, { employerId: "uidE", banned: true }));
      expect(res.jobsDeactivated).toBe(450);
      expect(env.db.batchCommits).toBe(2);
    });

    test("حساب من غير مستخدم Auth: الحظر بيشتغل من غير نداءات Auth", async () => {
      const env = makeEnv();
      seedEmployer(env);
      env.db.seed("job_posts/j1", { employerId: "uidE", isActive: true, featured: false, expiresAt: future() });
      expect(await env.call(adminReq(env, { employerId: "uidE", banned: true }))).toEqual({ banned: true, jobsDeactivated: 1 });
      expect(await env.call(adminReq(env, { employerId: "uidE", banned: false }))).toEqual({ banned: false, jobsReactivated: 1, jobsSkippedExpired: 0 });
      expect(env.auth.calls).toEqual([]);
    });

    test("رفض: banned مش boolean، غير أدمن، صاحب عمل مش موجود، حساب أدمن — من غير أي تغيير", async () => {
      const env = makeEnv();
      seedEmployer(env);
      seedEmployer(env, "uidAdminAcc");
      env.auth.users.set("uidAdminAcc", { uid: "uidAdminAcc", email: env.ADMIN_EMAIL });
      const before = JSON.stringify([...env.db._docs]);
      expect(await codeOf(env.call(adminReq(env, { employerId: "uidE", banned: "yes" })))).toBe("invalid-argument");
      expect(await codeOf(env.call({ auth: { uid: "x", token: { email: "x@example.test", email_verified: true } }, data: { employerId: "uidE", banned: true } }))).toBe("permission-denied");
      expect(await codeOf(env.call({ data: { employerId: "uidE", banned: true } }))).toBe("unauthenticated");
      expect(await codeOf(env.call(adminReq(env, { employerId: "uidMissing", banned: true })))).toBe("not-found");
      expect(await codeOf(env.call(adminReq(env, { employerId: "", banned: true })))).toBe("invalid-argument");
      expect(await codeOf(env.call(adminReq(env, { employerId: "uidAdminAcc", banned: true })))).toBe("permission-denied");
      expect(JSON.stringify([...env.db._docs])).toBe(before);
      expect(env.auth.calls).toEqual([]);
    });
  });
}

module.exports = { runBanSuite };
