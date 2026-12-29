// اختبارات companyLinks.js على Firestore وهمي وWeb Risk وهمي: من غير emulator ولا أي طلب حقيقي.
// التشغيل: من فولدر functions: npx jest test/companyLinks.test.js
const { HttpsError } = require("firebase-functions/v2/https");
const { FakeFirestore } = require("./fakeFirestore");
const { createCompanyLinks, createWebRiskCheck, normalizeCompanyLink, MAX_SAVES_PER_DAY, COMPANY_LINK_MESSAGES: MSG } = require("../companyLinks");

const EMP = { uid: "uidEmp", token: { email: "hr@example.test", email_verified: true } };
const ADMIN = { uid: "uidAdmin", token: { email: "admin@example.test", email_verified: true } };
const LINKS = {
  websiteURL: "https://example.test/",
  facebookURL: "https://www.facebook.com/company",
  linkedinURL: "https://eg.linkedin.com/company/x",
  instagramURL: "https://instagram.com/x",
};
const EMPTY = { websiteURL: "", facebookURL: "", linkedinURL: "", instagramURL: "" };

function setup({ employer = { companyName: "شركة", plan: "free" }, day = "2026-12-29T10:00:00Z" } = {}) {
  const db = new FakeFirestore();
  if (employer) db.seed("employers/uidEmp", employer);
  const t = {
    db,
    date: new Date(day),
    checked: [],
    unsafe: new Set(),
    riskFails: false,
    onCheck: null,
    logs: [],
  };
  const api = createCompanyLinks({
    getDb: () => db,
    isUnsafe: async (url) => {
      t.checked.push(url);
      if (t.onCheck) await t.onCheck(url);
      if (t.riskFails) throw new Error("timeout");
      return t.unsafe.has(url);
    },
    // نفس شروط assertAdminCaller في index.js (الدالة الحقيقية متجربة تحت من index.js نفسها)
    assertAdminCaller: (r) => {
      if (!r.auth) throw new HttpsError("unauthenticated", "x");
      if (r.auth.token.email !== ADMIN.token.email || r.auth.token.email_verified !== true) throw new HttpsError("permission-denied", "x");
    },
    logger: { info: (...args) => t.logs.push(args), warn() {}, error() {} },
    now: () => t.date,
    serverTimestamp: () => "<now>",
  });
  t.save = (links, auth = EMP) => api.submitCompanyLinks({ auth, data: { ...EMPTY, ...links } });
  t.saveRaw = (data, auth = EMP) => api.submitCompanyLinks({ auth, data });
  t.review = (decision, websiteURL = LINKS.websiteURL, auth = ADMIN) => api.adminReviewCompanyWebsite({ auth, data: { uid: "uidEmp", websiteURL, decision } });
  t.clear = (auth = ADMIN, data = { uid: "uidEmp" }) => api.adminClearCompanyLinks({ auth, data });
  t.pub = () => db.data("company_links/uidEmp");
  t.rev = () => db.data("company_link_reviews/uidEmp");
  return t;
}
const code = (c, extra = {}) => expect.objectContaining({ code: c, ...extra });

