// اختبارات بحث القواميس (src/lib/glossarySearch.ts) على بيانات /accounting-glossary و/hr-glossary، من غير شبكة ولا متصفح.
//
// التشغيل (محتاج web-next/node_modules): node --test web-next/scripts/test-glossary-search.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
function load(path, imports = {}) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new Function("exports", "module", "require", outputText)(mod.exports, mod, (id) => imports[id]);
  return mod.exports;
}
const { compactGlossaryText, matchGlossary } = load("../src/lib/glossarySearch.ts", { "@/lib/listSearch": load("../src/lib/listSearch.ts") });
const { buildGlossary } = load("../src/lib/glossary.ts");

// نفس الحقول اللي GlossarySearch.tsx بيقراها من الكارت
function searcher(file) {
  const { terms } = buildGlossary(JSON.parse(read(`../src/content/${file}`)), file);
  const entries = terms.map((t) => {
    const names = [t.term, t.full === t.term ? "" : t.full, t.ar, t.aliases].map(compactGlossaryText).filter(Boolean);
    return { names, fields: [...names, compactGlossaryText(t.desc)] };
  });
  return (query) => {
    const results = matchGlossary(entries, query);
    const pick = (key) => terms.filter((_, i) => results[i][key]).map((t) => t.term);
    return { found: pick("matches"), exact: pick("exact") };
  };
}
const accounting = searcher("accounting-glossary.json");
const hr = searcher("hr-glossary.json");

// exact = المصطلح لازم يكون أول نتيجة (مطابق بالظبط)
for (const [query, term, exact] of [
  ["Dr", "Debit", true],
  ["دائن", "Credit", true],
  ["ميزان مراجعة", "Trial Balance", false],
  ["كي بي اي", "KPI", true],
  ["خصم واضافة", "Withholding Tax", false],
  ["ساب", "SAP", true],
]) {
  test(`accounting: «${query}» → ${term}`, () => {
    const result = accounting(query);
    assert.ok(result.found.includes(term), result.found.join(", "));
    if (exact) assert.deepEqual(result.exact, [term]);
  });
}

test("accounting: data size, empty query shows all, unknown word shows none", () => {
  assert.equal(accounting("").found.length, 237);
  assert.equal(accounting("زززز").found.length, 0);
});

test("hr: whole phrase first, symbols ignored", () => {
  assert.deepEqual(hr("كي بي اي").exact, ["KPI"]);
  assert.deepEqual(hr("l&d").exact, hr("LD").exact);
  assert.ok(hr("l&d").exact.length === 1);
});
