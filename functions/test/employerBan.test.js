// اختبارات employerBan.js (حظر حساب صاحب عمل واحد) على Firestore وAuth وهميين — من غير emulator ولا بيانات حقيقية.
// التشغيل: من فولدر functions: npx jest test/employerBan.test.js
// banSuite.js هي نفس مجموعة السلوك اللي اتشغّلت على adminSetEmployerBanned القديم في index.js قبل الـrefactor (ونجحت).
const { HttpsError } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");
const { FakeFirestore, FakeAuth, DELETE_FIELD } = require("./fakeFirestore");
const { runBanSuite } = require("./banSuite");
const { createEmployerBan, createAdminSetEmployerBanned } = require("../employerBan");

const ADMIN_EMAIL = "admin@example.test";

function makeEnv() {
  const db = new FakeFirestore();
  const auth = new FakeAuth();
  const TS = Timestamp.fromMillis(42);

  // نسخ حرفية من index.js (بس getAuth()/ADMIN_EMAILS/logger جايين من هنا) — index.js بيمرر الأصلية نفسها
  function assertAdminCaller(request) {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
    }
    const email = request.auth.token.email || "";
    if (![ADMIN_EMAIL].includes(email) || request.auth.token.email_verified !== true) {
      throw new HttpsError("permission-denied", "الإجراء ده للأدمن بس (بإيميل متأكد)");
    }
  }
  async function loadEmployerForAdminAction(fdb, rawEmployerId) {
    const employerId = typeof rawEmployerId === "string" ? rawEmployerId.trim() : "";
    if (!employerId) {
      throw new HttpsError("invalid-argument", "employerId ناقص");
    }
    const snap = await fdb.collection("employers").doc(employerId).get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "صاحب العمل مش موجود");
    }
    let authUserExists = true;
    let authEmail = "";
    try {
      const authUser = await auth.getUser(employerId);
      authEmail = authUser.email || "";
    } catch (err) {
      if (err.code !== "auth/user-not-found") throw err;
      authUserExists = false;
    }
    if ([ADMIN_EMAIL].includes(authEmail)) {
      throw new HttpsError("permission-denied", "مينفعش تنفّذ الإجراء ده على حساب أدمن");
    }
    return { employerId, ref: snap.ref, data: snap.data(), authUserExists };
  }
  async function guardedAdminAction(name, fn) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", "حصلت مشكلة أثناء التنفيذ — جرّب تاني (الإعادة آمنة)");
    }
  }

  const ban = createEmployerBan({ getDb: () => db, getAuth: () => auth, serverTimestamp: () => TS, deleteField: () => DELETE_FIELD });
  const call = createAdminSetEmployerBanned({
    assertAdminCaller,
    guardedAdminAction,
    loadEmployerForAdminAction,
    getDb: () => db,
    HttpsError,
    core: ban.setEmployerBannedCore,
  });
  return { db, auth, TS, ADMIN_EMAIL, call, ban };
}

runBanSuite("employerBan.js", makeEnv);

describe("setEmployerBannedCore مباشرة (اللي حظر الشركة بيستخدمه)", () => {
  test("من غير authUserExists بيجيب وجود المستخدم من Auth بنفسه", async () => {
    const env = makeEnv();
    env.db.seed("employers/uidE", { companyName: "شركة" });
    env.auth.users.set("uidE", { uid: "uidE", email: "e@example.test", disabled: false });
    expect(await env.ban.setEmployerBannedCore("uidE", true)).toEqual({ banned: true, jobsDeactivated: 0 });
    expect(env.auth.users.get("uidE").disabled).toBe(true);
    expect(await env.ban.authUserExists("uidE")).toBe(true);
    expect(await env.ban.authUserExists("uidNobody")).toBe(false);
  });
});