describe("normalizeCompanyLink", () => {
  test.each([
    ["websiteURL", "https://example.com", "https://example.com/"],
    ["websiteURL", "  example.com/about?x=1 ", "https://example.com/about?x=1"],
    ["websiteURL", "HTTPS://Example.COM/A", "https://example.com/A"],
    ["websiteURL", "https://شركة.مصر/", "https://xn--ogbpi5d.xn--wgbh1c/"],
    ["websiteURL", "", ""],
    ["facebookURL", "facebook.com/company", "https://facebook.com/company"],
    ["facebookURL", "https://m.facebook.com/profile.php?id=1", "https://m.facebook.com/profile.php?id=1"],
    ["facebookURL", "https://fb.com/company", "https://fb.com/company"],
    ["linkedinURL", "https://eg.linkedin.com/company/x/", "https://eg.linkedin.com/company/x/"],
    ["instagramURL", "https://www.instagram.com/x", "https://www.instagram.com/x"],
  ])("مقبول %s: %s", (field, raw, url) => {
    expect(normalizeCompanyLink(field, raw)).toEqual({ url });
  });

  test.each([
    ["websiteURL", "http://example.com", "websiteHttps"],
    ["websiteURL", "ftp://example.com", "websiteHttps"],
    ["websiteURL", "javascript:alert(1)", "invalid"],
    ["websiteURL", "javascript://example.com/%0aalert(1)", "websiteHttps"],
    ["websiteURL", "data:text/html,x", "invalid"],
    ["websiteURL", "mailto:a@example.com", "invalid"],
    ["websiteURL", "https://user:pass@example.com", "invalid"],
    ["websiteURL", "https://facebook.com@evil.test/", "invalid"],
    ["websiteURL", "https://example.com:8443/", "invalid"],
    ["websiteURL", "https://localhost/", "invalid"],
    ["websiteURL", "https://127.0.0.1/", "invalid"],
    ["websiteURL", "https://[::1]/", "invalid"],
    ["websiteURL", "https://exa mple.com", "invalid"],
    ["websiteURL", 'https://example.com/"onmouseover=x', "invalid"],
    ["websiteURL", "نص عادي", "invalid"],
    ["websiteURL", `https://example.com/${"a".repeat(300)}`, "tooLong"],
    ["websiteURL", `https://example.com/${"ش".repeat(100)}`, "tooLong"],
    ["websiteURL", "https://wa.me/201000000000", "messaging"],
    ["websiteURL", "https://api.whatsapp.com/send?phone=2", "messaging"],
    ["websiteURL", "t.me/x", "messaging"],
    ["websiteURL", "https://bit.ly/x", "shortener"],
    ["websiteURL", "https://www.tinyurl.com/x", "shortener"],
    ["facebookURL", "http://facebook.com/x", "https"],
    ["facebookURL", "https://facebook.com.evil.test/x", "facebookURL"],
    ["facebookURL", "https://notfacebook.com/x", "facebookURL"],
    ["facebookURL", "https://facebook.com/", "facebookURL"],
    ["facebookURL", "https://l.facebook.com/l.php?u=https://evil.test", "facebookURL"],
    ["facebookURL", "https://www.facebook.com/l.php?u=https://evil.test", "facebookURL"],
    ["facebookURL", "https://fb.me/x", "facebookURL"],
    ["linkedinURL", "https://facebook.com/x", "linkedinURL"],
    ["linkedinURL", "https://www.linkedin.com/redir/redirect?url=x", "linkedinURL"],
    ["instagramURL", "https://instagram.com.evil.test/x", "instagramURL"],
  ])("مرفوض %s: %s", (field, raw, key) => {
    expect(normalizeCompanyLink(field, raw)).toEqual({ error: MSG[key] });
  });
});

describe("submitCompanyLinks: مين يقدر يحفظ", () => {
  test("من غير تسجيل دخول", async () => {
    await expect(setup().save(LINKS, null)).rejects.toEqual(code("unauthenticated"));
  });
  test("حساب مالوش شركة (باحث مثلًا)", async () => {
    const t = setup({ employer: null });
    await expect(t.save(LINKS)).rejects.toEqual(code("failed-precondition"));
    expect([t.pub(), t.rev(), t.checked]).toEqual([undefined, undefined, []]);
  });
  test("شركة محظورة", async () => {
    const t = setup({ employer: { companyName: "x", banned: true } });
    await expect(t.save(LINKS)).rejects.toEqual(code("permission-denied"));
    expect([t.pub(), t.rev(), t.checked]).toEqual([undefined, undefined, []]);
  });
  test("uid مبعوت من المتصفح بيتجاهل: الكتابة على حساب صاحب الطلب بس", async () => {
    const t = setup();
    t.db.seed("employers/uidOther", { companyName: "تانية" });
    await t.saveRaw({ ...LINKS, uid: "uidOther", employerId: "uidOther" });
    expect(t.db.data("company_links/uidOther")).toBeUndefined();
    expect(t.db.data("company_link_reviews/uidOther")).toBeUndefined();
    expect(t.pub().facebookURL).toBe(LINKS.facebookURL);
  });
  test.each([[undefined], [{}], [{ facebookURL: "https://facebook.com/x" }], [{ ...EMPTY, websiteURL: 5 }]])("طلب ناقص %#: مرفوض ومبيمسحش المحفوظ", async (data) => {
    const t = setup();
    await t.save(LINKS);
    const before = t.pub();
    await expect(t.saveRaw(data)).rejects.toEqual(code("invalid-argument"));
    expect(t.pub()).toEqual(before);
  });
});

