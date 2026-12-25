// اختبارات employerJobExpiryReminders على Firestore وهمي في الذاكرة (fakeFirestore.js): من غير emulator ولا بيانات حقيقية
// ولا أي إرسال. التشغيل: من فولدر functions: npx jest test/jobExpiryReminders.test.js
const { Timestamp } = require("firebase-admin/firestore");
const { FakeFirestore } = require("./fakeFirestore");
const { createEmployerJobExpiryReminders } = require("../jobExpiryReminders");

const START = new Date("2026-12-12T05:30:00Z"); // 07:30 القاهرة
const HOUR = 3600000;
const LINK = "/employer?tab=company";

function setup({ maxEmails = 5, sendEmail = async () => true } = {}) {
  const db = new FakeFirestore();
  const t = { db, emails: [], pushes: [], logs: [], time: START.getTime(), sendEmail };
  const log = (...a) => t.logs.push(a);
  t.run = createEmployerJobExpiryReminders({
    getDb: () => db,
    sendEmail: async (m) => {
      const result = await t.sendEmail(m);
      if (result === true) t.emails.push(m);
      return result;
    },
    sendPush: async (m) => void t.pushes.push(m),
    isDeliverableEmail: (e) => typeof e === "string" && !e.endsWith("@elshoghl.internal") && e.includes("@"),
    buildEmailHeader: () => "<td>HEADER</td>",
    escapeHtml: (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    maxEmails,
    logger: { info: log, warn: log, error: log },
    now: () => new Date(t.time),
    serverTimestamp: () => Timestamp.fromMillis(t.time),
  });
  t.nextDay = () => (t.time += 24 * HOUR);
  t.employer = (uid, extra = {}, email = `${uid}@example.test`) => {
    db.seed(`employers/${uid}`, { companyName: `شركة ${uid}`, plan: "free", ...extra });
    db.seed(`users/${uid}`, { email });
  };
  t.job = (id, employerId, hours, extra = {}) =>
    db.seed(`job_posts/${id}`, { employerId, title: `وظيفة ${id}`, isActive: true, expiresAt: Timestamp.fromMillis(START.getTime() + hours * HOUR), ...extra });
  t.marker = (id) => db.data(`job_expiry_reminders/${id}`);
  t.notifs = () => [...db._docs].filter(([p]) => p.startsWith("notifications/")).map(([, e]) => e.data);
  return t;
}

describe("employerJobExpiryReminders", () => {
  test("only active jobs expiring within 0-48 hours; exact notification and push texts", async () => {
    const t = setup();
    t.employer("u1");
    t.job("in", "u1", 30, { title: "محاسب" });
    t.job("edge", "u1", 48);
    t.job("late", "u1", 48.01);
    t.job("expired", "u1", -1);
    t.job("paused", "u1", 20, { isActive: false });
    t.job("noDate", "u1", 20, { expiresAt: null });
    expect(await t.run()).toMatchObject({ jobsFound: 2, notificationsSent: 2, emailsSent: 1 });
    const body = 'تنتهي وظيفة "محاسب" يوم ١٣ ديسمبر ٢٠٢٦. يمكنكم تجديدها من لوحة التحكم.';
    expect(t.notifs()[0]).toEqual({ userId: "u1", type: "job_expiring", message: body, link: LINK, read: false, createdAt: Timestamp.fromDate(START) });
    expect(t.pushes[0]).toEqual({ userId: "u1", title: "وظيفة قاربت على الانتهاء", body, link: LINK });
    expect(["in", "edge", "late", "expired", "paused", "noDate"].filter((id) => t.marker(id))).toEqual(["in", "edge"]);
  });

  test("the date is the Cairo day, not the UTC day", async () => {
    const t = setup();
    t.employer("u1");
    t.job("a", "u1", 0, { expiresAt: Timestamp.fromDate(new Date("2026-12-13T22:30:00Z")) }); // 00:30 يوم 14 في القاهرة
    await t.run();
    expect(t.notifs()[0].message).toContain("١٤ ديسمبر ٢٠٢٦");
  });

  test("banned employer, banned company and deactivatedByBan are skipped", async () => {
    const t = setup();
    t.employer("b1", { banned: true });
    t.employer("b2");
    t.db.seed("employer_company/b2", { companyKey: "c1" });
    t.db.seed("companies/c1", { members: ["c1", "b2"], banned: true });
    t.employer("b3");
    t.job("a", "b1", 10);
    t.job("b", "b2", 10);
    t.job("c", "b3", 10, { deactivatedByBan: true });
    expect(await t.run()).toMatchObject({ jobsFound: 0, notificationsSent: 0, emailsSent: 0 });
    expect([t.notifs(), t.pushes, t.emails]).toEqual([[], [], []]);
    expect(t.marker("a")).toBeUndefined();
  });

  test("several jobs: one notification and push each, one email listing all of them, texts as agreed", async () => {
    const t = setup();
    t.employer("u1", { companyName: "شركة <تجربة>" });
    t.employer("u2");
    t.job("j1", "u1", 40, { title: "أمين مخزن" });
    t.job("j2", "u1", 10, { title: "محاسب" });
    t.job("j3", "u2", 20);
    expect(await t.run()).toMatchObject({ jobsFound: 3, notificationsSent: 3, emailsSent: 2 });
    expect(t.notifs()).toHaveLength(3);
    expect(t.pushes).toHaveLength(3);
    const mail = t.emails.find((m) => m.to === "u1@example.test");
    expect(mail.essential).toBeUndefined(); // من الحصة المشتركة لغير الأساسي
    expect(mail.subject).toBe("تنبيه: وظائف تنتهي خلال يومين على موقع الشغل");
    expect(mail.text).toBe(
      [
        "مرحبًا شركة <تجربة>،",
        "تنتهي الوظائف التالية خلال يومين:",
        "- محاسب: تنتهي يوم ١٢ ديسمبر ٢٠٢٦",
        "- أمين مخزن: تنتهي يوم ١٣ ديسمبر ٢٠٢٦",
        "يمكنكم تجديد أي وظيفة من لوحة التحكم ليستمر ظهورها للباحثين عن عمل. يُحتسب التجديد ضمن الحد الشهري للوظائف في باقتكم.",
        "",
        "تجديد الوظائف: https://www.elshoghl.com/employer?tab=company",
        "",
        "فريق الشغل",
        "elshoghl.com",
      ].join("\n")
    );
    expect(mail.html).toContain("شركة &lt;تجربة&gt;");
    expect(mail.html).toContain('href="https://www.elshoghl.com/employer?tab=company"');
    expect(mail.html).not.toContain("<تجربة>");
    expect(["j1", "j2", "j3"].every((id) => t.marker(id).emailedAt)).toBe(true);
  });

  test("phone account (no real email): notification and push, no email", async () => {
    const t = setup();
    t.employer("p1", {}, "phone+0100@elshoghl.internal");
    t.job("a", "p1", 10);
    expect(await t.run()).toMatchObject({ notificationsSent: 1, emailsSent: 0, emailsSkippedByQuotaOrCap: 0, employersWithoutEmail: 1 });
    expect(t.pushes).toHaveLength(1);
    expect(t.marker("a")).toMatchObject({ emailedAt: null });
  });

  test("cap 5: soonest expiry first, everyone is notified, the rest are emailed on the next run without a second notification", async () => {
    const t = setup();
    for (let i = 1; i <= 7; i++) {
      t.employer(`u${i}`);
      t.job(`j${i}`, `u${i}`, 47 - i); // u7 الأقرب
    }
    expect(await t.run()).toMatchObject({ jobsFound: 7, notificationsSent: 7, emailsSent: 5, emailsSkippedByQuotaOrCap: 2 });
    expect(t.emails.map((m) => m.to[1])).toEqual(["7", "6", "5", "4", "3"]);
    expect(t.marker("j1").emailedAt).toBeNull();
    t.nextDay();
    expect(await t.run()).toMatchObject({ notificationsSent: 0, emailsSent: 2, emailsSkippedByQuotaOrCap: 0 });
    expect(t.emails.slice(5).map((m) => m.to[1])).toEqual(["2", "1"]);
    expect(t.notifs()).toHaveLength(7);
    expect(t.pushes).toHaveLength(7);
  });

  test("shared quota used up (null) or Resend refuses (false): not marked, retried next run", async () => {
    const t = setup({ sendEmail: async () => null });
    ["u1", "u2"].forEach((u) => t.employer(u));
    t.job("a", "u1", 40);
    t.job("b", "u2", 45);
    let tries = 0;
    t.sendEmail = async () => (tries++, null);
    expect(await t.run()).toMatchObject({ notificationsSent: 2, emailsSent: 0, emailsSkippedByQuotaOrCap: 2 });
    expect(tries).toBe(1); // بعد أول رفض من الحصة مبنحاولش مع الباقي
    t.nextDay();
    t.sendEmail = async (m) => !m.to.startsWith("u1");
    expect(await t.run()).toMatchObject({ notificationsSent: 0, emailsSent: 1, emailsFailed: 1 });
    expect(t.marker("a").emailedAt).toBeNull();
    expect(t.marker("b").emailedAt).toBeTruthy();
  });

  test("marker: nothing again on the next run or a duplicate run; a renewed job gets one new reminder", async () => {
    const t = setup();
    t.employer("u1");
    t.job("a", "u1", 40);
    await Promise.all([t.run(), t.run()]); // تشغيلين متزامنين: إشعار واحد
    expect(t.notifs()).toHaveLength(1);
    const sent = t.emails.length;
    t.nextDay();
    expect(await t.run()).toMatchObject({ jobsFound: 1, notificationsSent: 0, emailsSent: 0 });
    expect(t.emails).toHaveLength(sent);

    t.time = START.getTime() + 29 * 24 * HOUR;
    t.job("a", "u1", 30 * 24); // اتجددت
    expect(await t.run()).toMatchObject({ notificationsSent: 1, emailsSent: 1 });
    expect(t.marker("a").expiresAt.toMillis()).toBe(START.getTime() + 30 * 24 * HOUR);
    expect(await t.run()).toMatchObject({ notificationsSent: 0, emailsSent: 0 });
  });

  test("one failing push does not stop the others, and logs hold counts only", async () => {
    const t = setup();
    t.employer("secretUid1", { companyName: "اسم سري" });
    t.employer("secretUid2");
    t.job("a", "secretUid1", 10);
    t.job("b", "secretUid2", 20);
    t.sendEmail = async (m) => {
      if (m.to.startsWith("secretUid1")) throw new Error(`boom ${m.to}`);
      return true;
    };
    expect(await t.run()).toMatchObject({ notificationsSent: 2, emailsSent: 1 });
    const text = JSON.stringify(t.logs);
    expect(text).toContain('"jobsFound":2');
    expect(text).not.toMatch(/secretUid|سري|example\.test|وظيفة [ab]/);
  });
});
