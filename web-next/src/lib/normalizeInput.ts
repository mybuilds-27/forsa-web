// حروف اتجاه مخفية ومسافات بعرض صفر (U+200B-200F، U+202A-202E، U+2066-2069، U+FEFF) — بتيجي مع النسخ
// واللصق من واتساب/فيسبوك/جهات الاتصال أو الكتابة في حقل RTL، وtrim() و\s مابيشيلوهاش. بتخلي إيميل سليم
// يرجع auth/invalid-email من Firebase، ورقم سليم ميتعرفش. مستخدمة في lib/phoneAuth.ts وcomponents/RegisterForm.tsx.
// (الـranges مكتوبة كـ\u escapes عمدًا — الحروف نفسها مخفية ومش هتبان في الكود.)
export const HIDDEN_DIRECTION_CHARS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

// الإيميل زي ما المستخدم كتبه، من غير الحروف المخفية ومن غير مسافات في الأول والآخر — قبل أي إرسال لـFirebase.
export function normalizeEmail(raw: string): string {
  return raw.replace(HIDDEN_DIRECTION_CHARS, "").trim();
}
