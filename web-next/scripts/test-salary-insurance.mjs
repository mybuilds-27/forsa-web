// اختبار نسب وحدود التأمينات حسب السنة في حاسبة المرتب (src/lib/salaryCalc.ts): التحويل من 2026 لـ2027 بتوقيت
// القاهرة، وحصة العامل مع الحد الأدنى والأقصى لأجر الاشتراك. من غير شبكة.
//
// التشغيل (Node 24، بيقرا ملف TypeScript مباشرة): node --test web-next/scripts/test-salary-insurance.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { getInsuranceRules, grossToNet, netToGross, insuranceWage } from "../src/lib/salaryCalc.ts";

const R2026 = { year: 2026, employeePercent: 11, employerPercent: 18.75, minWage: 2700, maxWage: 16700 };
const R2027 = { year: 2027, employeePercent: 11.5, employerPercent: 19.25, minWage: 3200, maxWage: 19300 };
const pick = (r) => ({ year: r.year, employeePercent: r.employeePercent, employerPercent: r.employerPercent, minWage: r.minWage, maxWage: r.maxWage });
const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 0.005, `${msg}: ${actual} != ${expected}`);

test("switch at midnight Cairo time", () => {
  assert.deepEqual(pick(getInsuranceRules(new Date("2026-12-31T23:59:00+02:00"))), R2026);
  assert.deepEqual(pick(getInsuranceRules(new Date("2026-12-31T23:59:59.999+02:00"))), R2026);
  assert.deepEqual(pick(getInsuranceRules(new Date("2027-01-01T00:00:00+02:00"))), R2027);
  // نفس اللحظة: لسه 31 ديسمبر بتوقيت جرينتش، لكن أول يناير في القاهرة
  assert.deepEqual(pick(getInsuranceRules(new Date("2026-12-31T22:00:00Z"))), R2027);
  assert.deepEqual(pick(getInsuranceRules(new Date("2026-06-15T12:00:00Z"))), R2026);
  assert.deepEqual(pick(getInsuranceRules(new Date("2027-07-01T12:00:00Z"))), R2027);
  // قبل أول سطر: أقدم قواعد موجودة
  assert.deepEqual(pick(getInsuranceRules(new Date("2025-12-31T12:00:00Z"))), R2026);
});

// [الإجمالي، أجر الاشتراك المتوقع، حصة العامل المتوقعة]
const CASES = {
  2026: [
    [10000, 7692, 846.12], // 10,000 ÷ 1.3 = 7,692
    [25000, 16700, 1837], // 19,231 فوق الحد الأقصى
    [3000, 2700, 297], // 2,308 تحت الحد الأدنى
  ],
  2027: [
    [10000, 7692, 884.58],
    [25000, 19231, 2211.565], // 19,231 تحت الحد الأقصى الجديد 19,300
    [30000, 19300, 2219.5], // 23,077 فوق الحد الأقصى
    [3000, 3200, 368], // 2,308 تحت الحد الأدنى الجديد
  ],
};

for (const [year, cases] of Object.entries(CASES)) {
  const rules = getInsuranceRules(new Date(`${year}-06-01T12:00:00+02:00`));
  for (const [gross, insWage, employeeIns] of cases) {
    test(`${year}: gross ${gross} → insurance wage ${insWage}, employee share ${employeeIns}`, () => {
      const r = grossToNet(gross, undefined, rules);
      assert.equal(r.insWage, insWage);
      close(r.employeeIns, employeeIns, "employee insurance");
      // الصافي من الإجمالي، والإجمالي من نفس الصافي يرجع لنفس الرقم تقريبًا: تقريب الوعاء الضريبي لأقل 10 جنيه
      // بيخلي الصافي يقفز درجات، فالرجوع ممكن يبعد لحد 0.30 جنيه (نفس السلوك قبل التعديل ده)
      assert.ok(Math.abs(netToGross(r.net, undefined, rules).gross - gross) < 0.5, "net → gross round trip");
    });
  }
  test(`${year}: a typed insurance wage is clamped to the limits`, () => {
    assert.equal(insuranceWage(10000, 1000, rules), rules.minWage);
    assert.equal(insuranceWage(10000, 50000, rules), rules.maxWage);
    assert.equal(insuranceWage(10000, 9000, rules), 9000);
  });
}

test("default rules = today in Cairo", () => {
  assert.deepEqual(grossToNet(10000), grossToNet(10000, undefined, getInsuranceRules(new Date())));
});
