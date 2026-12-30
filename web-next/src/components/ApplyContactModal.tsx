"use client";

import { useState } from "react";
import { auth } from "@/lib/firebase";
import { saveApplyContact, type ApplyContact } from "@/lib/applyProfile";

type Props = {
  // القيم المعروفة (من البروفايل أو حساب الدخول). الخانة بتظهر للناقص بس.
  contact: ApplyContact;
  // القفل من غير حفظ = مفيش تقديم
  onClose: () => void;
  onSaved: () => void;
};

const labelStyle: React.CSSProperties = { display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600, color: "#14213D" };
const inputStyle: React.CSSProperties = { width: "100%", padding: 9, border: "1px solid #ccc", borderRadius: 6, fontSize: 14 };

// فورم الاسم والموبايل قبل التقديم (ApplyButton.tsx وJobsTab.tsx): من غيرهم صاحب العمل ميقدرش يتواصل مع المتقدم.
export default function ApplyContactModal({ contact, onClose, onSaved }: Props) {
  const [fullName, setFullName] = useState(contact.fullName);
  const [phone, setPhone] = useState(contact.phone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    if (!fullName.trim()) {
      setError("اكتب اسمك بالكامل");
      return;
    }
    if (!phone.trim()) {
      setError("اكتب رقم موبايلك");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await saveApplyContact(user.uid, { fullName, phone });
    } catch (err) {
      console.error("[ApplyContactModal] فشل حفظ الاسم/الموبايل الناقصين", err);
      setError("حصلت مشكلة، حاول تاني");
      setSaving(false);
      return;
    }
    onSaved();
  }

  return (
    <div
      onClick={() => !saving && onClose()}
      style={{ position: "fixed", inset: 0, background: "rgba(20,33,61,0.55)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
    >
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-contact-title"
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", borderRadius: 12, padding: 24, maxWidth: 420, width: "100%" }}
      >
        <h2 id="apply-contact-title" style={{ marginBottom: 6, fontSize: 19 }}>كمّل بياناتك عشان تقدر تقدّم</h2>
        <p style={{ color: "#4A5568", fontSize: 13.5, marginBottom: 16 }}>
          صاحب العمل محتاج يقدر يتواصل معاك — كمّل البيانات الناقصة دي وهنكمّل تقديمك على طول.
        </p>

        <form onSubmit={handleSubmit}>
          {!contact.fullName && (
            <div style={{ marginBottom: 12 }}>
              <label htmlFor="apply-full-name" style={labelStyle}>الاسم بالكامل</label>
              <input id="apply-full-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="اسمك الكامل" style={inputStyle} />
            </div>
          )}
          {!contact.phone && (
            <div style={{ marginBottom: 12 }}>
              <label htmlFor="apply-phone" style={labelStyle}>رقم الموبايل</label>
              <input id="apply-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01012345678" style={inputStyle} />
            </div>
          )}

          {error && <div role="alert" style={{ color: "#B03A14", fontSize: 13, marginBottom: 12 }}>{error}</div>}

          <p style={{ margin: "0 0 12px", fontSize: 13, color: "#4A5568", lineHeight: 1.8 }}>
            لما تقدّم، الشركة دي هتشوف اسمك ورقمك وبيانات بروفايلك، وإيميلك وسيرتك الذاتية لو ضفتهم، علشان تتواصل معاك.
          </p>

          <button
            type="submit"
            disabled={saving}
            style={{
              width: "100%",
              padding: "12px",
              background: "#14213D",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              fontWeight: 700,
              cursor: saving ? "wait" : "pointer",
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? "جاري الحفظ..." : "كمّل التقديم"}
          </button>
        </form>
      </div>
    </div>
  );
}
