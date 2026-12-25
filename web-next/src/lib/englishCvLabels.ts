// الترجمة الإنجليزي للقوايم الثابتة اللي بتظهر في السيرة الذاتية بالإنجليزي (CVPreviewEnglish.tsx) بس. المفتاح = النص
// العربي زي ما هو في lib/constants.ts بالظبط. البيانات المحفوظة مبتتغيرش، وأي قيمة مش هنا (زي "أخرى") بتتعرض زي
// ما الباحث كتبها. لو ضفت قيمة لقايمة عربي هناك، ضيف ترجمتها هنا.

export const GOVERNORATE_LABELS_EN: Record<string, string> = {
  "القاهرة": "Cairo",
  "الجيزة": "Giza",
  "الإسكندرية": "Alexandria",
  "القليوبية": "Qalyubia",
  "الشرقية": "Sharqia",
  "الدقهلية": "Dakahlia",
  "الغربية": "Gharbia",
  "المنوفية": "Monufia",
  "البحيرة": "Beheira",
  "كفر الشيخ": "Kafr El Sheikh",
  "دمياط": "Damietta",
  "بورسعيد": "Port Said",
  "الإسماعيلية": "Ismailia",
  "السويس": "Suez",
  "شمال سيناء": "North Sinai",
  "جنوب سيناء": "South Sinai",
  "بني سويف": "Beni Suef",
  "الفيوم": "Fayoum",
  "المنيا": "Minya",
  "أسيوط": "Assiut",
  "سوهاج": "Sohag",
  "قنا": "Qena",
  "الأقصر": "Luxor",
  "أسوان": "Aswan",
  "البحر الأحمر": "Red Sea",
  "الوادي الجديد": "New Valley",
  "مطروح": "Matrouh",
};

// المفتاح = النص العربي في EDUCATION_LEVEL_LABELS
export const EDUCATION_LABELS_EN: Record<string, string> = {
  "بدون مؤهل دراسي": "No formal qualification",
  "محو أمية": "Literacy certificate",
  "ابتدائية": "Primary school certificate",
  "إعدادية": "Preparatory (middle school) certificate",
  "ثانوية عامة / دبلوم": "Secondary school or technical diploma",
  "بكالوريوس/ليسانس": "Bachelor's degree",
  "ماجستير": "Master's degree",
  "دكتوراه": "PhD",
};

// Microsoft Excel وMicrosoft Word وPowerPoint وPhotoshop محفوظين بالإنجليزي أصلًا، فمش محتاجين ترجمة
export const SKILL_LABELS_EN: Record<string, string> = {
  "التواصل الفعّال": "Effective communication",
  "العمل الجماعي": "Teamwork",
  "قيادة فريق": "Team leadership",
  "خدمة العملاء": "Customer service",
  "المبيعات والتفاوض": "Sales and negotiation",
  "إدارة الوقت": "Time management",
  "حل المشكلات": "Problem solving",
  "إدخال البيانات": "Data entry",
  "المحاسبة والدفاتر": "Accounting and bookkeeping",
  "التسويق الرقمي": "Digital marketing",
  "إدارة السوشيال ميديا": "Social media management",
  "التصميم الجرافيكي": "Graphic design",
  "البرمجة": "Programming",
  "صيانة وكهرباء": "Maintenance and electrical work",
  "القيادة (رخصة سواقة)": "Driving (valid license)",
  "اللياقة البدنية": "Physical fitness",
  "الطهي وتحضير الطعام": "Cooking and food preparation",
  "الأمن والحراسة": "Security and guarding",
  "خدمة التوصيل": "Delivery service",
  "الزراعة": "Agriculture",
};

// المفتاح = النص العربي في SKILL_LEVELS
export const SKILL_LEVEL_LABELS_EN: Record<string, string> = {
  "مبتدئ": "Beginner",
  "متوسط": "Intermediate",
  "متقدم": "Advanced",
};

export const LANGUAGE_LABELS_EN: Record<string, string> = {
  "العربية": "Arabic",
  "الإنجليزية": "English",
  "الفرنسية": "French",
  "الألمانية": "German",
  "الإيطالية": "Italian",
  "الإسبانية": "Spanish",
  "التركية": "Turkish",
  "الصينية (الماندرين)": "Chinese (Mandarin)",
  "الروسية": "Russian",
};

// المفتاح = النص العربي في LANGUAGE_LEVELS
export const LANGUAGE_LEVEL_LABELS_EN: Record<string, string> = {
  "أساسي": "Basic",
  "متوسط": "Intermediate",
  "إجادة تامة": "Fluent",
};