describe("submitCompanyLinks: الحفظ والموافقة", () => {
  test("السوشيال بتظهر على طول، والموقع pending ومش في المستند العام", async () => {
    const t = setup();
    expect(await t.save(LINKS)).toEqual({ links: LINKS, websiteStatus: "pending" });
    const { websiteURL, ...social } = LINKS;
    expect(t.pub()).toEqual(social);
    expect(t.rev()).toEqual({ websiteURL, websiteStatus: "pending", submittedAt: "<now>", reviewedAt: null, saveDay: "2026-12-29", saveCount: 1 });
    expect(t.checked.sort()).toEqual(Object.values(LINKS).sort());
  });
  test("موقع بس: مفيش مستند عام خالص لحد الموافقة", async () => {
    const t = setup();
    await t.save({ websiteURL: LINKS.websiteURL });
    expect(t.pub()).toBeUndefined();
    await t.review("approve");
    expect(t.pub()).toEqual({ websiteURL: LINKS.websiteURL });
    expect(t.rev().websiteStatus).toBe("approved");
  });
  test("تعديل السوشيال بيسيب الموقع المعتمد، والفحص للمتغيّر بس", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    t.checked = [];
    const next = { ...LINKS, facebookURL: "https://facebook.com/new" };
    expect(await t.save(next)).toEqual({ links: next, websiteStatus: "approved" });
    expect(t.pub()).toEqual(next);
    expect(t.checked).toEqual(["https://facebook.com/new"]);
  });
  test("تغيير الموقع المعتمد: القديم بيختفي على طول والجديد pending", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    await t.save({ ...LINKS, websiteURL: "https://new.test/" });
    expect(t.pub()).not.toHaveProperty("websiteURL");
    expect(JSON.stringify(t.pub())).not.toMatch(/example\.test|new\.test/);
    expect(t.rev()).toMatchObject({ websiteURL: "https://new.test/", websiteStatus: "pending" });
  });
  test("موقع مرفوض بيفضل مرفوض مع تعديل رابط تاني، وتغييره بيرجّعه pending", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("reject");
    expect(t.pub()).not.toHaveProperty("websiteURL");
    expect((await t.save({ ...LINKS, facebookURL: "" })).websiteStatus).toBe("rejected");
    expect((await t.save({ ...LINKS, websiteURL: "https://new.test/" })).websiteStatus).toBe("pending");
  });
  test("مسح كل الروابط: من غير فحص، والمستند العام بيتمسح", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    t.checked = [];
    t.riskFails = true;
    expect(await t.save({})).toEqual({ links: EMPTY, websiteStatus: null });
    expect(t.pub()).toBeUndefined();
    expect(t.rev()).toEqual({ saveDay: "2026-12-29", saveCount: 2 });
    expect(t.checked).toEqual([]);
  });
  test("مستند صاحب العمل نفسه مبيتغيّرش", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    expect(t.db.data("employers/uidEmp")).toEqual({ companyName: "شركة", plan: "free" });
  });
  test("رابط غلط: مفيش فحص ولا كتابة، والرسالة للحقل", async () => {
    const t = setup();
    await expect(t.save({ ...LINKS, facebookURL: "https://evil.test/x" })).rejects.toEqual(
      code("invalid-argument", { details: { fieldErrors: { facebookURL: MSG.facebookURL } } })
    );
    expect([t.pub(), t.rev(), t.checked]).toEqual([undefined, undefined, []]);
  });
});

