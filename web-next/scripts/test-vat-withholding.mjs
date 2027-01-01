// اختبارات حاسبة القيمة المضافة والخصم تحت حساب الضريبة (src/lib/vatWithholdingCalc.ts)، من غير شبكة.
//
// التشغيل (Node 24، بيقرا ملف TypeScript مباشرة): node --test web-next/scripts/test-vat-withholding.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateVatWithholding, journalEntries, parseAmount } from "../src/lib/vatWithholdingCalc.ts";

const calc = (input) => calculateVatWithholding({ inclusive: false, discount: 0, vatRate: 14, withholding: "none", ...input });

// [الوصف، المدخلات، المتوقع (الحقول المكتوبة بس)]
const CASES = [
  ["1) net 10,000, services 3%", { amount: 10000, withholding: "services" }, { net: 10000, vat: 1400, total: 11400, withheld: 300, payable: 11100 }],
  ["2) inclusive 11,400", { amount: 11400, inclusive: true }, { net: 10000, vat: 1400, total: 11400, withheld: 0 }],
  ["3) net 250, supplies: threshold", { amount: 250, withholding: "supplies" }, { withheld: 0, belowThreshold: true }],
  ["4) net 300 exactly: no withholding", { amount: 300, withholding: "supplies" }, { withheld: 0, belowThreshold: true }],
  ["4) net 301", { amount: 301, withholding: "supplies" }, { withheld: 3.01, belowThreshold: false }],
  ["5) professional 150", { amount: 150, withholding: "professional" }, { withheld: 7.5, belowThreshold: false }],
  ["5) professional 100 exactly", { amount: 100, withholding: "professional" }, { withheld: 0, belowThreshold: true }],
  ["6) 0% VAT, services", { amount: 1000, vatRate: 0, withholding: "services" }, { vat: 0, total: 1000, withheld: 30, payable: 970 }],
  ["7) discount 500, supplies", { amount: 5000, discount: 500, withholding: "supplies" }, { net: 4500, vat: 630, total: 5130, withheld: 45, payable: 5085 }],
  ["8) inclusive 5,700, discount 500", { amount: 5700, inclusive: true, discount: 500 }, { net: 4500, vat: 630, total: 5130 }],
  ["9) rounding 333.33, services", { amount: 333.33, withholding: "services" }, { net: 333.33, vat: 46.67, total: 380, withheld: 10, payable: 370 }],
  ["commission 5%, 5% VAT", { amount: 1000, vatRate: 5, withholding: "commission" }, { vat: 50, total: 1050, withheld: 50, payable: 1000 }],
  ["threshold is checked after the discount", { amount: 400, discount: 100, withholding: "services" }, { net: 300, withheld: 0, belowThreshold: true }],
  ["no type chosen is not a threshold case", { amount: 50 }, { withheld: 0, belowThreshold: false }],
];
for (const [name, input, expected] of CASES) {
  test(name, () => {
    const result = calc(input);
    assert.deepEqual(Object.fromEntries(Object.keys(expected).map((k) => [k, result[k]])), expected);
  });
}

test("inclusive without discount: total is always exactly the typed amount", () => {
  for (const vatRate of [14, 5, 0]) {
    for (let piasters = 1; piasters <= 200000; piasters += 7) {
      assert.equal(calc({ amount: piasters / 100, inclusive: true, vatRate }).total, piasters / 100);
    }
  }
});

test("discount that leaves nothing → null", () => {
  assert.equal(calc({ amount: 500, discount: 500 }), null);
  assert.equal(calc({ amount: 570, inclusive: true, discount: 501 }), null);
});

test("journal entries balance, and zero lines are hidden", () => {
  for (const [, input] of CASES) {
    const { purchase, payment } = journalEntries(calc(input));
    for (const lines of [purchase, payment]) {
      const sum = (side) => lines.filter((l) => l.side === side).reduce((s, l) => s + Math.round(l.amount * 100), 0);
      assert.equal(sum("debit"), sum("credit"));
      assert.ok(lines.every((l) => l.amount > 0));
    }
  }
  const full = journalEntries(calc({ amount: 10000, withholding: "services" }));
  assert.deepEqual(full.purchase.map((l) => [l.side, l.amount]), [["debit", 10000], ["debit", 1400], ["credit", 11400]]);
  assert.deepEqual(full.payment.map((l) => [l.side, l.amount]), [["debit", 11400], ["credit", 11100], ["credit", 300]]);
  const plain = journalEntries(calc({ amount: 1000, vatRate: 0 }));
  assert.deepEqual([plain.purchase.length, plain.payment.length], [2, 2]);
});

test("typed amounts: Arabic digits, separators, invalid text", () => {
  assert.equal(parseAmount("١٠٬٠٠٠٫٥٠"), 10000.5);
  assert.equal(parseAmount("10,000.5"), 10000.5);
  assert.equal(parseAmount("12."), 12);
  for (const bad of ["", "abc", "-5", "1.234", "1e5"]) assert.equal(parseAmount(bad), null);
});
