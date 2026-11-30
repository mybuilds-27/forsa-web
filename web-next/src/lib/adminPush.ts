import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

// wrapper لـadminSendArticlePush (functions/index.js وfunctions/articlePush.js) — محمية للأدمن بس على السيرفر.
export type PushAudience = "seekers" | "employers" | "all";
export type PushMode = "test" | "count" | "send";

export type ArticlePushInput = { title: string; body: string; link: string; audience: PushAudience; mode: PushMode };

export type ArticlePushResult =
  | { mode: "test"; devices: number; success: number; failure: number }
  | { mode: "count"; users: number; devices: number }
  | { mode: "send"; users: number; devices: number; success: number; failure: number };

export const PUSH_TITLE_MAX = 60;
export const PUSH_BODY_MAX = 120;

export async function adminSendArticlePush(input: ArticlePushInput): Promise<ArticlePushResult> {
  // نفس مهلة الدالة على السيرفر (540 ثانية)، عشان الواجهة متقولش "فشل" والإرسال لسه شغال
  const call = httpsCallable<ArticlePushInput, ArticlePushResult>(functions, "adminSendArticlePush", { timeout: 540_000 });
  return (await call(input)).data;
}