describe("submitCompanyLinks: Web Risk والحد اليومي", () => {
  test("رابط خطر: الحفظ كله بيترفض والقديم بيفضل", async () => {
    const t = setup();
    await t.save({ facebookURL: LINKS.facebookURL });
    t.unsafe.add(LINKS.instagramURL);
    await expect(t.save({ ...LINKS })).rejects.toEqual(code("invalid-argument", { details: { fieldErrors: { instagramURL: MSG.unsafe } } }));
    expect(t.pub()).toEqual({ facebookURL: LINKS.facebookURL });
    expect(t.rev()).not.toHaveProperty("websiteURL");
  });
  test("الفحص فشل: الحفظ بيترفض والمنشور بيفضل زي ما هو", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    t.riskFails = true;
    await expect(t.save({ ...LINKS, websiteURL: "https://new.test/" })).rejects.toEqual(code("unavailable", { message: MSG.riskUnavailable }));
    expect(t.pub()).toEqual(LINKS);
    expect(t.rev()).toMatchObject({ websiteURL: LINKS.websiteURL, websiteStatus: "approved" });
  });
  test(`${MAX_SAVES_PER_DAY} حفظ في اليوم، والحفظ من غير تغيير مبيتحسبش، والعداد بيتصفّر اليوم اللي بعده بتوقيت القاهرة`, async () => {
    expect(MAX_SAVES_PER_DAY).toBe(20);
    const t = setup({ day: "2026-12-29T21:30:00Z" });
    for (let i = 1; i <= 20; i++) await t.save({ facebookURL: `https://facebook.com/p${i}` });
    await t.save({ facebookURL: "https://facebook.com/p20" });
    expect(t.rev().saveCount).toBe(20);
    t.checked = [];
    await expect(t.save({ facebookURL: "https://facebook.com/p21" })).rejects.toEqual(code("resource-exhausted"));
    expect(t.checked).toEqual([]);
    expect(t.pub()).toEqual({ facebookURL: "https://facebook.com/p20" });
    t.date = new Date("2026-12-29T22:30:00Z");
    await t.save({ facebookURL: "https://facebook.com/p21" });
    expect(t.rev()).toMatchObject({ saveDay: "2026-12-30", saveCount: 1 });
  });
  test("محاولات مرفوضة من Web Risk بتتحسب من الحد", async () => {
    const t = setup();
    t.unsafe.add(LINKS.facebookURL);
    for (let i = 0; i < 20; i++) await expect(t.save({ facebookURL: LINKS.facebookURL })).rejects.toEqual(code("invalid-argument"));
    await expect(t.save({ facebookURL: LINKS.facebookURL })).rejects.toEqual(code("resource-exhausted"));
    expect(t.checked).toHaveLength(20);
  });
  test("حظر أثناء الفحص: مفيش نشر", async () => {
    const t = setup();
    t.onCheck = () => t.db.seed("employers/uidEmp", { companyName: "x", banned: true });
    await expect(t.save(LINKS)).rejects.toEqual(code("permission-denied"));
    expect(t.pub()).toBeUndefined();
  });
  test("حفظ تاني خلص أثناء الفحص: الأول بيترفض ومبيكتبش فوقه", async () => {
    const t = setup();
    t.onCheck = async (url) => {
      if (url.endsWith("/slow")) t.db.seed("company_links/uidEmp", { facebookURL: "https://facebook.com/fast" });
    };
    await expect(t.save({ facebookURL: "https://facebook.com/slow" })).rejects.toEqual(code("aborted"));
    expect(t.pub()).toEqual({ facebookURL: "https://facebook.com/fast" });
  });
});

