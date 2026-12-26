import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

// wrapper لأداة نقل الراتب المخفي المؤقتة (functions/privateSalary.js) — محمية للأدمن على السيرفر، والرد أعداد بس.
// بيتمسح مع PrivateSalaryAdminSection.tsx بعد ما النقل يخلص.
export type PrivateSalaryRequest = { mode: "dry" | "apply" | "verify" } | { mode: "rollback"; apply: boolean };

export type PrivateSalaryResult = {
  mode: PrivateSalaryRequest["mode"];
  applied: boolean;
  checked: number;
  toMove?: number;
  alreadyDone?: number;
  nothing?: number;
  remaining?: number;
  toRestore?: number;
};

export async function adminMigratePrivateSalary(request: PrivateSalaryRequest): Promise<PrivateSalaryResult> {
  // نفس timeoutSeconds في الدالة (الافتراضي في المتصفح 70 ثانية)
  const call = httpsCallable<PrivateSalaryRequest, PrivateSalaryResult>(functions, "adminMigratePrivateSalary", { timeout: 540_000 });
  return (await call(request)).data;
}
