"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import type { AccountType } from "@/lib/accountType";
import { chooseAccountType } from "@/lib/accountTypeGuard";
import { friendlyErrorMessage } from "@/lib/errorMessages";
import { removePushTokenOnSignOut } from "@/lib/pushNotifications";

type Props = {
  // الصفحة اللي المستخدم فاتحها
  side: AccountType;
  access: "choose-type" | "wrong-type";
  // النوع اتحدد وطلع نفس نوع الصفحة: الصفحة تعيد التحميل وتعرض فورم الإنشاء
  onResolved: () => void | Promise<void>;
  // بيتنادى قبل signOut عشان الصفحة متوجّهش للرئيسية لما الجلسة تنتهي (التوجيه هنا لصفحة التسجيل)
  onLeaving: () => void;
};

// بتظهر بدل فورم إنشاء البروفايل في /employer و/seeker (شوف lib/accountTypeGuard.ts)
export default function AccountTypeGate({ side, access, onResolved, onLeaving }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleChoose(role: AccountType) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await chooseAccountType(role);
      if (saved === side) {
        await onResolved();
        setBusy(false);
      } else {
        router.push(saved === "employer" ? "/employer" : "/seeker");
      }
    } catch (err) {
      console.error("[AccountTypeGate] فشل حفظ نوع الحساب", err);
      setError(friendlyErrorMessage(err, side === "employer" ? "employer" : "seeker"));
      setBusy(false);
    }
  }

  async function handleSwitchAccount() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      // نفس خطوات "خروج" في Navbar.tsx
      if (auth.currentUser) await removePushTokenOnSignOut(auth.currentUser.uid);
      onLeaving();
      await signOut(auth);
      router.push(side === "employer" ? "/register?role=employer" : "/register?role=job_seeker");
    } catch (err) {
      console.error("[AccountTypeGate] فشل تسجيل الخروج", err);
      setError(friendlyErrorMessage(err, side === "employer" ? "employer" : "seeker"));
      setBusy(false);
    }
  }

  const errorLine = error && <p role="alert" style={{ margin: "12px 0 0", fontSize: 14, color: "#B42318" }}>{error}</p>;

  if (access === "choose-type") {
    return (
      <div dir="rtl" style={boxStyle}>
        <h1 style={titleStyle}>هتستخدم الحساب ده كباحث عن عمل ولا كصاحب عمل؟</h1>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" onClick={() => handleChoose("job_seeker")} disabled={busy} style={buttonStyle}>باحث عن عمل</button>
          <button type="button" onClick={() => handleChoose("employer")} disabled={busy} style={buttonStyle}>صاحب عمل</button>
        </div>
        <p style={{ margin: "16px 0 0", fontSize: 14, color: "#4A5568" }}>الاختيار ده مش هيتغير بعد كده.</p>
        {errorLine}
      </div>
    );
  }

  return (
    <div dir="rtl" style={boxStyle}>
      <p style={{ margin: "0 0 20px", fontSize: 16, color: "#14213D", lineHeight: 1.9 }}>
        {side === "employer"
          ? "هذا الحساب مسجّل كحساب باحث عن عمل، ولا يمكن استخدامه لنشر الوظائف. لنشر وظيفة، يرجى إنشاء حساب صاحب عمل باستخدام بريد إلكتروني أو رقم هاتف مختلف."
          : "الحساب ده متسجل كصاحب عمل. لو عايز تدور على شغل، اعمل حساب باحث عن عمل بإيميل أو رقم تاني."}
      </p>
      <button type="button" onClick={handleSwitchAccount} disabled={busy} style={buttonStyle}>
        {side === "employer" ? "تسجيل الخروج وإنشاء حساب صاحب عمل" : "اخرج واعمل حساب باحث"}
      </button>
      {errorLine}
    </div>
  );
}

const boxStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  maxWidth: 560,
  margin: "0 auto",
  padding: "60px 20px",
  textAlign: "center",
};
const titleStyle: React.CSSProperties = { margin: "0 0 20px", fontSize: 21, fontWeight: 800, color: "#14213D", lineHeight: 1.6 };
const buttonStyle: React.CSSProperties = {
  padding: "12px 24px",
  background: "#14213D",
  color: "#fff",
  border: "none",
  borderRadius: 8,
  fontWeight: 700,
  fontSize: 15,
  cursor: "pointer",
};