describe("adminReviewCompanyWebsite", () => {
  test.each([
    ["من غير دخول", null, "unauthenticated"],
    ["صاحب العمل نفسه", EMP, "permission-denied"],
    ["إيميل أدمن مش متأكد", { ...ADMIN, token: { email: ADMIN.token.email, email_verified: false } }, "permission-denied"],
  ])("%s: مرفوض ومفيش تغيير", async (_n, auth, expected) => {
    const t = setup();
    await t.save(LINKS);
    const before = [t.pub(), t.rev()];
    for (const d of ["approve", "reject"]) await expect(t.review(d, LINKS.websiteURL, auth)).rejects.toEqual(code(expected));
    expect([t.pub(), t.rev()]).toEqual(before);
  });
  test("صاحب العمل غيّر الرابط بعد فتح القايمة: القرار مرفوض", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.save({ ...LINKS, websiteURL: "https://new.test/" });
    for (const d of ["approve", "reject"]) await expect(t.review(d)).rejects.toEqual(code("failed-precondition"));
    expect(t.pub()).not.toHaveProperty("websiteURL");
    expect(t.rev().websiteStatus).toBe("pending");
  });
  test("الرابط اتغيّر أثناء فحص الموافقة: مبيتنشرش", async () => {
    const t = setup();
    await t.save(LINKS);
    t.onCheck = () => t.db.seed("company_link_reviews/uidEmp", { websiteURL: "https://new.test/", websiteStatus: "pending" });
    await expect(t.review("approve")).rejects.toEqual(code("failed-precondition"));
    expect(t.pub()).not.toHaveProperty("websiteURL");
  });
  test("الموافقة بتفحص تاني: خطر أو فشل الفحص = مفيش موافقة", async () => {
    const t = setup();
    await t.save(LINKS);
    t.unsafe.add(LINKS.websiteURL);
    await expect(t.review("approve")).rejects.toEqual(code("failed-precondition", { message: MSG.unsafeReview }));
    t.riskFails = true;
    await expect(t.review("approve")).rejects.toEqual(code("unavailable"));
    expect(t.pub()).not.toHaveProperty("websiteURL");
    await t.review("reject"); // الرفض مش محتاج فحص
    expect(t.rev().websiteStatus).toBe("rejected");
  });
  test("شركة محظورة: مفيش موافقة", async () => {
    const t = setup();
    await t.save(LINKS);
    t.db.seed("employers/uidEmp", { banned: true });
    await expect(t.review("approve")).rejects.toEqual(code("failed-precondition"));
    expect(t.pub()).not.toHaveProperty("websiteURL");
  });
  test("قرار على رابط اتراجع قبل كده أو بيانات غلط: مرفوض", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    await expect(t.review("reject")).rejects.toEqual(code("failed-precondition"));
    await expect(t.review("delete")).rejects.toEqual(code("invalid-argument"));
    await expect(t.review("approve", "")).rejects.toEqual(code("invalid-argument"));
    expect(t.pub()).toEqual(LINKS);
  });
});

