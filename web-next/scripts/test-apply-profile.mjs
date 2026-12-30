// اختبارات بيانات الباحث وقت التقديم، من غير شبكة ولا Firebase (Firestore متبدّل بنسخة في الذاكرة):
// src/lib/applyProfile.ts وprofileNudge.ts وseekerSnapshot.ts وapplicantMatch.ts وprofileFields.ts.
//
// التشغيل (محتاج web-next/node_modules): node --test web-next/scripts/test-apply-profile.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const SRC = new URL("../src/", import.meta.url);

// ═══ Firestore في الذاكرة: merge وبس ═══
let docs = {};
let writes = [];
let failReads = new Set();
const STAMP = "<server time>";
const DELETE = Symbol("deleteField");
function apply(path, data, options) {
  writes.push({ path, data });
  const next = options?.merge ? { ...docs[path] } : {};
  for (const [k, v] of Object.entries(data)) {
    assert.notEqual(v, undefined, `undefined في ${path}.${k} (Firestore بيرفضها)`);
    if (v === DELETE) delete next[k];
    else next[k] = v;
  }
  docs[path] = next;
}
const firestore = {
  doc: (_db, ...parts) => ({ path: parts.join("/") }),
  getDoc: async ({ path }) => {
    if (failReads.has(path)) throw new Error("fake read failure");
    return { exists: () => path in docs, data: () => docs[path] };
  },
  setDoc: async ({ path }, data, options) => apply(path, data, options),
  writeBatch: () => {
    const queue = [];
    return { set: (ref, data, options) => queue.push([ref.path, data, options]), commit: async () => queue.forEach((q) => apply(...q)) };
  },
  serverTimestamp: () => STAMP,
  deleteField: () => DELETE,
};

