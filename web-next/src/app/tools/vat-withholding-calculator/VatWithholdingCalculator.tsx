"use client";

import { useState } from "react";
import { trackVatCalcUsed } from "@/lib/analyticsEvents";
import {
  calculateVatWithholding,
  journalEntries,
  parseAmount,
  VAT_RATES,
  WITHHOLDING_TYPES,
  type JournalLine,
  type VatRate,
  type WithholdingType,
} from "@/lib/vatWithholdingCalc";

// حاسبة القيمة المضافة والخصم في /tools/vat-withholding-calculator. المنطق كله في lib/vatWithholdingCalc.ts. النتيجة
// والأخطاء بتظهر بعد أول ضغطة على الزرار، وبعدها بتتحدّث مع أي تغيير. مفيش أي حاجة من اللي الزائر بيكتبه بتتبعت أو بتتحفظ.
type FieldId = "amount" | "discount";

const MAX_AMOUNT = 1_000_000_000;

const VAT_LABEL: Record<VatRate, string> = {
  14: "14% (السعر العام)",
  5: "5% (بعض الآلات والمعدات والأجهزة الطبية)",
  0: "0% (معفي أو غير خاضع)",
};

const WITHHOLDING_LABEL: Record<WithholdingType, string> = {
  none: "لا يوجد خصم",
  supplies: "مقاولات وتوريدات ومشتريات",
  services: "خدمات وصيانة",
  commission: "عمولة وسمسرة",
  professional: "أتعاب المهن الحرة (مهن غير تجارية)",
};

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pounds = (n: number) => `${money.format(n)} جنيه`;