describe("adminClearCompanyLinks", () => {
  const dump = (db) => Object.fromEntries([...db._docs].filter(([, e]) => e.data !== undefined).map(([p, e]) => [p, e.data]));
  test.each([
    ["من غير دخول", null, "unauthenticated"],
    ["صاحب العمل نفسه", EMP, "permission-denied"],
    ["إيميل أدمن مش متأكد", { ...ADMIN, token: { email: ADMIN.token.email, email_verified: false } }, "permission-denied"],
  ])("%s: مرفوض ومفيش تغيير", async (_n, auth, expected) => {
    const t = setup();
    await t.save(LINKS);
    const before = dump(t.db);
    await expect(t.clear(auth)).rejects.toEqual(code(expected));
    expect(dump(t.db)).toEqual(before);
  });
  test("بيمسح الروابط المنشورة ويرفض الموقع، ومفيش أي حاجة تانية بتتغيّر", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    for (const p of ["company_links", "company_link_reviews", "employers"]) t.db.seed(`${p}/uidOther`, { websiteURL: "https://other.test/", websiteStatus: "approved" });
    const before = dump(t.db);
    t.logs.length = 0;
    expect(await t.clear()).toEqual({ linksRemoved: true, websiteRejected: true });
    const { "company_links/uidEmp": removed, "company_link_reviews/uidEmp": review, ...rest } = before;
    expect(removed).toEqual(LINKS);
    expect(review).toMatchObject({ websiteStatus: "approved", saveDay: "2026-12-29", saveCount: 1 });
    expect(dump(t.db)).toEqual({ ...rest, "company_link_reviews/uidEmp": { ...review, websiteStatus: "rejected", reviewedAt: "<now>" } });
    expect(t.logs).toHaveLength(1);
    expect(JSON.stringify(t.logs)).not.toMatch(/https?:|example\.test|facebook|linkedin|instagram/);
  });
  test("موقع pending بيترفض كمان، والموافقة عليه بعدها مرفوضة", async () => {
    const t = setup();
    await t.save({ websiteURL: LINKS.websiteURL });
    expect(await t.clear()).toEqual({ linksRemoved: false, websiteRejected: true });
    await expect(t.review("approve")).rejects.toEqual(code("failed-precondition"));
    expect(t.pub()).toBeUndefined();
  });
  test("سوشيال من غير موقع: مستند المراجعة (العداد) زي ما هو", async () => {
    const t = setup();
    await t.save({ facebookURL: LINKS.facebookURL });
    const review = t.rev();
    expect(await t.clear()).toEqual({ linksRemoved: true, websiteRejected: false });
    expect(t.pub()).toBeUndefined();
    expect(t.rev()).toEqual(review);
  });
  test("شركة من غير روابط: مفيش أي مستند بيتعمل", async () => {
    const t = setup();
    const before = dump(t.db);
    expect(await t.clear()).toEqual({ linksRemoved: false, websiteRejected: false });
    expect(dump(t.db)).toEqual(before);
  });
  test("حفظ نفس الروابط بعد المسح: الموقع بيفضل مرفوض والسوشيال بتتفحص تاني، وموقع مختلف بيبقى pending", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    await t.clear();
    t.checked = [];
    expect((await t.save(LINKS)).websiteStatus).toBe("rejected");
    const { websiteURL, ...social } = LINKS;
    expect(t.pub()).toEqual(social);
    expect(t.checked.sort()).toEqual(Object.values(social).sort());
    expect(t.rev()).toMatchObject({ websiteURL, websiteStatus: "rejected", saveCount: 2 });
    expect((await t.save({ ...LINKS, websiteURL: "https://new.test/" })).websiteStatus).toBe("pending");
    expect(t.pub()).toEqual(social);
  });
  test("مسح أثناء حفظ شغال: الحفظ القديم مبيرجّعش الروابط الممسوحة", async () => {
    const t = setup();
    await t.save(LINKS);
    await t.review("approve");
    t.onCheck = () => t.clear();
    await expect(t.save({ ...LINKS, facebookURL: "https://facebook.com/new" })).rejects.toEqual(code("aborted"));
    expect(t.pub()).toBeUndefined();
  });
  test.each([[undefined], [{}], [{ uid: "" }], [{ uid: "a/b" }], [{ uid: 5 }]])("uid غلط %#: مرفوض", async (data) => {
    await expect(setup().clear(ADMIN, data ?? null)).rejects.toEqual(code("invalid-argument"));
  });
});

