import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

// نوع الحساب في users/{uid}.userType. القاعدة: تسجيل الدخول لحساب موجود عمره ما يغيّر النوع ده —
// مستند users/{uid} الجديد بس (أو مستند موجود من غير نوع صالح) هو اللي بياخد نوع، والنوع ده
// بيتستنتج من مستندات الحساب الفعلية قبل ما نعتمد على الدور اللي جاي من الفورم (شوف completeSignIn).
export type AccountType = "employer" | "job_seeker";

export function isAccountType(value: unknown): value is AccountType {
  return value === "employer" || value === "job_seeker";
}

// النوع المحفوظ في users/{uid}.userType، أو null لو المستند مش موجود أو النوع ناقص/مش صالح أو القراءة فشلت.
export async function readStoredAccountType(uid: string): Promise<AccountType | null> {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    const value = snap.exists() ? snap.data().userType : null;
    return isAccountType(value) ? value : null;
  } catch {
    return null;
  }
}

async function firestoreDocExists(collectionName: string, uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db, collectionName, uid));
  return snap.exists();
}

// employers/{uid} موجود → صاحب عمل، وإلا job_seekers/{uid} موجود → باحث، وإلا fallback (الدور اللي في
// الفورم). أي قراءة فاشلة بتتعامل كـ"مش موجود". docExists قابلة للاستبدال في الاختبارات بس.
export async function inferAccountType(
  uid: string,
  fallback: AccountType,
  docExists: (collectionName: string, uid: string) => Promise<boolean> = firestoreDocExists
): Promise<AccountType> {
  const safeExists = async (collectionName: string) => {
    try {
      return await docExists(collectionName, uid);
    } catch {
      return false;
    }
  };
  if (await safeExists("employers")) return "employer";
  if (await safeExists("job_seekers")) return "job_seeker";
  return fallback;
}

export type SignInUser = {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  photoURL: string | null;
};

// كل القراءة والكتابة اللي completeSignIn بتعملها — الافتراضي Firestore، والاختبارات بتبعت نسخة وهمية.
export type SignInIo = {
  readUserDoc: (uid: string) => Promise<{ exists: boolean; data: Record<string, unknown> }>;
  createUserDoc: (uid: string, data: Record<string, unknown>) => Promise<void>;
  updateUserDoc: (uid: string, data: Record<string, unknown>) => Promise<void>;
  docExists: (collectionName: string, uid: string) => Promise<boolean>;
  timestamp: () => unknown;
};

export const firestoreSignInIo: SignInIo = {
  readUserDoc: async (uid) => {
    const snap = await getDoc(doc(db, "users", uid));
    return { exists: snap.exists(), data: snap.exists() ? snap.data() : {} };
  },
  createUserDoc: (uid, data) => setDoc(doc(db, "users", uid), data),
  updateUserDoc: (uid, data) => updateDoc(doc(db, "users", uid), data),
  docExists: firestoreDocExists,
  timestamp: () => serverTimestamp(),
};

export type SignInResult = { admin: true } | { admin: false; role: AccountType };

// بعد أي تسجيل دخول/إنشاء حساب ناجح (RegisterForm.routeAfterAuth):
// - أدمن: مفيش أي قراءة ولا كتابة.
// - users/{uid} مش موجود: بيتعمل بنفس الحقول القديمة بالظبط، بنوع مستنتج (inferAccountType) بدل الدور اللي في الفورم.
// - موجود بنوع صالح: النوع مبيتغيّرش خالص (lastLogin بس)، والدور اللي بيرجع هو النوع المحفوظ.
// - موجود من غير نوع صالح: بيتكتب النوع المستنتج (الحالة الوحيدة اللي userType بيتكتب فيها على مستند موجود) + lastLogin.
// حساب نوعه المحفوظ job_seeker ومعاه employers/{uid} مبيتصلّحش هنا تلقائيًا — بيفضل زي ما هو.
export async function completeSignIn({
  user,
  selectedRole,
  adminEmails,
  displayNameOverride,
  requiresEmailVerification,
  io = firestoreSignInIo,
}: {
  user: SignInUser;
  selectedRole: AccountType;
  adminEmails: string[];
  displayNameOverride?: string;
  requiresEmailVerification?: boolean;
  io?: SignInIo;
}): Promise<SignInResult> {
  if (adminEmails.includes(user.email || "")) return { admin: true };

  const snap = await io.readUserDoc(user.uid);

  if (!snap.exists) {
    const role = await inferAccountType(user.uid, selectedRole, io.docExists);
    await io.createUserDoc(user.uid, {
      email: user.email,
      phoneNumber: user.phoneNumber,
      displayName: displayNameOverride || user.displayName,
      photoURL: user.photoURL,
      userType: role,
      createdAt: io.timestamp(),
      lastLogin: io.timestamp(),
      ...(requiresEmailVerification ? { requiresEmailVerification: true } : {}),
    });
    return { admin: false, role };
  }

  const stored = snap.data.userType;
  if (isAccountType(stored)) {
    await io.updateUserDoc(user.uid, { lastLogin: io.timestamp() });
    return { admin: false, role: stored };
  }

  const role = await inferAccountType(user.uid, selectedRole, io.docExists);
  await io.updateUserDoc(user.uid, { userType: role, lastLogin: io.timestamp() });
  return { admin: false, role };
}
