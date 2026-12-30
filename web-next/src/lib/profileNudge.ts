// تنبيه اكتمال البروفايل بعد التقديم على وظيفة بنجاح — منطق منع الإزعاج المتكرر بس
// (حساب النسبة نفسه في profileCompletion.ts، مش هنا). مفتاح localStorage واحد مشترك بين
// كل نقط التقديم (ApplyButton.tsx وJobsTab.tsx) عشان قفل الرسالة من مكان يمنعها من التاني
// كمان في نفس اليوم.
import type { DocumentData } from "firebase/firestore";
import { missingApplyDetails, type ApplyDetailKey } from "@/lib/applyProfile";
import { calculateProfileCompletion } from "@/lib/profileCompletion";

const STORAGE_KEY = "elshoghl_profile_nudge_dismissed_date";

// أقل نسبة اكتمال بتخلي التنبيه يظهر خالص — 80% فيما فوق يبقى البروفايل كويس بما يكفي.
const NUDGE_THRESHOLD = 80;

function nudgeSeenToday(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === new Date().toDateString();
  } catch {
    // localStorage ممكن يكون مش متاح (وضع تصفح خاص) — نتعامل معاها كأنها لسه ما اتقفلتش
    return false;
  }
}

export type PostApplyPromptState =
  | { type: "details"; missing: ApplyDetailKey[]; alreadyShared: boolean }
  | { type: "nudge"; percent: number };

// اللي يظهر بعد تقديم ناجح: المحافظة أو المسمى أو التخصص أو سنين الخبرة ناقصين → فورم صغير بيهم بدل تنبيه الاكتمال.
// الأربعة موجودين → تنبيه الاكتمال زي ما هو (تحت 80% بس). الاتنين مرة واحدة في اليوم بحد أقصى.
export function postApplyPrompt(profile: DocumentData): PostApplyPromptState | null {
  if (nudgeSeenToday()) return null;
  const missing = missingApplyDetails(profile);
  if (missing.length > 0) return { type: "details", missing, alreadyShared: profile.consentToShare === true };
  const percent = calculateProfileCompletion(profile);
  return percent < NUDGE_THRESHOLD ? { type: "nudge", percent } : null;
}

// بتتنادى لما المستخدم يقفل الرسالة (X/"لاحقًا") أو يدوس "كمّل بروفايلك" — الاتنين بيعتبروا
// "شافها وتعامل معاها" لغرض منع التكرار.
export function markProfileNudgeSeenToday(): void {
  try {
    localStorage.setItem(STORAGE_KEY, new Date().toDateString());
  } catch {
    // متجاهلينها زي أي فشل تاني في localStorage
  }
}
