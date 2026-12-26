// وسيلة طلب الترقية للباقة المدفوعة (التفعيل يدوي من الأدمن بعد التواصل) — مشتركة بين نافذة الترقية (UpgradeModal.tsx)
// وصفحة /pricing عن طريق components/UpgradeContactLinks.tsx، عشان الرقم والإيميل والرسالة يفضلوا واحد في المكانين.
export const UPGRADE_WHATSAPP_NUMBER = "201012735333";
export const UPGRADE_WHATSAPP_DISPLAY = "01012735333";
export const UPGRADE_CONTACT_EMAIL = "elshoghl27@gmail.com";

const GENERIC_MESSAGE = "مرحبًا، أرغب في ترقية باقة الشركة على موقع الشغل إلى الباقة المدفوعة.";
// حد طول القيمة الواحدة: الحرف العربي بياخد 6 حروف في الرابط، فالرابط كله بيفضل حوالي 2000 حرف
const MAX_VALUE_LENGTH = 80;

export type UpgradeDetails = {
  uid: string;
  email?: unknown; // إيميل حساب الدخول
  companyName?: unknown;
  phone?: unknown;
  governorate?: unknown;
  // undefined لو مستند الشركة ماتقراش: سطر الباقة بيتشال بدل ما يتكتب "مجانية" بالغلط
  plan?: "free" | "premium";
  planExpiresAtMillis?: number | null;
};

// سطر واحد من غير مسافات زيادة. Array.from عشان القص ميقسمش رمز نصين (encodeURIComponent بترمي ساعتها)
function clean(value: unknown): string {
  if (typeof value !== "string") return "";
  return Array.from(value.replace(/\s+/g, " ").trim()).slice(0, MAX_VALUE_LENGTH).join("");
}

function planText({ plan, planExpiresAtMillis }: UpgradeDetails): string {
  if (!plan) return "";
  if (plan === "free") return "مجانية";
  if (!planExpiresAtMillis) return "مدفوعة";
  const date = new Date(planExpiresAtMillis).toLocaleDateString("ar-EG-u-nu-latn", {
    timeZone: "Africa/Cairo",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return `مدفوعة، تاريخ الانتهاء ${date}`;
}

// details = null: زائر، أو حساب مش صاحب عمل، أو البيانات لسه بتتحمّل. أي سطر قيمته فاضية بيتشال.
export function upgradeMessage(details: UpgradeDetails | null): string {
  if (!details) return GENERIC_MESSAGE;
  const email = clean(details.email);
  const lines: [string, string][] = [
    ["اسم الشركة", clean(details.companyName)],
    // حسابات التليفون ليها إيميل داخلي وهمي، مش بريد حقيقي
    ["البريد الإلكتروني", email.endsWith("@elshoghl.internal") ? "" : email],
    ["رقم التواصل", clean(details.phone)],
    ["المحافظة", clean(details.governorate)],
    ["الباقة الحالية", planText(details)],
    ["معرّف الحساب", details.uid],
  ];
  return [
    "أرغب في ترقية حساب شركتي على موقع الشغل.",
    ...lines.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
}

export function upgradeWhatsAppHref(message: string): string {
  return `https://wa.me/${UPGRADE_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function upgradeEmailHref(message: string): string {
  // السطر الجديد في mailto لازم يبقى CRLF
  const body = encodeURIComponent(message.replace(/\n/g, "\r\n"));
  return `mailto:${UPGRADE_CONTACT_EMAIL}?subject=${encodeURIComponent("طلب ترقية باقة صاحب عمل")}&body=${body}`;
}
