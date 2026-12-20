import type { Metadata } from "next";
import Link from "next/link";

// صفحة الـ404 لكل الموقع: أي رابط مش موجود، وأي notFound() (وظيفة أو شركة أو مقال أو نموذج مش موجود).
// Server component من غير أي قراءة بيانات. حالة الـ404 بترجع صح لأن مفيش app/loading.tsx في الجذر — لو اتضاف تاني،
// الرد هيبدأ بـ200 قبل ما notFound() تتنادى (soft 404) والمحتوى هيتبعت جوه <div hidden>.
export const metadata: Metadata = {
  title: "الصفحة غير موجودة | الشغل",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <div dir="rtl" style={{ width: "100%", boxSizing: "border-box", maxWidth: 560, margin: "0 auto", padding: "72px 20px", textAlign: "center" }}>
      <h1 style={{ margin: "0 0 12px", fontSize: 26, fontWeight: 900, color: "#14213D", lineHeight: 1.5 }}>الصفحة دي مش موجودة</h1>
      <p style={{ margin: "0 0 24px", fontSize: 16, color: "#4A5568", lineHeight: 1.9 }}>ممكن تكون الوظيفة اتقفلت أو الرابط فيه غلطة.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
        <Link href="/jobs" style={primaryStyle}>تصفح الوظايف</Link>
        <Link href="/" style={ghostStyle}>الصفحة الرئيسية</Link>
      </div>
    </div>
  );
}

// نفس زرارين SignupCta.tsx (كحلي أساسي + إطار كحلي)
const primaryStyle: React.CSSProperties = {
  padding: "12px 24px",
  background: "#14213D",
  color: "#fff",
  border: "1px solid #14213D",
  borderRadius: 8,
  textDecoration: "none",
  fontWeight: 700,
  fontSize: 15,
};

const ghostStyle: React.CSSProperties = {
  padding: "12px 24px",
  border: "1px solid #14213D",
  color: "#14213D",
  borderRadius: 8,
  textDecoration: "none",
  fontWeight: 700,
  fontSize: 15,
};
