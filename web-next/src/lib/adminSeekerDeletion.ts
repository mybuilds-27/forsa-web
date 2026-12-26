import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

// wrappers لدوال حذف حساب باحث (functions/seekerDeletion.js) — محمية للأدمن على السيرفر. timeout أطول من الافتراضي (70 ثانية)
// لأن الحذف بيمر على كل بيانات الحساب وملفاته.
const DELETE_TIMEOUT_MS = 540_000;

export type SeekerSearchResult = { uid: string; name: string; createdAtMillis: number | null; applications: number };

export async function adminFindSeeker(search: string): Promise<SeekerSearchResult[]> {
  const res = await httpsCallable<{ search: string }, { results: SeekerSearchResult[] }>(functions, "adminFindSeeker")({ search });
  return res.data.results;
}

export type SeekerDeleteResult = { deleted: true; counts: Record<string, number> };

export async function adminDeleteSeeker(uid: string, confirmName: string): Promise<SeekerDeleteResult> {
  const call = httpsCallable<{ uid: string; confirmName: string }, SeekerDeleteResult>(functions, "adminDeleteSeeker", {
    timeout: DELETE_TIMEOUT_MS,
  });
  return (await call({ uid, confirmName })).data;
}

// نفس توحيد المسافات في السيرفر (cleanName): المتصفح بيعرض المسافات المتكررة كمسافة واحدة
export function sameConfirmName(typed: string, expected: string): boolean {
  return typed.replace(/\s+/g, " ").trim() === expected;
}
