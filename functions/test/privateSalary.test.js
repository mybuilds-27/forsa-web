// اختبارات أداة نقل الراتب المخفي (privateSalary.js) على Firestore وهمي (fakeFirestore.js): من غير emulator ولا بيانات حقيقية.
// التشغيل: من فولدر functions: npx jest test/privateSalary.test.js
const { FakeFirestore, DELETE_FIELD } = require("./fakeFirestore");

let mockDb;
jest.mock("firebase-admin/firestore", () => ({ ...jest.requireActual("firebase-admin/firestore"), getFirestore: () => mockDb }));
const { createPrivateSalaryMigration } = require("../privateSalary");
const { adminMigratePrivateSalary: deployed } = require("../index");

const pub = (id) => `job_seekers/${id}`;
const priv = (id) => `job_seekers/${id}/private/contact`;
const UPDATED = { seconds: 1700000000 };
const base = { fullName: "منى تجربة", updatedAt: UPDATED };

const SEED = {
  [pub("hiddenFalse")]: { ...base, expectedSalary: 9000, showSalaryToEmployers: false },
  [priv("hiddenFalse")]: { phone: "01000000001", email: "mona@example.test" },
  [pub("hiddenMissing")]: { ...base, expectedSalary: 8000 },
  [pub("hiddenStale")]: { ...base, expectedSalary: 7000, showSalaryToEmployers: false },
  [priv("hiddenStale")]: { expectedSalary: 1 },
  [pub("hiddenZero")]: { ...base, expectedSalary: 0, showSalaryToEmployers: false },
  [pub("shown")]: { ...base, expectedSalary: 6000, showSalaryToEmployers: true },
  [pub("done")]: { ...base, showSalaryToEmployers: false },
  [priv("done")]: { phone: "01000000002", expectedSalary: 5000 },
  [pub("hiddenNull")]: { ...base, expectedSalary: null, showSalaryToEmployers: false },
  [pub("noSalary")]: { ...base },
};
const TOTAL = 8;

function setup(pageSize = 3) {
  const db = new FakeFirestore();
  for (const [path, data] of Object.entries(SEED)) db.seed(path, data);
  const logs = [];
  const log = (...args) => logs.push(args);
  const { adminMigratePrivateSalary } = createPrivateSalaryMigration({
    getDb: () => db,
    logger: { info: log, error: log },
    assertAdminCaller: () => {},
    deleteField: () => DELETE_FIELD,
    pageSize,
  });
  const dump = () => Object.fromEntries([...db._docs].filter(([, e]) => e.data !== undefined).map(([p, e]) => [p, e.data]));
  const versions = () => Object.fromEntries([...db._docs].map(([p, e]) => [p, e.version]));
  return { db, logs, dump, versions, run: (data) => adminMigratePrivateSalary({ data }) };
}

