"use client";

import { useState } from "react";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import type { AccountType } from "@/lib/accountType";
import { friendlyErrorMessage } from "@/lib/errorMessages";
import { requestGoogleAccountPicker } from "@/lib/googleAccountPicker";
import { removePushTokenOnSignOut } from "@/lib/pushNotifications";

const TEXT: Record<AccountType, { message: string; continueLabel: string }> = {
  job_seeker: {
    message:
      "هذا الحساب مسجّل كباحث عن عمل. لإنشاء حساب صاحب عمل، سجّل الخروج ثم سجّل ببريد إلكتروني أو رقم هاتف آخر.",
    continueLabel: "متابعة كباحث عن عمل",
  },
  employer: {
    message:
      "هذا الحساب مسجّل كصاحب عمل. لإنشاء حساب باحث عن عمل، سجّل الخروج ثم سجّل ببريد إلكتروني أو رقم هاتف آخر.",
    continueLabel: "متابعة إلى حساب الشركة",
  },
};

type Props = {
  // نوع الحساب المحفوظ (مش اللي المستخدم اختاره)
  accountType: AccountType;
  onContinue: () => void;
  onSignedOut: () => void;
};

// بتظهر في /register بدل التوجيه الصامت، لما المستخدم يختار نوع حساب ويدخل بحساب نوعه المحفوظ مختلف. نوع الحساب نفسه
// مبيتغيّرش.
export default function RoleMismatchNotice({ accountType, onContinue, onSignedOut }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { message, continueLabel } = TEXT[accountType];

  async function handleSignOut() {
    setBusy(true);
    setError("");
    try {
      // نفس خطوات "خروج" في Navbar.tsx
      if (auth.currentUser) await removePushTokenOnSignOut(auth.currentUser.uid);
      await signOut(auth);
      requestGoogleAccountPicker();
      onSignedOut();
    } catch (err) {
      console.error("[RoleMismatchNotice] فشل تسجيل الخروج", err);
      setError(friendlyErrorMessage(err, "employer"));
      setBusy(false);
    }
  }

  return (
    <div dir="rtl" style={boxStyle}>
      <p role="alert" style={{ margin: "0 0 20px", fontSize: 16, color: "#14213D", lineHeight: 1.9 }}>
        {message}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
        <button type="button" onClick={onContinue} disabled={busy} style={primaryStyle}>
          {continueLabel}
        </button>
        <button type="button" onClick={handleSignOut} disabled={busy} style={ghostStyle}>
          {busy ? "جارٍ تسجيل الخروج..." : "تسجيل الخروج"}
        </button>
      </div>
      {error && <p role="alert" style={{ margin: "12px 0 0", fontSize: 14, color: "#B42318" }}>{error}</p>}
    </div>
  );
}

// نفس مقاسات AccountTypeGate.tsx
const boxStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  maxWidth: 560,
  margin: "0 auto",
  padding: "60px 20px",
  textAlign: "center",
};
const primaryStyle: React.CSSProperties = {
  padding: "12px 24px",
  background: "#14213D",
  color: "#fff",
  border: "1px solid #14213D",
  borderRadius: 8,
  fontWeight: 700,
  fontSize: 15,
  fontFamily: "inherit",
  cursor: "pointer",
};
const ghostStyle: React.CSSProperties = { ...primaryStyle, background: "transparent", color: "#14213D" };
