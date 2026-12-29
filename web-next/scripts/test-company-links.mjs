// اختبارات روابط الشركة في الويب، من غير شبكة ولا Firebase:
// 1) قواعد src/lib/companyLinks.ts هي نفسها قواعد السيرفر (functions/companyLinks.js) بالنتيجة والنص.
// 2) سطر بلاغ الوظيفة العادي في /admin (JobReportRow في src/app/admin/page.tsx) نفس الـHTML اللي كان قبل بلاغات الشركات بالظبط:
//    القيم في job-report-row.expected.json اتسجلت من الكود القديم (node scripts/test-company-links.mjs --print <page.tsx>).
//
// التشغيل (محتاج web-next/node_modules وfunctions/node_modules): node --test web-next/scripts/test-company-links.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
function load(source, args = {}) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
    fileName: "x.tsx",
  });
  const mod = { exports: {} };
  new Function("exports", "module", ...Object.keys(args), outputText)(mod.exports, mod, ...Object.values(args));
  return mod.exports;
}

// ═══ JobReportRow: بنطلّع الدالة نفسها من الصفحة وبنرندرها بـreact-dom/server ═══
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
function loadRow(pageSource) {
  const file = ts.createSourceFile("page.tsx", pageSource, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const pick = (name) => {
    const node = file.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === name);
    assert.ok(node, name);
    return node.getText(file);
  };
  const Link = (props) => React.createElement("a", props);
  const ReporterInfo = (props) => React.createElement("reporter-info", { "data-props": JSON.stringify(props) });
  const ClearCompanyLinksButton = (props) => React.createElement("clear-links", props);
  return load(`${pick("formatDate")}\n${pick("JobReportRow")}\nexports.Row = JobReportRow;`, { React, Link, ReporterInfo, ClearCompanyLinksButton }).Row;
}
const createdAt = { toDate: () => new Date(2026, 11, 1, 12) };
const JOB = { id: "r1", jobId: "job1", employerId: "emp1", jobTitle: "محاسب <عام>", reason: "معلومات الوظيفة غلط", details: "تفاصيل", reporterId: "u1", createdAt };
const CASES = {
  pending: { report: JOB, onMarkReviewed() {}, reviewing: false, autoLoadReporter: true },
  reviewing: { report: JOB, onMarkReviewed() {}, reviewing: true, autoLoadReporter: false },
  reviewed: { report: { ...JOB, reviewed: true }, dimmed: true },
  bare: { report: { id: "r2", jobId: "job2", employerId: "emp1", reporterId: null }, onMarkReviewed() {} },
};
const render = (Row, props) => renderToStaticMarkup(React.createElement(Row, props));
const renderAll = (Row) => Object.fromEntries(Object.entries(CASES).map(([name, props]) => [name, render(Row, props)]));

if (process.argv[2] === "--print") {
  console.log(JSON.stringify(renderAll(loadRow(readFileSync(process.argv[3], "utf8"))), null, 2));
  process.exit(0);
}

test("admin row: a job report renders exactly as before", () => {
  assert.deepEqual(renderAll(loadRow(read("../src/app/admin/page.tsx"))), JSON.parse(read("./job-report-row.expected.json")));
});

test("admin row: a company report links to the company page and has the clear button", () => {
  const Row = loadRow(read("../src/app/admin/page.tsx"));
  const html = render(Row, { report: { ...JOB, type: "company", jobId: "", jobTitle: "شركة تجربة" } });
  assert.match(html, /href="\/companies\/emp1"/);
  assert.match(html, /بلاغ عن شركة/);
  assert.match(html, /<clear-links uid="emp1" reportName="شركة تجربة">/);
  assert.doesNotMatch(html, /\/jobs\//);
});

const web = load(read("../src/lib/companyLinks.ts"));
const server = require("../../functions/companyLinks.js");
const SAMPLES = [
  "", "  ", "example.com", "https://example.com", "HTTPS://Example.COM/A?x=1#y", "http://example.com", "ftp://example.com", "https://", "نص عادي",
  "https://شركة.مصر/", "javascript:alert(1)", "javascript://example.com/%0aalert(1)", "data:text/html,x", "https://u:p@example.com", "https://example.com:8443/",
  "https://localhost/", "https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://exa mple.com", 'https://example.com/"x', "https://example.com\\@evil.test/",
  `https://example.com/${"a".repeat(300)}`, `https://example.com/${"ش".repeat(100)}`, "https://wa.me/2", "https://api.whatsapp.com/send", "t.me/x", "telegram.me/x",
  "https://bit.ly/x", "www.tinyurl.com/x", "https://notbit.ly/x", "https://facebook.com/", "facebook.com/x", "https://m.facebook.com/x", "https://fb.com/x", "https://fb.me/x",
  "https://facebook.com.evil.test/x", "https://notfacebook.com/x", "https://l.facebook.com/l.php?u=x", "https://www.facebook.com/l.php?u=x", "https://www.facebook.com/flx/warn/?u=x",
  "https://eg.linkedin.com/company/x", "https://www.linkedin.com/redir/redirect?url=x", "https://www.linkedin.com/safety/go?url=x", "https://instagram.com/x", "https://instagram.com",
];

test("web and server rules give the same url or message", () => {
  for (const { field } of web.COMPANY_LINK_FIELDS) {
    for (const raw of SAMPLES) assert.deepEqual({ ...web.normalizeCompanyLink(field, raw) }, server.normalizeCompanyLink(field, raw), `${field} ${raw}`);
  }
});

test("a normalized link stays the same when checked again", () => {
  for (const { field } of web.COMPANY_LINK_FIELDS) {
    for (const raw of SAMPLES) {
      const { url } = web.normalizeCompanyLink(field, raw);
      if (url) assert.equal(web.normalizeCompanyLink(field, url).url, url);
    }
  }
});

test("company page shows only valid stored links, in a fixed order", () => {
  const good = { instagramURL: "https://instagram.com/x", websiteURL: "https://example.com/" };
  assert.deepEqual(web.publicCompanyLinks(good).map((l) => l.url), ["https://example.com/", "https://instagram.com/x"]);
  assert.deepEqual(web.publicCompanyLinks({ websiteURL: "javascript:alert(1)", facebookURL: "https://evil.test/x", linkedinURL: 5, instagramURL: "" }), []);
  assert.deepEqual(web.publicCompanyLinks(undefined), []);
});
