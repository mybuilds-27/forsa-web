// بعد "تسجيل الخروج" من RoleMismatchNotice: جوجل ممكن يدخّل المستخدم بنفس الحساب تاني من غير ما يسأله، فالدخول الجاي
// بجوجل لازم يعرض اختيار الحساب. sessionStorage عشان العلامة تفضل موجودة بعد ريفريش، وتخص التاب ده بس.
const KEY = "elshoghl_google_pick_account";

export function requestGoogleAccountPicker() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // التخزين مقفول: الدخول بيكمّل زي العادي من غير اختيار حساب
  }
}

export function shouldPickGoogleAccount(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function clearGoogleAccountPicker() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // متجاهلينها
  }
}
