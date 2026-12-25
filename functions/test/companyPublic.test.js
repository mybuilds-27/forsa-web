// company_public/{uid} = { companyKey }: الكتابة مع الربط، والمسح مع فك الربط ومسح الحساب، وسكربت الملء — على Firestore
// وهمي في الذاكرة. التشغيل: من فولدر functions: npx jest test/companyPublic.test.js
const { FakeFirestore } = require("./fakeFirestore");
const { createCompanyAdmin, removeEmployerFromCompany } = require("../companyAdmin");
const { backfillCompanyPublic } = require("../scripts/backfill-company-public");

const NOW = new Date("2026-12-19T10:00:00Z");

function setup(...uids) {
  const db = new FakeFirestore();
  const api = createCompanyAdmin({
    getDb: () => db,
    startOfCairoMonth: () => new Date("2026-11-30T22:00:00Z"),
    assertAdminCaller: () => {},
    isAdminUid: async (uid) => uid === "uidAdmin",
    banEmployer: async () => {},
    now: () => NOW,
    serverTimestamp: () => NOW,
  });
  uids.forEach((u) => db.seed(`employers/${u}`, { companyName: `شركة ${u}`, plan: "free" }));
  const call = (name, data) => api[name]({ auth: { uid: "uidTheAdmin", token: {} }, data });
  const pub = (uid) => db.data(`company_public/${uid}`);
  const publicCount = async () => (await db.collection("company_public").get()).size;
  return { db, call, pub, publicCount };
}

describe("company_public", () => {
  test("الربط بيكتب companyKey بس، لكل الحسابات (الرئيسي كمان)", async () => {
    const t = setup("uidA", "uidB");
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    expect(t.pub("uidA")).toEqual({ companyKey: "uidA" });
    expect(t.pub("uidB")).toEqual({ companyKey: "uidA" });
    expect(await t.publicCount()).toBe(2);
  });

  test("ربط حساب تالت بشركة مرتبطة قبل company_public بيكمّل الأعضاء القدام", async () => {
    const t = setup("uidA", "uidB", "uidC");
    t.db.seed("companies/uidA", { members: ["uidA", "uidB"], banned: false });
    t.db.seed("employer_company/uidA", { companyKey: "uidA" });
    t.db.seed("employer_company/uidB", { companyKey: "uidA" });
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidC"] });
    for (const u of ["uidA", "uidB", "uidC"]) expect(t.pub(u)).toEqual({ companyKey: "uidA" });
  });

  test("ربط مرفوض: مفيش أي كتابة", async () => {
    const t = setup("uidA", "uidB", "uidAdmin");
    t.db.seed("employer_company/uidB", { companyKey: "uidZ" });
    await expect(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] })).rejects.toThrow();
    await expect(t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidAdmin"] })).rejects.toThrow();
    expect(await t.publicCount()).toBe(0);
  });

  test("فك الربط بيمسح مستند الحساب ده بس، والرئيسي لما يتفك لوحده كمان", async () => {
    const t = setup("uidA", "uidB", "uidC");
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB", "uidC"] });
    await t.call("adminUnlinkEmployer", { uid: "uidB" });
    expect(t.pub("uidB")).toBeUndefined();
    expect(t.pub("uidA")).toEqual({ companyKey: "uidA" });
    expect(t.pub("uidC")).toEqual({ companyKey: "uidA" });
    await expect(t.call("adminUnlinkEmployer", { uid: "uidA" })).rejects.toThrow();
    expect(t.pub("uidA")).toEqual({ companyKey: "uidA" });
    await t.call("adminUnlinkEmployer", { uid: "uidC" });
    await t.call("adminUnlinkEmployer", { uid: "uidA" });
    expect(await t.publicCount()).toBe(0);
  });

  test("مسح حساب صاحب عمل بيمسح مستنده بس", async () => {
    const t = setup("uidA", "uidB");
    await t.call("adminLinkEmployers", { primaryUid: "uidA", memberUids: ["uidB"] });
    await removeEmployerFromCompany(t.db, "uidB", () => NOW);
    expect(t.pub("uidB")).toBeUndefined();
    expect(t.pub("uidA")).toEqual({ companyKey: "uidA" });
  });
});

describe("backfillCompanyPublic", () => {
  function seedLinks(t) {
    t.db.seed("employer_company/uidA", { companyKey: "uidA", linkedBy: "x" });
    t.db.seed("employer_company/uidB", { companyKey: "uidA", linkedBy: "x" });
    t.db.seed("employer_company/uidBad", { companyKey: "" });
    t.db.seed("company_public/uidA", { companyKey: "uidA" });
  }

  test("dry-run هو الافتراضي: أعداد من غير أي كتابة", async () => {
    const t = setup();
    seedLinks(t);
    const before = JSON.stringify([...t.db._docs]);
    expect(await backfillCompanyPublic(t.db)).toEqual({ links: 3, invalid: 1, alreadyCorrect: 1, toWrite: 1, written: 0 });
    expect(JSON.stringify([...t.db._docs])).toBe(before);
  });

  test("apply بيكتب الناقص بس، والإعادة مبتكتبش حاجة", async () => {
    const t = setup();
    seedLinks(t);
    expect(await backfillCompanyPublic(t.db, { apply: true })).toEqual({ links: 3, invalid: 1, alreadyCorrect: 1, toWrite: 1, written: 1 });
    expect(t.pub("uidB")).toEqual({ companyKey: "uidA" });
    expect(t.pub("uidBad")).toBeUndefined();
    expect((await backfillCompanyPublic(t.db, { apply: true })).written).toBe(0);
  });
});
