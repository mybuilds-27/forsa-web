import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { completeSignIn, firestoreSignInIo, isAccountType, type AccountType } from "@/lib/accountType";

// حساب واحد = نوع واحد. /employer و/seeker بينادوا checkSetupAccess بس لما بروفايل الصفحة نفسها مش موجود، يعني قبل
// فورم الإنشاء: أي حساب عنده البروفايل بالفعل بيدخل زي ما هو مهما كان userType.
export type SetupAccess = "allowed" | "choose-type" | "wrong-type";

// نفس القايمة المستخدمة في Navbar.tsx وRegisterForm.tsx
export const ADMIN_EMAILS = ["elshoghl27@gmail.com", "mohamedzakaria2727@gmail.com"];

// الأدمن مستثنى: completeSignIn مبتكتبش users/{uid} ليه، فشاشة الاختيار كانت هتفضل تظهر له.
// فشل القراءة بيترمي للمستدعي (مش null زي readStoredAccountType) عشان مشكلة شبكة متظهرش كأن الحساب من غير نوع.
export async function checkSetupAccess(side: AccountType): Promise<SetupAccess> {
  const user = auth.currentUser;
  if (!user || ADMIN_EMAILS.includes(user.email || "")) return "allowed";
  const snap = await getDoc(doc(db, "users", user.uid));
  const type = snap.exists() ? snap.data().userType : null;
  if (!isAccountType(type)) return "choose-type";
  return type === side ? "allowed" : "wrong-type";
}

// اختيار صريح من المستخدم، بنفس مسار التسجيل (completeSignIn): بيعمل users/{uid} لو مش موجود، أو بيكتب النوع لو ناقص.
// docExists بترجّع false عشان الاختيار هو اللي يتكتب، مش نوع مستنتج من بروفايل تاني. لو النوع اتحدد فعلًا (من تاب تاني
// مثلًا) مبيتغيّرش، والنوع المحفوظ هو اللي بيرجع.
export async function chooseAccountType(role: AccountType): Promise<AccountType> {
  const user = auth.currentUser;
  if (!user) throw new Error("not signed in");
  // نفس شرط التسجيل بالإيميل: حساب إيميل/باسورد بس (مش جوجل ولا تليفون) وإيميله لسه مش مؤكد
  const emailOnly = user.providerData.length > 0 && user.providerData.every((p) => p.providerId === "password");
  const result = await completeSignIn({
    user,
    selectedRole: role,
    adminEmails: ADMIN_EMAILS,
    requiresEmailVerification: emailOnly && !user.emailVerified,
    io: { ...firestoreSignInIo, docExists: async () => false },
  });
  return result.admin ? role : result.role;
}
