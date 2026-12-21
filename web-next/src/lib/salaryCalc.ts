// حساب صافي المرتب من الإجمالي والعكس (حاسبة /tools/salary-calculator). دوال pure من غير React.

// ===== نسب وحدود التأمينات حسب السنة =====
// نسب الاشتراك (قانون التأمينات 148 لسنة 2019، مادة 19) وحدود أجر الاشتراك الشهري (الهيئة القومية للتأمين
// الاجتماعي) بتتغير في أول يناير. كل سطر بيبدأ من تاريخه (بتوقيت القاهرة) لحد السطر اللي بعده، فالحاسبة بتتحوّل
// لوحدها. سنة جديدة = سطر جديد هنا (والملفات اللي في public/tools محتاجة تحديث منفصل، الأرقام مكتوبة فيها).
// النسب بالمية (11.5 مش 0.115) عشان تتعرض زي ما هي من غير كسور عشرية غريبة.
export type InsuranceRules = {
  year: number;
  from: string; // YYYY-MM-DD بتوقيت القاهرة
  employeePercent: number; // حصة العامل
  employerPercent: number; // حصة صاحب العمل (للعرض بس، مش داخلة في حساب صافي العامل)
  minWage: number; // الحد الأدنى لأجر الاشتراك الشهري
  maxWage: number; // الحد الأقصى لأجر الاشتراك الشهري
};

export const INSURANCE_RULES: readonly InsuranceRules[] = [
  { year: 2026, from: "2026-01-01", employeePercent: 11, employerPercent: 18.75, minWage: 2700, maxWage: 16700 },
  { year: 2027, from: "2027-01-01", employeePercent: 11.5, employerPercent: 19.25, minWage: 3200, maxWage: 19300 },
];

// تاريخ اللحظة دي في القاهرة بصيغة YYYY-MM-DD (en-CA بيطلع الصيغة دي)
function cairoDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

// السطر اللي تاريخه بدأ في القاهرة؛ قبل أول سطر بيرجع أول سطر
export function getInsuranceRules(date: Date = new Date()): InsuranceRules {
  const today = cairoDate(date);
  let rules = INSURANCE_RULES[0];
  for (const r of INSURANCE_RULES) if (r.from <= today) rules = r;
  return rules;
}

// ===== ثوابت مش مرتبطة بسنة التأمينات — حدّثها مع الشرائح في annualTax لو اتغيرت =====
export const MARTYRS_FUND_RATE = 0.0005; // صندوق أسر الشهداء (5 جنيه لكل 10,000)
export const PERSONAL_EXEMPTION = 20000; // الإعفاء الشخصي السنوي

// أجر الاشتراك التأميني: المكتوب (لو أكبر من 0) أو تقدير الإجمالي ÷ 1.3، في حدود minWage وmaxWage
export function insuranceWage(gross: number, override?: number, rules: InsuranceRules = getInsuranceRules()): number {
  const clamp = (v: number) => Math.min(rules.maxWage, Math.max(rules.minWage, v));
  if (override !== undefined && override > 0) return clamp(override);
  return clamp(Math.round(gross / 1.3));
}

// الضريبة السنوية على الوعاء السنوي بعد الإعفاء الشخصي (J)، بالشرائح المتدرجة. فوق 600,000 الممول بيفقد
// الشرائح الأقل تدريجيًا (extra)، وفوق 1,200,000 بيتحاسب على أول 1,200,000 بـ25% والباقي بـ27.5%.
export function annualTax(J: number): number {
  if (J <= 40000) return 0;
  if (J <= 55000) return (J - 40000) * 0.1;
  if (J <= 70000) return (J - 55000) * 0.15 + 1500;
  if (J <= 200000) return (J - 70000) * 0.2 + 3750;
  if (J <= 400000) return (J - 200000) * 0.225 + 29750;
  if (J <= 600000) return (J - 400000) * 0.25 + 74750;
  if (J <= 1200000) {
    let extra = 0;
    if (J >= 900001) extra = 15250;
    else if (J >= 800001) extra = 10250;
    else if (J >= 700001) extra = 6750;
    else if (J >= 600001) extra = 4000;
    return (J - 400000) * 0.25 + 74750 + extra;
  }
  return (J - 1200000) * 0.275 + 300000;
}

export type SalaryBreakdown = {
  gross: number;
  insWage: number;
  employeeIns: number;
  martyrsFund: number;
  annualBase: number;
  annualTax: number;
  monthlyTax: number;
  net: number;
  // true لو أجر الاشتراك تقديري (مفيش override)
  estimatedIns: boolean;
};

// rules: نسب وحدود التأمينات (الافتراضي: النهارده في القاهرة)
export function grossToNet(gross: number, insOverride?: number, rules: InsuranceRules = getInsuranceRules()): SalaryBreakdown {
  const insWage = insuranceWage(gross, insOverride, rules);
  // النسبة الأول (11 / 100 = 0.11 بالظبط زي الرقم المكتوب)، عشان النتيجة تطابق الحساب القديم لآخر رقم عشري
  const employeeIns = insWage * (rules.employeePercent / 100);
  const martyrsFund = gross * MARTYRS_FUND_RATE;
  // الوعاء السنوي مقرّب لأقل 10 جنيه، وبعدين الإعفاء الشخصي
  const annualBase = Math.floor(((gross - employeeIns) * 12) / 10) * 10 - PERSONAL_EXEMPTION;
  const yearlyTax = annualTax(annualBase);
  const monthlyTax = yearlyTax / 12;
  return {
    gross,
    insWage,
    employeeIns,
    martyrsFund,
    annualBase,
    annualTax: yearlyTax,
    monthlyTax,
    net: gross - employeeIns - martyrsFund - monthlyTax,
    estimatedIns: !(insOverride !== undefined && insOverride > 0),
  };
}

// من الصافي للإجمالي: مفيش معادلة مباشرة (الضريبة بتتغير مع الإجمالي)، فبنبدأ من الصافي ونزوّد الفرق 15 مرة.
export function netToGross(net: number, insOverride?: number, rules: InsuranceRules = getInsuranceRules()): SalaryBreakdown {
  let G = net;
  for (let i = 0; i < 15; i++) G = G + (net - grossToNet(G, insOverride, rules).net);
  return grossToNet(G, insOverride, rules);
}
