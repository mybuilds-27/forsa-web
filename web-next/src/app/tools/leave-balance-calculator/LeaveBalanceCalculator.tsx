"use client";

import { useState, useSyncExternalStore } from "react";
import { trackLeaveCalcUsed } from "@/lib/analyticsEvents";
import {
  calculateLeave,
  currentCairoYear,
  isRealDate,
  RIGHT_STARTS_AFTER_MONTHS,
  type LeaveMilestone,
  type LeaveResult,
  type LeaveTier,
} from "@/lib/leaveCalc";

// حاسبة رصيد الإجازات في /tools/leave-balance-calculator. المنطق كله في lib/leaveCalc.ts. النتيجة والأخطاء بتظهر بعد
// أول ضغطة على الزرار، وبعدها بتتحدّث مع أي تغيير. مفيش أي حاجة من اللي الزائر بيكتبه بتتبعت أو بتتحفظ.
type FieldId = "hireDate" | "birthDate" | "previousYears" | "usedDays" | "carriedDays";

const FIELD_ORDER: FieldId[] = ["hireDate", "birthDate", "previousYears", "usedDays", "carriedDays"];
const MAX_NUMBER = { previousYears: 60, usedDays: 366, carriedDays: 999 };

const TIER_REASON: Record<LeaveTier, string> = {
  disability: "45 يوم للأشخاص ذوي الإعاقة (مادة 124).",
  senior: "30 يوم حسب نص القانون «لمن أمضى 10 سنوات كاملة لدى صاحب عمل أو أكثر، أو لمن تجاوز سنه 50 عامًا» (مادة 124).",
  standard: "21 يوم من السنة التانية (مادة 124).",
  firstYear: "15 يوم عن السنة الأولى (مادة 124).",
};

const MILESTONE_TEXT: Record<LeaveMilestone, string> = {
  tenYears: "10 سنين شغل",
  fifty: "50 سنة من عمرك",
};

const dateFormat = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const dateText = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));

function daysText(n: number): string {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومين";
  return `${n} ${Number.isInteger(n) && n >= 3 && n <= 10 ? "أيام" : "يوم"}`;
}

function monthsText(n: number): string {
  if (n === 0) return "أقل من نص شهر";
  if (n === 1) return "شهر واحد";
  if (n === 2) return "شهرين";
  return `${n} ${n <= 10 ? "شهور" : "شهر"}`;
}

// رقم من 0 (الخانة الفاضية = 0)، بالأرقام العربية أو الإنجليزية. null لو مش صحيح.
// oneDecimal: يقبل رقم عشري واحد بـ"." أو "٫" (رصيد سنة التعيين ممكن يبقى 7.5). "7." مقبولة وهو لسه بيكتب.
function parseCount(text: string, max: number, oneDecimal = false): number | null {
  const digits = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".");
  if (digits === "") return 0;
  if (!(oneDecimal ? /^\d{1,4}(\.\d?)?$/ : /^\d{1,4}$/).test(digits)) return null;
  const value = Number(digits);
  return value <= max ? value : null;
}

const subscribeNever = () => () => {};

