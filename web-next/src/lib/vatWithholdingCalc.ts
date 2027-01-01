// حساب القيمة المضافة والخصم تحت حساب الضريبة (حاسبة /tools/vat-withholding-calculator). دوال pure من غير React.
// الحساب كله بالقروش (أرقام صحيحة) عشان التقريب لقرشين يبقى مظبوط، والنتيجة بترجع بالجنيه.

export const VAT_RATES = [14, 5, 0] as const;
export type VatRate = (typeof VAT_RATES)[number];

// percent = نسبة الخصم، وthreshold = الخصم بيتطبق لو الصافي أكتر من الرقم ده بالجنيه (الرقم نفسه = مفيش خصم)
export const WITHHOLDING_TYPES = {
  none: { percent: 0, threshold: 0 },
  supplies: { percent: 1, threshold: 300 },
  services: { percent: 3, threshold: 300 },
  commission: { percent: 5, threshold: 300 },
  professional: { percent: 5, threshold: 100 },
} as const;
export type WithholdingType = keyof typeof WITHHOLDING_TYPES;

export type VatWithholdingInput = {
  amount: number;
  // المبلغ المكتوب شامل القيمة المضافة
  inclusive: boolean;
  // خصم تجاري بيتطرح من الصافي (بعد استخراجه لو المبلغ شامل)
  discount: number;
  vatRate: VatRate;
  withholding: WithholdingType;
};

export type VatWithholdingResult = {
  // بعد الخصم التجاري وقبل القيمة المضافة
  net: number;
  vat: number;
  total: number;
  withheld: number;
  payable: number;
  // فيه نوع خصم مختار، بس الصافي مش أكتر من الحد
  belowThreshold: boolean;
};

const toPiasters = (pounds: number) => Math.round(pounds * 100);

// الصافي قبل الخصم التجاري، بالقروش
function netBeforeDiscount(amount: number, inclusive: boolean, vatRate: VatRate): number {
  const piasters = toPiasters(amount);
  return inclusive ? Math.round((piasters * 100) / (100 + vatRate)) : piasters;
}

// null لو الخصم التجاري بياكل الصافي كله (مفيش فاتورة تتحسب)
export function calculateVatWithholding(input: VatWithholdingInput): VatWithholdingResult | null {
  const { amount, inclusive, vatRate } = input;
  const discount = toPiasters(input.discount);
  const fullNet = netBeforeDiscount(amount, inclusive, vatRate);
  const net = fullNet - discount;
  if (net <= 0) return null;
  // مبلغ شامل من غير خصم تجاري: الضريبة = الباقي، عشان الإجمالي يفضل هو المبلغ المكتوب بالظبط من غير فرق قرش
  const vat = inclusive && discount === 0 ? toPiasters(amount) - net : Math.round((net * vatRate) / 100);
  const { percent, threshold } = WITHHOLDING_TYPES[input.withholding];
  const belowThreshold = percent > 0 && net <= threshold * 100;
  const withheld = belowThreshold ? 0 : Math.round((net * percent) / 100);
  const total = net + vat;
  return {
    net: net / 100,
    vat: vat / 100,
    total: total / 100,
    withheld: withheld / 100,
    payable: (total - withheld) / 100,
    belowThreshold,
  };
}

export type JournalLine = { side: "debit" | "credit"; account: string; amount: number };

// قيود المشتري: الشراء أو المصروف، وبعده السداد. السطور اللي مبلغها صفر مبتظهرش.
export function journalEntries(r: VatWithholdingResult): { purchase: JournalLine[]; payment: JournalLine[] } {
  const visible = (lines: JournalLine[]) => lines.filter((l) => l.amount !== 0);
  return {
    purchase: visible([
      { side: "debit", account: "المشتريات أو المصروف", amount: r.net },
      { side: "debit", account: "ضريبة القيمة المضافة - مدخلات", amount: r.vat },
      { side: "credit", account: "المورد", amount: r.total },
    ]),
    payment: visible([
      { side: "debit", account: "المورد", amount: r.total },
      { side: "credit", account: "البنك أو الخزينة", amount: r.payable },
      { side: "credit", account: "مصلحة الضرائب - خصم تحت حساب الضريبة", amount: r.withheld },
    ]),
  };
}

// اللي الزائر كتبه → رقم بالجنيه لحد قرشين، بالأرقام العربية أو الإنجليزية ومع فواصل الآلاف. null لو مش صحيح.
// "12." مقبولة وهو لسه بيكتب.
export function parseAmount(text: string): number | null {
  const digits = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/[,٬\s]/g, "");
  return /^\d{1,10}(\.\d{0,2})?$/.test(digits) ? Number(digits) : null;
}