describe("adminMigratePrivateSalary", () => {
  test("dry: counts only, writes nothing", async () => {
    const t = setup();
    const before = t.versions();
    expect(await t.run({ mode: "dry" })).toEqual({ mode: "dry", applied: false, checked: TOTAL, toMove: 4, alreadyDone: 1, nothing: 3 });
    expect(t.versions()).toEqual(before);
    expect(t.db.batchCommits).toBe(0);
  });

  test("apply: hidden salaries move to private/contact, everything else stays", async () => {
    const t = setup();
    expect(await t.run({ mode: "apply" })).toEqual({ mode: "apply", applied: true, checked: TOTAL, toMove: 4, alreadyDone: 1, nothing: 3 });
    const after = t.dump();
    for (const [id, salary] of [["hiddenFalse", 9000], ["hiddenMissing", 8000], ["hiddenStale", 7000], ["hiddenZero", 0], ["done", 5000]]) {
      expect(after[pub(id)]).not.toHaveProperty("expectedSalary");
      expect(after[priv(id)].expectedSalary).toBe(salary);
    }
    expect(after[priv("hiddenFalse")]).toEqual({ phone: "01000000001", email: "mona@example.test", expectedSalary: 9000 });
    for (const id of ["shown", "hiddenNull", "noSalary"]) {
      expect(after[pub(id)]).toEqual(SEED[pub(id)]);
      expect(after[priv(id)]).toBeUndefined();
    }
  });

  test("apply does not touch updatedAt or any other public field", async () => {
    const t = setup();
    await t.run({ mode: "apply" });
    for (const [path, original] of Object.entries(SEED).filter(([p]) => !p.includes("/private/"))) {
      const { expectedSalary: _before, ...rest } = original;
      const { expectedSalary: _after, ...now } = t.dump()[path];
      expect(now).toEqual(rest);
      expect(now.updatedAt).toEqual(UPDATED);
    }
  });

  test("apply twice: the second run changes nothing", async () => {
    const t = setup();
    await t.run({ mode: "apply" });
    const versions = t.versions();
    expect(await t.run({ mode: "apply" })).toMatchObject({ toMove: 0, alreadyDone: 5, nothing: 3 });
    expect(t.versions()).toEqual(versions);
  });

  test("both docs of a seeker go in one batch, one batch per page", async () => {
    const t = setup(200);
    await t.run({ mode: "apply" });
    expect(t.db.batchCommits).toBe(1);
  });

  test("verify: counts hidden salaries still public, before and after", async () => {
    const t = setup();
    expect(await t.run({ mode: "verify" })).toEqual({ mode: "verify", applied: false, checked: TOTAL, remaining: 4 });
    await t.run({ mode: "apply" });
    expect((await t.run({ mode: "verify" })).remaining).toBe(0);
  });

  test("rollback: dry by default, apply restores the public values", async () => {
    const t = setup();
    await t.run({ mode: "apply" });
    const versions = t.versions();
    for (const data of [{ mode: "rollback" }, { mode: "rollback", apply: "true" }]) {
      expect(await t.run(data)).toEqual({ mode: "rollback", applied: false, checked: TOTAL, toRestore: 5, nothing: 3 });
    }
    expect(t.versions()).toEqual(versions);

    expect(await t.run({ mode: "rollback", apply: true })).toMatchObject({ applied: true, toRestore: 5 });
    const after = t.dump();
    for (const path of Object.keys(SEED).filter((p) => !p.includes("/private/") && p !== pub("done"))) expect(after[path]).toEqual(SEED[path]);
    expect(after[pub("done")]).toEqual({ ...SEED[pub("done")], expectedSalary: 5000 });
    expect(Object.entries(after).filter(([p, d]) => p.includes("/private/") && "expectedSalary" in d)).toEqual([]);
    expect(after[priv("hiddenFalse")]).toEqual(SEED[priv("hiddenFalse")]);
  });

  test("rollback never overwrites a public value", async () => {
    const t = setup();
    await t.run({ mode: "rollback", apply: true });
    expect(t.dump()[pub("hiddenStale")].expectedSalary).toBe(7000);
  });

  test("a seeker saving during the run is not overwritten", async () => {
    const t = setup();
    const getAll = t.db.getAll.bind(t.db);
    let saved = false;
    // الباحث بيخلي الراتب معروض بقيمة جديدة بعد ما صفحته اتقرت وقبل الكتابة
    t.db.getAll = async (...refs) => {
      const out = await getAll(...refs);
      if (!saved && refs.some((r) => r.path === priv("hiddenFalse"))) {
        saved = true;
        t.db.seed(pub("hiddenFalse"), { ...base, expectedSalary: 12000, showSalaryToEmployers: true });
      }
      return out;
    };
    expect(await t.run({ mode: "apply" })).toMatchObject({ checked: TOTAL, toMove: 3, nothing: 4 });
    expect(t.dump()[pub("hiddenFalse")].expectedSalary).toBe(12000);
    expect(t.dump()[priv("hiddenFalse")]).not.toHaveProperty("expectedSalary");
  });

  test("replies and logs hold no ids, names or amounts, even on failure", async () => {
    const t = setup();
    const result = await t.run({ mode: "apply" });
    t.db.getAll = async () => {
      throw Object.assign(new Error(`failed ${pub("hiddenFalse")}`), { code: 14 });
    };
    await expect(t.run({ mode: "dry" })).rejects.toMatchObject({ code: "internal" });
    expect(t.logs).toHaveLength(2);
    expect(JSON.stringify([result, t.logs])).not.toMatch(/hidden|shown|منى|mona|0100|9000|8000|7000/);
  });

  test.each([[undefined], [{}], [{ mode: "delete" }]])("bad request %j is refused", async (data) => {
    await expect(setup().run(data)).rejects.toMatchObject({ code: "invalid-argument" });
  });
});

describe("adminMigratePrivateSalary: callers of the deployed function", () => {
  const ADMIN_EMAIL = "elshoghl27@gmail.com";
  beforeEach(() => {
    mockDb = new FakeFirestore();
    mockDb.seed(pub("hiddenFalse"), SEED[pub("hiddenFalse")]);
  });

  test.each([
    ["signed out", undefined, "unauthenticated"],
    ["another account", { uid: "u1", token: { email: "x@example.test", email_verified: true } }, "permission-denied"],
    ["an admin email that is not verified", { uid: "u2", token: { email: ADMIN_EMAIL, email_verified: false } }, "permission-denied"],
  ])("%s is refused in every mode", async (_name, auth, code) => {
    for (const data of [{ mode: "dry" }, { mode: "apply" }, { mode: "verify" }, { mode: "rollback", apply: true }]) {
      await expect(deployed.run({ auth, data })).rejects.toMatchObject({ code });
    }
    expect(mockDb.data(pub("hiddenFalse")).expectedSalary).toBe(9000);
  });

  test("a verified admin is accepted", async () => {
    const auth = { uid: "adminUid", token: { email: ADMIN_EMAIL, email_verified: true } };
    expect(await deployed.run({ auth, data: { mode: "dry" } })).toMatchObject({ checked: 1, toMove: 1 });
  });
});
