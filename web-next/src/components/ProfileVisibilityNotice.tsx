import Link from "next/link";

// تنبيه ظهور البروفايل لأصحاب العمل: نفس النص في QuickSignupForm.tsx وApplyDetailsModal.tsx
export default function ProfileVisibilityNotice() {
  return (
    <p style={{ margin: 0, fontSize: 13, color: "#4A5568", lineHeight: 1.8 }}>
      بروفايلك هيظهر لأصحاب العمل المسجلين على الموقع علشان يلاقوك. رقمك وإيميلك مش بيظهروا غير للشركة اللي تقدّم عندها أو اللي على الباقة المدفوعة، وتقدر تخفي بروفايلك في أي وقت من تبويب الخصوصية في حسابك.{" "}
      <Link href="/privacy" target="_blank" style={{ color: "#14213D", textDecoration: "underline" }}>سياسة الخصوصية</Link>
    </p>
  );
}
