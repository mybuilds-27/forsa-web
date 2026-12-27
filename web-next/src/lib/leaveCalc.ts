// حساب رصيد الإجازات السنوية حسب قانون العمل رقم 14 لسنة 2025، المواد 124 و125 و128
// (حاسبة /tools/leave-balance-calculator). دوال pure من غير React، والتواريخ كلها نص YYYY-MM-DD عشان المقارنة
// والحساب ميتأثروش بتوقيت الجهاز.
// لازم تفضل بنفس أرقام ملف public/tools/leave-balance-calculator.xlsx (الأعمدة H لـO): الحساب بالسنة الميلادية، وسنة
// التعيين بنسبة الشهور لحد 31 ديسمبر، ومن السنة اللي بعدها الأيام كاملة. أي تعديل هنا يتعمل في الملف كمان، والعكس.

export const FIRST_YEAR_DAYS = 15;
export const STANDARD_DAYS = 21;
export const SENIOR_DAYS = 30;
export const DISABILITY_DAYS = 45;
export const HAZARD_EXTRA_DAYS = 7;
export const SENIOR_YEARS = 10;
export const SENIOR_AGE = 50;
export const RIGHT_STARTS_AFTER_MONTHS = 6;

export type LeaveTier = "disability" | "senior" | "standard" | "firstYear";
export type LeaveMilestone = "tenYears" | "fifty";

export type LeaveInput = {
  hireDate: string;
  birthDate: string;
  previousYears: number;
  usedDays: number;
  carriedDays: number;
  disability: boolean;
  hazardous: boolean;
  year: number;
};

export type LeaveResult = {
  tier: LeaveTier;
  // أيام السنة الكاملة قبل نسبة الشهور
  base: number;
  extra: number;
  // المستحق عن السنة (عمود K): أساس + زيادة، وفي سنة التعيين بنسبة الشهور ومقرّب لرقم عشري واحد
  entitlement: number;
  remaining: number;
  // الأيام المأخوذة زيادة عن الرصيد (0 لو مفيش)
  overused: number;
  // شهور العمل في سنة التعيين (عمود J). null لو السنة المختارة مش سنة التعيين.
  hireYearMonths: number | null;
  // أول يوم يقدر ياخد فيه إجازة (بعد 6 شهور، عمود L). null لو متاحة من أول السنة. زي الملف: مبيصفّرش المستحق.
  availableFrom: string | null;
  // اتعيّن السنة اللي فاتت ولسه مكملش 12 شهر يوم 1 يناير
  underOneYear: boolean;
  // تغيير خلال السنة نفسها ممكن يزوّد الأيام المستحقة
  upgrade: { date: string; milestone: LeaveMilestone; entitlement: number } | null;
};

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function isRealDate(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

// نفس اليوم بعد عدد شهور، ولو اليوم مش موجود في الشهر (31 أو 29 فبراير) بيبقى آخر يوم فيه
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const total = year * 12 + (month - 1) + months;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  return `${pad(newYear, 4)}-${pad(newMonth)}-${pad(Math.min(day, daysInMonth(newYear, newMonth)))}`;
}

const addYears = (date: string, years: number) => addMonths(date, years * 12);

// السنين الكاملة من from لحد on (0 لو from بعده)
export function fullYears(from: string, on: string): number {
  let years = Math.max(0, Number(on.slice(0, 4)) - Number(from.slice(0, 4)));
  while (years > 0 && addYears(from, years) > on) years--;
  return years;
}

// شهور العمل من التعيين لحد 31 ديسمبر، بنفس معادلة عمود J (القسمة على 365 حتى في السنة الكبيسة)
function monthsInHireYear(hireDate: string, year: number): number {
  const days = (Date.UTC(year, 11, 31) - Date.parse(`${hireDate}T00:00:00Z`)) / 86_400_000 + 1;
  return Math.max(0, Math.min(12, Math.round((days / 365) * 12)));
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

export function currentCairoYear(date: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric" }).format(date));
}

export function calculateLeave(input: LeaveInput): LeaveResult {
  const { hireDate, birthDate, previousYears, usedDays, carriedDays, disability, hazardous, year } = input;
  const yearStart = `${pad(year, 4)}-01-01`;
  const yearEnd = `${pad(year, 4)}-12-31`;
  const extra = hazardous ? HAZARD_EXTRA_DAYS : 0;

  // الحالة يوم 1 يناير من السنة المختارة
  const currentYears = fullYears(hireDate, yearStart);
  const hiredThisYear = Number(hireDate.slice(0, 4)) === year;
  const hireYearMonths = hiredThisYear ? monthsInHireYear(hireDate, year) : null;
  // الضرب قبل القسمة عشان أنصاص الأعشار (زي 1.25) تتقرّب لفوق زي ROUND في Excel
  const yearDays = (days: number) => (hireYearMonths === null ? days : Math.round((days * hireYearMonths * 10) / 12) / 10);
  let tier: LeaveTier;
  let base: number;
  if (disability) {
    tier = "disability";
    base = DISABILITY_DAYS;
  } else if (currentYears + previousYears >= SENIOR_YEARS || fullYears(birthDate, yearStart) >= SENIOR_AGE) {
    tier = "senior";
    base = SENIOR_DAYS;
  } else if (hiredThisYear) {
    tier = "firstYear";
    base = FIRST_YEAR_DAYS;
  } else {
    tier = "standard";
    base = STANDARD_DAYS;
  }

  // اللي هيكمل 10 سنين أو 50 سنة خلال السنة نفسها: أول واحدة فيهم بس، لأن الاتنين بيوصلوا لنفس الـ30 يوم
  const upgrade =
    base < SENIOR_DAYS
      ? [
          { date: addYears(hireDate, Math.max(0, SENIOR_YEARS - previousYears)), milestone: "tenYears" as const },
          { date: addYears(birthDate, SENIOR_AGE), milestone: "fifty" as const },
        ]
          .filter((m) => m.date > yearStart && m.date <= yearEnd)
          .sort((a, b) => a.date.localeCompare(b.date))[0]
      : undefined;

  const entitlement = yearDays(base + extra);
  const balance = oneDecimal(entitlement + carriedDays - usedDays);
  const rightStartsOn = addMonths(hireDate, RIGHT_STARTS_AFTER_MONTHS);
  return {
    tier,
    base,
    extra,
    entitlement,
    remaining: Math.max(0, balance),
    overused: Math.max(0, -balance),
    hireYearMonths,
    availableFrom: rightStartsOn > yearStart ? rightStartsOn : null,
    underOneYear: !hiredThisYear && currentYears < 1,
    upgrade: upgrade ? { ...upgrade, entitlement: yearDays(SENIOR_DAYS + extra) } : null,
  };
}
