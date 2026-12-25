// اختبار تجميع الحسابات المرتبطة في قايمة الشركات (src/lib/companyGrouping.ts). من غير شبكة.
//
// التشغيل (محتاج web-next/node_modules): node --test web-next/scripts/test-company-grouping.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const ts = createRequire(import.meta.url)("typescript");
const source = readFileSync(new URL("../src/lib/companyGrouping.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mod = { exports: {} };
new Function("exports", "module", outputText)(mod.exports, mod);
const { mergeLinkedCompanies, allTiedAccounts, pickRepresentative } = mod.exports;

const card = (employerId, count, lastPostedAt = count) => ({ employerId, companyName: `name-${employerId}`, count, lastPostedAt });
const ids = (cards) => cards.map((c) => c.employerId);

const NONE = new Map();
const keys = new Map([["p", "p"], ["a", "p"], ["b", "p"]]);

// الكروت اللي بتدخل التجميع فيها الحسابات اللي عندها وظايف معلنة بس، فحساب مخفي الاسم = مش في cards
test("no links: same cards, sorted by count, no extra reads", () => {
  const cards = [card("x", 1), card("y", 3), card("z", 1)];
  assert.deepEqual(allTiedAccounts(cards, NONE), []);
  assert.deepEqual(mergeLinkedCompanies(cards, NONE, NONE), [cards[1], cards[0], cards[2]]);
});

test("primary shows its name: primary name, logo and id, even when a member has more jobs", () => {
  const cards = [card("x", 4), { ...card("p", 2, 10), logoURL: "p.png" }, { ...card("a", 3, 99), logoURL: "a.png" }];
  assert.deepEqual(allTiedAccounts(cards, keys), []);
  assert.deepEqual(mergeLinkedCompanies(cards, keys, NONE), [
    { employerId: "p", companyName: "name-p", logoURL: "p.png", count: 5, lastPostedAt: 99 },
    cards[0],
  ]);
});

test("primary hides its name: the member with most public jobs, with its own name and logo", () => {
  const cards = [{ ...card("a", 1), logoURL: "a.png" }, { ...card("b", 2), logoURL: "b.png" }];
  const out = mergeLinkedCompanies(cards, keys, NONE);
  assert.deepEqual(out, [{ employerId: "b", companyName: "name-b", logoURL: "b.png", count: 3, lastPostedAt: 2 }]);
  assert.ok(!JSON.stringify(out).includes("name-p"));
});

test("tie between members: the oldest account; unknown date comes last", () => {
  const cards = [card("a", 2), card("b", 2)];
  assert.deepEqual(allTiedAccounts(cards, keys), ["a", "b"]);
  assert.equal(pickRepresentative("p", cards, new Map([["a", 200], ["b", 100]])).employerId, "b");
  assert.equal(pickRepresentative("p", cards, new Map([["b", 100]])).employerId, "b");
  assert.equal(pickRepresentative("p", [...cards].reverse(), NONE).employerId, "a");
});

test("nobody in the company shows its name: no card", () => {
  assert.deepEqual(mergeLinkedCompanies([], keys, NONE), []);
  assert.deepEqual(mergeLinkedCompanies([card("x", 1)], keys, NONE).map((c) => c.employerId), ["x"]);
});
