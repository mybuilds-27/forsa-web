"use client";

import Link from "next/link";
import { useState } from "react";

export default function ContactPage() {
  const [copyMsg, setCopyMsg] = useState("");

  async function copyEmail() {
    const email = "elshoghl27@gmail.com";
    try {
      await navigator.clipboard.writeText(email);
      setCopyMsg("✓ اتنسخ الإيميل — افتح تطبيق البريد أو أي وسيلة تفضّلها وابعته");
    } catch {
      setCopyMsg(`مقدرناش ننسخه تلقائيًا — انسخه يدويًا: ${email}`);
    }
  }

  return (
    <div dir="rtl" style={{ maxWidth: 500, margin: "0 auto", padding: "40px 20px" }}>
      <h1 style={{ fontSize: 22, marginBottom: 10 }}>تواصل معنا</h1>
      <p style={{ color: "#4A5568", fontSize: 14, marginBottom: 20 }}>
        لأي شكوى، اقتراح، أو لو محتاج استشارة في الموارد البشرية، تواصل معانا بأي طريقة تناسبك:
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <a href="mailto:elshoghl27@gmail.com" style={linkBtnStyle}>
          📧 الإيميل: <span style={{ fontSize: 12.5 }}>elshoghl27@gmail.com</span>
        </a>
        <button onClick={copyEmail} style={btnStyle}>
          انسخ الإيميل
        </button>
        <a href="https://wa.me/201012735333" target="_blank" rel="noopener noreferrer" style={linkBtnStyle}>
          💬 تواصل واتساب: 01012735333
        </a>
        <a href="tel:01012735333" style={linkBtnStyle}>
          📞 اتصال مباشر: 01012735333
        </a>
      </div>

      {copyMsg && <div style={{ color: "#2F6F4E", fontSize: 13, marginTop: 12 }}>{copyMsg}</div>}

      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginTop: 20 }}>
        بنرد على الرسايل في أقرب وقت ممكن. ولو سؤالك عن حاجة عامة، شوف{" "}
        <Link href="/faq" style={{ color: "#14213D" }}>
          الأسئلة الشائعة
        </Link>{" "}
        الأول.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8, marginTop: 24 }}>تتواصل معانا في إيه؟</h2>
      <ul style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20, paddingInlineStart: 20 }}>
        <li><strong>لو بتدور على شغل:</strong> مشكلة في التسجيل أو الدخول، أو في التقديم على وظيفة، أو في السيرة الذاتية.</li>
        <li><strong>لو صاحب شغل:</strong> نشر وظيفة، أو مراجعة المتقدمين، أو استفسار عن <Link href="/pricing" style={contactLinkStyle}>الباقات</Link>.</li>
        <li><strong>بلاغ عن وظيفة:</strong> لو وظيفة طلبت منك فلوس أو بياناتها غلط، أسرع طريقة إنك تستخدم زرار &quot;فيه مشكلة في الوظيفة دي؟&quot; في صفحة الوظيفة نفسها، أو تبعتلنا رابطها هنا.</li>
        <li><strong>اقتراح أو تصحيح:</strong> لو لقيت معلومة محتاجة تتعدل في مقال أو نموذج.</li>
        <li>لطلبات الاطلاع على بياناتك أو حذف حسابك (اكتب لنا من الإيميل المسجّل على الموقع).</li>
      </ul>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>عشان نقدر نساعدك أسرع</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 16 }}>
        اكتب لنا الإيميل أو رقم الموبايل اللي مسجّل بيه، ورابط الوظيفة لو الموضوع عن وظيفة معينة، ووصف قصير للمشكلة، وصورة شاشة لو فيه رسالة خطأ. وبنرد على الرسائل في أقرب وقت. ومتبعتلناش أبدًا كلمة السر أو أي كود بيوصلك على الموبايل، لأننا عمرنا ما هنطلبهم منك.
      </p>
    </div>
  );
}

const contactLinkStyle = { color: "#14213D" };

const btnStyle: React.CSSProperties = {
  padding: "12px 16px",
  border: "1px solid #14213D22",
  borderRadius: 8,
  background: "#fff",
  textAlign: "right",
  cursor: "pointer",
  fontSize: 14,
};

const linkBtnStyle: React.CSSProperties = {
  ...btnStyle,
  textDecoration: "none",
  color: "inherit",
  display: "block",
};