export default function LeaveBalanceCalculator() {
  // الصفحة static: السنة الحالية (بتوقيت القاهرة) بتتحدد في المتصفح بس، عشان HTML القديم ميثبّتش سنة الـbuild
  const currentYear = useSyncExternalStore<number | null>(subscribeNever, () => currentCairoYear(), () => null);
  const [chosenYear, setChosenYear] = useState<number | null>(null);
  const [text, setText] = useState<Record<FieldId, string>>({ hireDate: "", birthDate: "", previousYears: "", usedDays: "", carriedDays: "" });
  const [disability, setDisability] = useState(false);
  const [hazardous, setHazardous] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const year = chosenYear ?? currentYear;
  const setField = (id: FieldId, value: string) => setText((prev) => ({ ...prev, [id]: value }));

  const previousYears = parseCount(text.previousYears, MAX_NUMBER.previousYears);
  const usedDays = parseCount(text.usedDays, MAX_NUMBER.usedDays, true);
  const carriedDays = parseCount(text.carriedDays, MAX_NUMBER.carriedDays, true);

  const errors: Partial<Record<FieldId, string>> = {};
  const hireOk = isRealDate(text.hireDate);
  const birthOk = isRealDate(text.birthDate);
  if (!hireOk) errors.hireDate = "اكتب تاريخ التعيين كامل وصحيح (اليوم والشهر والسنة).";
  else if (year !== null && text.hireDate > `${year}-12-31`) errors.hireDate = `تاريخ التعيين بعد نهاية سنة ${year}. راجع التاريخ أو غيّر السنة.`;
  if (!birthOk) errors.birthDate = "اكتب تاريخ الميلاد كامل وصحيح (اليوم والشهر والسنة).";
  else if (hireOk && text.birthDate >= text.hireDate) errors.birthDate = "تاريخ الميلاد لازم يكون قبل تاريخ التعيين.";
  if (previousYears === null) errors.previousYears = `اكتب عدد سنين صحيح من 0 لـ ${MAX_NUMBER.previousYears}، من غير كسور.`;
  if (usedDays === null) errors.usedDays = `اكتب عدد أيام صحيح من 0 لـ ${MAX_NUMBER.usedDays}، وممكن رقم عشري واحد زي 7.5`;
  if (carriedDays === null) errors.carriedDays = `اكتب عدد أيام صحيح من 0 لـ ${MAX_NUMBER.carriedDays}، وممكن رقم عشري واحد زي 7.5`;

  const result: LeaveResult | null =
    year !== null && previousYears !== null && usedDays !== null && carriedDays !== null && Object.keys(errors).length === 0
      ? calculateLeave({ hireDate: text.hireDate, birthDate: text.birthDate, previousYears, usedDays, carriedDays, disability, hazardous, year })
      : null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const firstInvalid = FIELD_ORDER.find((id) => errors[id]);
    if (firstInvalid) document.getElementById(`leave-${firstInvalid}`)?.focus();
    else if (result) trackLeaveCalcUsed();
  }

  const field = (id: FieldId, label: string, options: { date?: boolean; decimal?: boolean; hint?: string } = {}) => {
    const error = submitted ? errors[id] : undefined;
    const describedBy = [options.hint && `leave-${id}-hint`, error && `leave-${id}-error`].filter(Boolean).join(" ");
    return (
      <div>
        <label htmlFor={`leave-${id}`} style={labelStyle}>{label}</label>
        <input
          id={`leave-${id}`}
          type={options.date ? "date" : "text"}
          inputMode={options.date ? undefined : options.decimal ? "decimal" : "numeric"}
          autoComplete="off"
          value={text[id]}
          onChange={(e) => setField(id, e.target.value)}
          placeholder={options.date ? undefined : "0"}
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
          style={error ? { ...inputStyle, borderColor: "#B3261E" } : inputStyle}
        />
        {options.hint && <p id={`leave-${id}-hint`} style={hintStyle}>{options.hint}</p>}
        {error && <p id={`leave-${id}-error`} role="alert" style={errorStyle}>{error}</p>}
      </div>
    );
  };

  return (
    <div style={boxStyle}>
      <form onSubmit={handleSubmit} noValidate>
        <div style={gridStyle}>
          <div>
            <label htmlFor="leave-year" style={labelStyle}>احسب رصيد سنة</label>
            <select
              id="leave-year"
              value={year ?? ""}
              disabled={currentYear === null}
              onChange={(e) => setChosenYear(Number(e.target.value))}
              style={inputStyle}
            >
              {currentYear === null ? (
                <option value="">…</option>
              ) : (
                [currentYear, currentYear + 1].map((y) => <option key={y} value={y}>{y}</option>)
              )}
            </select>
          </div>
          {field("hireDate", "تاريخ التعيين في الشغل الحالي", { date: true })}
          {field("birthDate", "تاريخ الميلاد", { date: true })}
          {field("previousYears", "سنين شغل قبل كده عند أصحاب عمل تانيين")}
          {field("usedDays", "أيام أخدتها السنة دي (سنوي + عارضة)", { decimal: true, hint: "من غير الراحة الأسبوعية والأعياد الرسمية، دي مش بتتخصم من رصيدك." })}
          {field("carriedDays", "رصيد متبقي من سنين قبل كده (أيام)", { decimal: true })}
        </div>

        <label style={checkStyle}>
          <input type="checkbox" checked={disability} onChange={(e) => setDisability(e.target.checked)} />
          من ذوي الإعاقة
        </label>
        <label style={checkStyle}>
          <input type="checkbox" checked={hazardous} onChange={(e) => setHazardous(e.target.checked)} />
          شغلي خطر أو في منطقة نائية
        </label>

        <button type="submit" style={buttonStyle}>احسب رصيدي</button>
      </form>

      <div aria-live="polite">
        {submitted && result && year !== null && (
          <div data-testid="leave-result" style={{ marginTop: 20 }}>
            <dl style={{ margin: 0 }}>
              <Row label={result.hireYearMonths === null ? `إجازتك السنوية في ${year}` : "إجازة السنة الكاملة"} value={daysText(result.base)} />
              {result.extra > 0 && <Row label="زيادة الشغل الخطر أو المنطقة النائية" value={`+ ${daysText(result.extra)}`} />}
              {result.hireYearMonths !== null && (
                <Row label={`المستحق في ${year} (${monthsText(result.hireYearMonths)})`} value={daysText(result.entitlement)} />
              )}
              {!!carriedDays && <Row label="رصيد من سنين قبل كده" value={`+ ${daysText(carriedDays)}`} />}
              {!!usedDays && <Row label="أيام أخدتها السنة دي" value={`- ${daysText(usedDays)}`} />}
              <Row label="فاضلك" value={result.remaining === 0 ? "0" : daysText(result.remaining)} main />
            </dl>

            {result.overused > 0 && (
              <p data-testid="overused" style={alertStyle}>
                الأيام اللي أخدتها أكتر من رصيدك بـ {daysText(result.overused)}، فالمتبقي صفر. راجع الأرقام مع شؤون العاملين في شركتك.
              </p>
            )}
            <p style={noteStyle}>{TIER_REASON[result.tier]}</p>
            {result.hireYearMonths !== null && (
              <p data-testid="hire-year" style={noteStyle}>
                {year} هي سنة تعيينك، فأيامك بتتحسب بنسبة الشهور من يوم التعيين لحد 31 ديسمبر. ومن {year + 1} بتتحسب عن السنة كاملة.
              </p>
            )}
            {result.underOneYear && (
              <p data-testid="calendar-year" style={noteStyle}>
                الحاسبة بتحسب بالسنة الميلادية. بعض الشركات بتحسب السنة من تاريخ التعيين نفسه، فراجع لائحة شركتك.
              </p>
            )}
            {result.availableFrom && (
              <p data-testid="available-from" style={alertStyle}>
                {result.availableFrom > `${year}-12-31`
                  ? `مش هتقدر تاخد الأيام دي في ${year}: حقك في الإجازة بيبدأ بعد ${RIGHT_STARTS_AFTER_MONTHS} شهور في الشغل، يعني من ${dateText(result.availableFrom)}.`
                  : `حقك في الإجازة بيبدأ بعد ${RIGHT_STARTS_AFTER_MONTHS} شهور في الشغل، يعني تقدر تاخد منها من ${dateText(result.availableFrom)}.`}
              </p>
            )}
            {result.upgrade && (
              <p data-testid="upgrade" style={alertStyle}>
                خلال السنة دي هتكمل {MILESTONE_TEXT[result.upgrade.milestone]} (يوم {dateText(result.upgrade.date)})، فرصيدك ممكن يزيد لـ {result.upgrade.entitlement} يوم — اسأل شؤون العاملين في شركتك إزاي بيتحسب.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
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

// نفس ستايل صندوق وخانات حاسبة المرتب (tools/salary-calculator/SalaryCalculator.tsx)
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
// minWidth وminHeight: خانة التاريخ في Safari على الآيفون بتطلع أعرض من الصندوق، وبتبقى قصيرة وهي فاضية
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
const hintStyle: React.CSSProperties = { fontSize: 12.5, color: "#4A5568", lineHeight: 1.7, margin: "4px 0 0" };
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