export default function VatWithholdingCalculator() {
  const [text, setText] = useState<Record<FieldId, string>>({ amount: "", discount: "" });
  const [inclusive, setInclusive] = useState(false);
  const [vatRate, setVatRate] = useState<VatRate>(14);
  const [withholding, setWithholding] = useState<WithholdingType>("none");
  const [submitted, setSubmitted] = useState(false);

  const amount = parseAmount(text.amount);
  const discount = text.discount.trim() === "" ? 0 : parseAmount(text.discount);
  const amountOk = amount !== null && amount > 0 && amount <= MAX_AMOUNT;
  const result = amountOk && discount !== null ? calculateVatWithholding({ amount, inclusive, discount, vatRate, withholding }) : null;

  const errors: Partial<Record<FieldId, string>> = {};
  if (!amountOk) errors.amount = "اكتب مبلغ صحيح أكبر من صفر، لحد مليار جنيه وبقرشين بالكتير.";
  if (discount === null) errors.discount = "اكتب مبلغ خصم صحيح بقرشين بالكتير، أو سيب الخانة فاضية.";
  else if (amountOk && !result) errors.discount = "الخصم التجاري لازم يكون أقل من الصافي قبل الضريبة.";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const firstInvalid = (["amount", "discount"] as const).find((id) => errors[id]);
    if (firstInvalid) document.getElementById(`vat-${firstInvalid}`)?.focus();
    else if (result) trackVatCalcUsed();
  }

  const field = (id: FieldId, label: string, placeholder: string) => {
    const error = submitted ? errors[id] : undefined;
    return (
      <div>
        <label htmlFor={`vat-${id}`} style={labelStyle}>{label}</label>
        <input
          id={`vat-${id}`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text[id]}
          onChange={(e) => setText((prev) => ({ ...prev, [id]: e.target.value }))}
          placeholder={placeholder}
          aria-invalid={!!error}
          aria-describedby={error ? `vat-${id}-error` : undefined}
          style={error ? { ...inputStyle, borderColor: "#B3261E" } : inputStyle}
        />
        {error && <p id={`vat-${id}-error`} role="alert" style={errorStyle}>{error}</p>}
      </div>
    );
  };

  const { percent, threshold } = WITHHOLDING_TYPES[withholding];
  const entries = result && journalEntries(result);

  return (
    <div style={boxStyle}>
      <form onSubmit={handleSubmit} noValidate>
        <div style={gridStyle}>
          {field("amount", "المبلغ (جنيه)", "مثال: 10000")}
          {field("discount", "خصم تجاري (جنيه، اختياري)", "0")}
          <div>
            <label htmlFor="vat-rate" style={labelStyle}>نسبة القيمة المضافة</label>
            <select id="vat-rate" value={vatRate} onChange={(e) => setVatRate(Number(e.target.value) as VatRate)} style={inputStyle}>
              {VAT_RATES.map((r) => <option key={r} value={r}>{VAT_LABEL[r]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="vat-withholding" style={labelStyle}>نوع الخصم تحت حساب الضريبة</label>
            <select id="vat-withholding" value={withholding} onChange={(e) => setWithholding(e.target.value as WithholdingType)} style={inputStyle}>
              {(Object.keys(WITHHOLDING_TYPES) as WithholdingType[]).map((t) => (
                <option key={t} value={t}>{`${WITHHOLDING_LABEL[t]} — ${WITHHOLDING_TYPES[t].percent}%`}</option>
              ))}
            </select>
          </div>
        </div>

        <label style={checkStyle}>
          <input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} />
          المبلغ ده شامل القيمة المضافة؟
        </label>

        <button type="submit" style={buttonStyle}>احسب</button>
      </form>

      <div aria-live="polite">
        {submitted && result && entries && (
          <div data-testid="vat-result" style={{ marginTop: 20 }}>
            <dl style={{ margin: 0 }}>
              <Row label="الصافي قبل الضريبة" value={pounds(result.net)} />
              <Row label={`القيمة المضافة (${vatRate}%)`} value={pounds(result.vat)} />
              <Row label="إجمالي الفاتورة" value={pounds(result.total)} />
              <Row label={`مبلغ الخصم تحت حساب الضريبة${result.withheld > 0 ? ` (${percent}%)` : ""}`} value={pounds(result.withheld)} />
              <Row label="المبلغ اللي هيتدفع للمورد" value={pounds(result.payable)} main />
            </dl>

            {!!discount && <p data-testid="discount-note" style={noteStyle}>الصافي محسوب بعد خصم تجاري {pounds(discount)}.</p>}
            {result.belowThreshold && (
              <p data-testid="threshold-note" style={alertStyle}>
                مفيش خصم تحت حساب الضريبة هنا، لأنه بيتطبق بس لو الصافي أكتر من {threshold} جنيه
                {withholding === "professional" ? " في أتعاب المهن الحرة" : ""}.
              </p>
            )}

            <Entry title="قيد الشراء أو المصروف" lines={entries.purchase} />
            <Entry title="قيد السداد للمورد" lines={entries.payment} />
          </div>
        )}
      </div>
    </div>
  );
}

function Entry({ title, lines }: { title: string; lines: JournalLine[] }) {
  return (
    <>
      <h2 style={entryTitleStyle}>{title}</h2>
      <table style={tableStyle}>
        <thead>
          <tr>
            <th scope="col" style={headCellStyle}>الحساب</th>
            <th scope="col" style={headCellStyle}>مدين</th>
            <th scope="col" style={headCellStyle}>دائن</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.account}>
              <th scope="row" style={cellStyle}>{l.side === "debit" ? "من حـ/ " : "إلى حـ/ "}{l.account}</th>
              <td style={amountCellStyle}>{l.side === "debit" ? money.format(l.amount) : ""}</td>
              <td style={amountCellStyle}>{l.side === "credit" ? money.format(l.amount) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Row({ label, value, main }: { label: string; value: string; main?: boolean }) {
  return (
    <div style={main ? mainRowStyle : rowStyle}>
      <dt style={{ fontSize: main ? 16 : 14, fontWeight: main ? 800 : 400 }}>{label}</dt>
      <dd data-testid={main ? "main-result" : undefined} style={{ margin: 0, fontSize: main ? 20 : 14, fontWeight: main ? 800 : 600 }}>{value}</dd>
    </div>
  );
}

// نفس ستايل حاسبة رصيد الإجازات (tools/leave-balance-calculator/LeaveBalanceCalculator.tsx)
const boxStyle: React.CSSProperties = {
  border: "1px solid #14213D22",
  borderRadius: 10,
  padding: 18,
  background: "#fff",
  boxSizing: "border-box",
  width: "100%",
};
const gridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
  gap: 14,
};
const labelStyle: React.CSSProperties = { display: "block", marginBottom: 6, fontSize: 14, fontWeight: 600 };
const inputStyle: React.CSSProperties = {
  width: "100%",
  minWidth: 0,
  minHeight: 46,
  boxSizing: "border-box",
  padding: "10px 12px",
  borderWidth: 1,
  borderStyle: "solid",
  borderColor: "#ccc",
  borderRadius: 8,
  background: "#fff",
  color: "#14213D",
  fontSize: 16,
  fontFamily: "inherit",
};
const checkStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, marginTop: 14, fontSize: 14, cursor: "pointer" };
const buttonStyle: React.CSSProperties = {
  marginTop: 18,
  padding: "12px 24px",
  border: "none",
  borderRadius: 8,
  background: "#14213D",
  color: "#fff",
  fontWeight: 700,
  fontSize: 15,
  fontFamily: "inherit",
  cursor: "pointer",
};
const rowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "baseline",
  gap: 12,
  flexWrap: "wrap",
  padding: "8px 0",
  borderBottom: "1px solid #14213D14",
};
const mainRowStyle: React.CSSProperties = { ...rowStyle, background: "#F8F6F0", padding: "10px 12px", borderRadius: 8, borderBottom: "none", margin: "4px 0" };
const errorStyle: React.CSSProperties = { fontSize: 13, color: "#B3261E", lineHeight: 1.7, margin: "4px 0 0" };
const noteStyle: React.CSSProperties = { fontSize: 13.5, color: "#4A5568", lineHeight: 1.8, margin: "8px 0 0" };
const alertStyle: React.CSSProperties = {
  margin: "10px 0 0",
  padding: "10px 12px",
  background: "#FFF8EA",
  border: "1px solid #E8A33D",
  borderRadius: 8,
  fontSize: 14,
  lineHeight: 1.8,
};
const entryTitleStyle: React.CSSProperties = { fontSize: 16, fontWeight: 800, color: "#14213D", margin: "20px 0 8px" };
const tableStyle: React.CSSProperties = { width: "100%", borderCollapse: "collapse", fontSize: 14, lineHeight: 1.7 };
const cellStyle: React.CSSProperties = { border: "1px solid #14213D22", padding: "8px 10px", textAlign: "start", fontWeight: 400 };
const headCellStyle: React.CSSProperties = { ...cellStyle, background: "#F8F6F0", fontWeight: 700 };
const amountCellStyle: React.CSSProperties = { ...cellStyle, whiteSpace: "nowrap" };
