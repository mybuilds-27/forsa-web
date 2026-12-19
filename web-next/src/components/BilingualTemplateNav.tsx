import type { CSSProperties } from "react";

// إشارات "متاح بالعربية والإنجليزية" للنماذج اللي فيها templateEn بس (صفحة النموذج/الوصف الوظيفي وكروت القوايم).
// الصفحات اللي مفيهاش templateEn مبتستخدمش أي حاجة من هنا، فشكلها زي ما هو.
// التنقل بين النسختين روابط anchor عادية (#arabic-version / #english-version)، من غير JS ولا tabs.

export const ARABIC_VERSION_ID = "arabic-version";
export const ENGLISH_VERSION_ID = "english-version";

// الـnavbar مش sticky (بيتحرك مع الصفحة، اتقاس على 390 و1366)، فمفيش حاجة بتغطي العنوان بعد القفز للـanchor —
// المسافة دي بس عشان العنوان ميلزقش في أعلى الشاشة. لو الـnavbar بقى sticky، لازم تبقى أكبر من ارتفاعه.
export const VERSION_ANCHOR_SCROLL_MARGIN = 16;

const pillBase: CSSProperties = {
  display: "inline-block",
  borderRadius: 999,
  fontWeight: 700,
  lineHeight: 1.6,
  textDecoration: "none",
  whiteSpace: "nowrap",
};

const subtlePill: CSSProperties = {
  ...pillBase,
  padding: "2px 10px",
  fontSize: 12.5,
  color: "#14213D",
  background: "#F8F6F0",
  border: "1px solid #14213D33",
};

// تحت العنوان والتاريخ في صفحة النموذج: صندوق اختيار واضح بين النسختين (روابط anchor عادية، من غير JS)
const chooserButton: CSSProperties = {
  display: "block",
  textAlign: "center",
  padding: "12px 10px",
  borderRadius: 10,
  fontWeight: 800,
  fontSize: 15,
  textDecoration: "none",
  minHeight: 44,
  boxSizing: "border-box",
};

export function BilingualBadge() {
  return (
    <div
      data-testid="bilingual-badge"
      style={{ marginTop: 14, padding: "14px 16px", background: "#F8F6F0", border: "1px solid #14213D33", borderRadius: 12 }}
    >
      <p style={{ margin: "0 0 10px", fontSize: 14.5, fontWeight: 700, color: "#14213D" }}>
        النموذج متاح بلغتين، اختر النسخة التي تحتاجها:
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <a href={`#${ARABIC_VERSION_ID}`} style={{ ...chooserButton, background: "#14213D", color: "#fff", border: "1.5px solid #14213D" }}>
          النموذج بالعربية
        </a>
        <a href={`#${ENGLISH_VERSION_ID}`} lang="en" style={{ ...chooserButton, background: "#fff", color: "#14213D", border: "1.5px solid #14213D" }}>
          English Template
        </a>
      </div>
    </div>
  );
}

// فوق مربع النموذج العربي: العربية (الحالية، ممتلئ) وEnglish (إطار بس)
export function LanguagePills() {
  return (
    <nav data-testid="language-pills" aria-label="نسخة النموذج" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
      <a
        href={`#${ARABIC_VERSION_ID}`}
        aria-current="true"
        style={{ ...pillBase, padding: "5px 16px", fontSize: 13.5, background: "#14213D", color: "#fff", border: "1px solid #14213D" }}
      >
        العربية
      </a>
      <a
        href={`#${ENGLISH_VERSION_ID}`}
        lang="en"
        style={{ ...pillBase, padding: "5px 16px", fontSize: 13.5, background: "#fff", color: "#14213D", border: "1px solid #14213D" }}
      >
        English
      </a>
    </nav>
  );
}

// على كارت النموذج في القايمة (النص ده مش جزء من data-search، فالبحث زي ما هو)
export function BilingualTag() {
  return (
    <span data-testid="bilingual-tag" style={{ ...subtlePill, fontSize: 11.5, padding: "1px 8px" }}>
      عربي + English
    </span>
  );
}
