// اختبار الجداول في نص المقالات (src/lib/articleMarkdown.tsx): بيرندر ArticleBody الحقيقي لـHTML ويقارن. من غير شبكة.
//
// التشغيل (محتاج web-next/node_modules): node --test web-next/scripts/test-article-tables.mjs
// الملف tsx فبيتحوّل بمكتبة typescript المتسطّبة، وnext/image وnext/link بيتبدّلوا بـ<img> و<a>، وTrackedDownloadLink
// (client component فيه firebase) بـ<a download> بنفس الـhref (العدّ نفسه بيتم في المتصفح ومش بيتختبر هنا).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const source = readFileSync(new URL("../src/lib/articleMarkdown.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
const stubs = {
  "next/image": (p) => createElement("img", { src: p.src, alt: p.alt }),
  "next/link": (p) => createElement("a", p),
  "@/components/TrackedDownloadLink": (p) => createElement("a", { href: p.href, download: "", style: p.style }, p.children),
};
const mod = { exports: {} };
new Function("require", "exports", "module", outputText)((id) => stubs[id] ?? require(id), mod.exports, mod);

const render = (markdown, slug = "test-article") => renderToStaticMarkup(createElement(mod.exports.default, { markdown, slug }));
// من غير style عشان المقارنة على البنية بس
const html = (markdown) => render(markdown).replace(/ style="[^"]*"/g, "");
const th = (text) => `<th scope="col">${text}</th>`;
const table = (head, body) => `<div><table dir="rtl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;

test("simple table, cell spaces trimmed", () => {
  assert.equal(
    html("| البند |   القيمة |\n|---|---|\n| الأساسي | 6,000 |\n|البدلات|1,500|"),
    `<div>${table(th("البند") + th("القيمة"), "<tr><td>الأساسي</td><td>6,000</td></tr><tr><td>البدلات</td><td>1,500</td></tr>")}</div>`
  );
});

test("bold and links inside cells", () => {
  const out = html("| أ | ب |\n|---|---|\n| **مهم** جدًا | [الوظايف](/jobs) |");
  assert.ok(out.includes("<td><strong>مهم</strong> جدًا</td>"));
  assert.match(out, /<td><a href="\/jobs">الوظايف<\/a><\/td>/);
});

test("alignment colons", () => {
  const out = render("| أ | ب | ج | د |\n| :--- | :---: | ---: | --- |\n| 1 | 2 | 3 | 4 |");
  const aligns = (tag) => [...out.matchAll(new RegExp(`<${tag}[^>]*text-align:(\\w+)`, "g"))].map((m) => m[1]);
  assert.deepEqual(aligns("th"), ["left", "center", "right", "start"]);
  assert.deepEqual(aligns("td"), ["left", "center", "right", "start"]);
  assert.ok(!out.includes("---"));
});

test("pipe lines without a valid separator stay a paragraph", () => {
  assert.equal(html("| أ | ب |\n| 1 | 2 |"), "<div><p>| أ | ب | | 1 | 2 |</p></div>");
  assert.equal(html("| أ | ب |"), "<div><p>| أ | ب |</p></div>");
  assert.equal(html("| أ | ب |\n|---|نص|"), "<div><p>| أ | ب | |---|نص|</p></div>");
  assert.equal(html("محاسب | خريج تجارة\n|---|---|"), "<div><p>محاسب | خريج تجارة |---|---|</p></div>");
});

test("mismatched columns throw with the slug and line", () => {
  assert.throws(() => render("نص\n\n| أ | ب |\n|---|---|\n| 1 | 2 |\n| 1 | 2 | 3 |", "my-slug"), /my-slug.*السطر 6 فيه 3 خانات.*السطر 3\) فيه 2/);
  assert.throws(() => render("| أ | ب |\n|---|\n| 1 | 2 |", "my-slug"), /my-slug.*السطر 2 فيه 1/);
});

test("table right after a heading and right before a list", () => {
  assert.equal(
    html("## عنوان\n| أ |\n|---|\n| 1 |\n- أول\n- تاني\n\nفقرة"),
    `<div><h2>عنوان</h2>${table(th("أ"), "<tr><td>1</td></tr>")}<ul><li>أول</li><li>تاني</li></ul><p>فقرة</p></div>`
  );
});

test("two tables, escaped pipe, empty cell", () => {
  const one = table(th("أ") + th("ب"), "<tr><td>س | ص</td><td></td></tr>");
  const md = "| أ | ب |\n|---|---|\n| س \\| ص | |";
  assert.equal(html(`${md}\n\n${md}`), `<div>${one}${one}</div>`);
});

test("Excel links under /tools are download links; other links unchanged", () => {
  assert.equal(html("[التقويم](/tools/hr-calendar-2027.xlsx)"), `<div><p><a href="/tools/hr-calendar-2027.xlsx" download="">التقويم</a></p></div>`);
  assert.equal(html("[الحاسبة](/tools/salary-calculator)"), `<div><p><a href="/tools/salary-calculator">الحاسبة</a></p></div>`);
  assert.equal(html("[ملف](/tools/sub/x.xlsx)"), `<div><p><a href="/tools/sub/x.xlsx">ملف</a></p></div>`);
  assert.equal(html("[ملف](/tools/Payroll.xlsx)"), `<div><p><a href="/tools/Payroll.xlsx">ملف</a></p></div>`);
});

test("caption line right after the table, and note lines", () => {
  const out = html("> ملاحظة **مهمة**\n\n| أ | ب |\n|---|---|\n| 1 | 2 |\n: عنوان الجدول\n\nبعده");
  assert.equal(
    out,
    `<div><p>ملاحظة <strong>مهمة</strong></p><div><table dir="rtl"><caption>عنوان الجدول</caption><thead><tr>${th("أ") + th("ب")}</tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></div><p>بعده</p></div>`
  );
});