const stubs = { "firebase/firestore": firestore, "firebase/functions": {}, "@/lib/firebase": { db: {} } };
const cache = {};
function load(id) {
  if (id in stubs) return stubs[id];
  const name = id.replace(/^@\/lib\/|^\.\//, "");
  if (cache[name]) return cache[name];
  const source = readFileSync(new URL(`lib/${name}.ts`, SRC), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: (cache[name] = {}) };
  new Function("exports", "module", "require", outputText)(mod.exports, mod, (dep) => (dep === "./firebase" ? stubs["@/lib/firebase"] : load(dep)));
  return mod.exports;
}
const { prepareApplyProfile, submitApplication, saveApplyContact, missingApplyDetails, applyDetailsError, saveApplyDetails } = load("applyProfile");
const { postApplyPrompt, markProfileNudgeSeenToday } = load("profileNudge");
const { buildSeekerSnapshot } = load("seekerSnapshot");
const { calculateMatchPercent } = load("applicantMatch");
const { knownYearsOfExperience } = load("profileFields");

const PROFILE = "job_seekers/u1";
const CONTACT = "job_seekers/u1/private/contact";
const APPLICATION = "applications/j1_u1";
const submit = () => submitApplication("u1", "j1", "e1", {});
const user = (extra) => ({ uid: "u1", displayName: null, phoneNumber: null, ...extra });
const FULL = { governorate: "القاهرة", jobTitle: "محاسب", specialization: "محاسبة", yearsOfExperience: 0 };

beforeEach(() => {
  docs = {};
  writes = [];
  failReads = new Set();
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
});

// ═══ 1) مفيش تقديم من غير اسم وموبايل ═══
test("مفيش تقديم من غير اسم وموبايل، والموبايل ممكن يكون في private/contact", async () => {
  const cases = [
    [undefined, undefined, false],
    [{ fullName: "تجربة" }, undefined, false],
    [{ fullName: "تجربة" }, { phone: "  " }, false],
    [{ fullName: "تجربة", phone: "0100" }, { phone: "" }, false],
    [{ fullName: "  " }, { phone: "0100" }, false],
    [{}, { phone: "0100" }, false],
    [{ fullName: "تجربة" }, { phone: "0100" }, true],
    [{ fullName: "تجربة", phone: "0100" }, undefined, true],
  ];
  for (const [profile, contact, ok] of cases) {
    docs = { ...(profile && { [PROFILE]: profile }), ...(contact && { [CONTACT]: contact }) };
    writes = [];
    assert.equal((await submit()) !== null, ok, JSON.stringify([profile, contact]));
    assert.equal(APPLICATION in docs, ok);
    assert.equal(writes.length, ok ? 1 : 0);
  }
  assert.equal(docs[APPLICATION].seekerSnapshot.phone, "0100");
});

test("submitApplication هي المكان الوحيد اللي بيعمل تقديم في الموقع", () => {
  const files = readdirSync(SRC, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const writers = files.filter((f) => /(setDoc|addDoc|\.set)\(\s*(doc|collection)\(db, "applications"/.test(readFileSync(new URL(f.replaceAll("\\", "/"), SRC), "utf8")));
  assert.deepEqual(writers.map((f) => f.replaceAll("\\", "/")), ["lib/applyProfile.ts"]);
});

test("الناقص بيتكمّل من حساب الدخول، ولو مش كفاية بيرجع للفورم من غير كتابة", async () => {
  assert.deepEqual(await prepareApplyProfile(user({ displayName: "تجربة" })), { ready: false, contact: { fullName: "تجربة", phone: "" } });
  assert.equal(writes.length, 0);
  await saveApplyContact("u1", { fullName: " تجربة ", phone: " 0100 " });
  assert.deepEqual(docs[PROFILE], { fullName: "تجربة", updatedAt: STAMP });
  assert.deepEqual(docs[CONTACT], { phone: "0100" });
  assert.equal((await prepareApplyProfile(user())).ready, true);

  docs = {};
  const ready = await prepareApplyProfile(user({ displayName: "تجربة", phoneNumber: "+20100" }));
  assert.equal(ready.ready, true);
  assert.equal(docs[CONTACT].phone, "+20100");
  assert.ok(await submit());
  await assert.rejects(saveApplyContact("u1", { fullName: "تجربة", phone: " " }));
});

test("فشل قراءة الموبايل: مفيش تقديم ومفيش كتابة فوق رقم محفوظ", async () => {
  docs = { [PROFILE]: { fullName: "تجربة" }, [CONTACT]: { phone: "0100" } };
  failReads.add(CONTACT);
  const quiet = console.error;
  console.error = () => {};
  try {
    await assert.rejects(prepareApplyProfile(user({ phoneNumber: "+20999" })));
    await assert.rejects(submit());
  } finally {
    console.error = quiet;
  }
  assert.equal(writes.length, 0);
});

// ═══ 2) الخطوة اللي بعد التقديم ═══
test("المودال بيظهر بس لو خانة من الأربعة ناقصة", () => {
  assert.equal(postApplyPrompt(FULL).type, "nudge");
  for (const key of Object.keys(FULL)) {
    const profile = { ...FULL, yearsOfExperience: 3 };
    delete profile[key];
    assert.deepEqual(postApplyPrompt(profile), { type: "details", missing: [key], alreadyShared: false });
  }
  assert.deepEqual(missingApplyDetails({ fullName: "تجربة" }), ["governorate", "jobTitle", "specialization", "yearsOfExperience"]);
  assert.equal(postApplyPrompt({ consentToShare: true }).alreadyShared, true);
});

test("الأربعة موجودين: تنبيه الاكتمال زي ما هو (تحت 80% بس)", () => {
  const strong = { ...FULL, yearsOfExperience: 3, fullName: "x", phone: "1", email: "x", photoURL: "x", city: "x", educationLevel: "x", jobType: "x", skills: ["x"], languages: ["x"] };
  assert.equal(postApplyPrompt(strong), null);
  assert.deepEqual(postApplyPrompt({ ...strong, email: "", photoURL: "", city: "" }), { type: "nudge", percent: 63 });
});

test("«بعدين»: مرة واحدة في اليوم بحد أقصى، للاتنين", () => {
  markProfileNudgeSeenToday();
  assert.equal(postApplyPrompt({}), null);
  assert.equal(postApplyPrompt(FULL), null);
});

test("سنين الخبرة: 0 مقبول والفاضي لأ", () => {
  const values = { ...FULL, yearsOfExperience: "0" };
  const keys = Object.keys(FULL);
  assert.equal(applyDetailsError(keys, values), null);
  for (const bad of ["", " ", "-1", "1.5", "100"]) assert.equal(applyDetailsError(keys, { ...values, yearsOfExperience: bad })?.key, "yearsOfExperience");
  assert.equal(applyDetailsError(keys, { ...values, jobTitle: "  " })?.key, "jobTitle");
  assert.equal(applyDetailsError(["governorate"], { governorate: "القاهرة", jobTitle: "", specialization: "", yearsOfExperience: "" }), null);
});

test("الموافقة بتتكتب بس لو اتعلّم عليها، ومبتتكتبش false أبدًا", async () => {
  const values = { ...FULL, yearsOfExperience: "0" };
  for (const before of [undefined, false, true]) {
    docs = { [PROFILE]: { fullName: "تجربة", ...(before !== undefined && { consentToShare: before }) } };
    writes = [];
    await saveApplyDetails("u1", Object.keys(FULL), values, false);
    assert.ok(!("consentToShare" in writes[0].data) && !("consentDate" in writes[0].data));
    assert.equal(docs[PROFILE].consentToShare, before);
    assert.deepEqual(writes[0].data, { ...FULL, updatedAt: STAMP });
  }
  await saveApplyDetails("u1", ["governorate"], values, true);
  assert.deepEqual(writes.at(-1).data, { governorate: "القاهرة", consentToShare: true, consentDate: STAMP, updatedAt: STAMP });
  assert.equal(docs[PROFILE].fullName, "تجربة");
});

// ═══ 3) سنين الخبرة الناقصة ═══
test("الناقص null مش 0، و0 قديم من غير مسمى وظيفي = ناقص", () => {
  assert.equal(knownYearsOfExperience({}), null);
  assert.equal(knownYearsOfExperience({ jobTitle: "محاسب", yearsOfExperience: "" }), null);
  assert.equal(knownYearsOfExperience({ jobTitle: "محاسب", yearsOfExperience: null }), null);
  assert.equal(knownYearsOfExperience({ yearsOfExperience: 0 }), null);
  assert.equal(knownYearsOfExperience({ jobTitle: "محاسب", yearsOfExperience: 0 }), 0);
  assert.equal(knownYearsOfExperience({ yearsOfExperience: 4 }), 4);
  assert.equal(buildSeekerSnapshot({ jobTitle: "محاسب" }).yearsOfExperience, null);
  assert.equal(buildSeekerSnapshot(FULL).yearsOfExperience, 0);
});

test("نسبة المطابقة بتستبعد الخبرة الناقصة", () => {
  const job = { minExperience: 0, maxExperience: 2, governorate: "القاهرة" };
  assert.equal(calculateMatchPercent(job, buildSeekerSnapshot({ fullName: "x" })), null);
  assert.equal(calculateMatchPercent(job, { yearsOfExperience: 0 }), null);
  assert.equal(calculateMatchPercent(job, buildSeekerSnapshot({ jobTitle: "x", governorate: "الجيزة" })), 0);
  assert.equal(calculateMatchPercent({ ...job, minExperience: 3, maxExperience: null }, buildSeekerSnapshot({ jobTitle: "x", governorate: "القاهرة" })), 100);
  assert.equal(calculateMatchPercent(job, buildSeekerSnapshot(FULL)), 100);
  assert.equal(calculateMatchPercent({ minExperience: 3 }, buildSeekerSnapshot(FULL)), 0);
});

test("تاب البيانات الوظيفية: الخانة الفاضية بتمسح القيمة بدل ما تكتب 0", () => {
  const tab = readFileSync(new URL("app/seeker/profile-tabs/JobPreferencesTab.tsx", SRC), "utf8");
  assert.ok(!/yearsOfExperience \|\| 0/.test(tab));
  assert.match(tab, /yearsOfExperience: yearsOfExperience === "" \? undefined : Number\(yearsOfExperience\)/);
  assert.match(tab, /yearsOfExperience: publicData\.yearsOfExperience \?\? deleteField\(\)/);
});