describe("createWebRiskCheck (fetch وهمي)", () => {
  const ok = (body) => ({ ok: true, status: 200, json: async () => body });
  function check(responses, opts = {}) {
    const calls = [];
    const logs = [];
    const log = (m) => logs.push(m);
    const isUnsafe = createWebRiskCheck({
      getAccessToken: opts.getAccessToken || (async () => "tok"),
      logger: { warn: log, error: log },
      timeoutMs: opts.timeoutMs,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        const r = responses[calls.length - 1];
        if (r === "hang") return new Promise(() => {});
        if (r instanceof Error) throw r;
        return r;
      },
    });
    return { isUnsafe, calls, logs };
  }
  test("الطلب: العنوان والأنواع التلاتة والرابط والـtoken، من غير key", async () => {
    const t = check([ok({})]);
    expect(await t.isUnsafe("https://a.test/?x=1&y=2")).toBe(false);
    const u = new URL(t.calls[0].url);
    expect(u.origin + u.pathname).toBe("https://webrisk.googleapis.com/v1/uris:search");
    expect(u.searchParams.getAll("threatTypes")).toEqual(["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]);
    expect(u.searchParams.get("uri")).toBe("https://a.test/?x=1&y=2");
    expect(u.searchParams.has("key")).toBe(false);
    expect(t.calls[0].init.headers).toEqual({ Authorization: "Bearer tok" });
  });
  test("رابط خطر", async () => {
    expect(await check([ok({ threat: { threatTypes: ["MALWARE"] } })]).isUnsafe("https://a.test/")).toBe(true);
  });
  test.each([["HTTP 500", { ok: false, status: 500 }], ["شبكة", new Error("net")], ["مهلة", "hang"], ["رد غلط", ok(null)]])(
    "%s مرة: محاولة تانية بتنجح",
    async (_n, first) => {
      const t = check([first, ok({})], { timeoutMs: 20 });
      expect(await t.isUnsafe("https://a.test/")).toBe(false);
      expect(t.calls).toHaveLength(2);
    }
  );
  test("محاولتين فاشلين: بيرمي، من غير محاولة تالتة، والرابط مش في اللوج", async () => {
    const t = check(["hang", { ok: false, status: 403 }, ok({})], { timeoutMs: 20 });
    await expect(t.isUnsafe("https://secret-link.test/")).rejects.toThrow("HTTP 403");
    expect(t.calls).toHaveLength(2);
    expect(t.logs.join()).not.toContain("secret-link");
  });
  test("الـtoken فشل أو اتأخر: بيرمي ومفيش طلب", async () => {
    for (const getAccessToken of [async () => { throw new Error("no token"); }, () => new Promise(() => {})]) {
      const t = check([], { getAccessToken, timeoutMs: 20 });
      await expect(t.isUnsafe("https://a.test/")).rejects.toThrow();
      expect(t.calls).toHaveLength(0);
    }
  });
});

// الدالتين المنشورتين فعلًا من index.js: فحص الحساب بيحصل على السيرفر قبل أي قراءة أو فحص رابط
describe("index.js: submitCompanyLinks وadminReviewCompanyWebsite وadminClearCompanyLinks", () => {
  const index = require("../index");
  const data = { uid: "uidEmp", websiteURL: LINKS.websiteURL, decision: "approve" };
  test("من غير دخول", async () => {
    await expect(index.submitCompanyLinks.run({ data: LINKS })).rejects.toEqual(code("unauthenticated"));
    await expect(index.adminReviewCompanyWebsite.run({ data })).rejects.toEqual(code("unauthenticated"));
    await expect(index.adminClearCompanyLinks.run({ data })).rejects.toEqual(code("unauthenticated"));
  });
  test.each([
    ["صاحب عمل", EMP],
    ["إيميل الأدمن من غير تأكيد", { uid: "x", token: { email: "elshoghl27@gmail.com", email_verified: false } }],
  ])("مراجعة الموقع ومسح الروابط بحساب %s: مرفوضين", async (_n, auth) => {
    await expect(index.adminReviewCompanyWebsite.run({ auth, data })).rejects.toEqual(code("permission-denied"));
    await expect(index.adminClearCompanyLinks.run({ auth, data })).rejects.toEqual(code("permission-denied"));
  });
});
