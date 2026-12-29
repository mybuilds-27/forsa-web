import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";
import type { CompanyLinkField, CompanyLinks, WebsiteStatus } from "@/lib/companyLinks";

// submitCompanyLinks وadminReviewCompanyWebsite وadminClearCompanyLinks في functions/companyLinks.js: فحص الحساب والأدمن على السيرفر
export type SubmitCompanyLinksResult = { links: CompanyLinks; websiteStatus: WebsiteStatus };

export async function submitCompanyLinks(links: CompanyLinks): Promise<SubmitCompanyLinksResult> {
  const res = await httpsCallable<CompanyLinks, SubmitCompanyLinksResult>(functions, "submitCompanyLinks")(links);
  return res.data;
}

// رسائل السيرفر عربي وبتتعرض زي ما هي. أي رسالة تانية (شبكة أو خطأ داخلي بالإنجليزي) = الرسالة العامة.
export function companyLinksError(err: unknown): { message: string; fieldErrors: Partial<Record<CompanyLinkField, string>> } {
  const message = err instanceof Error && /[\u0600-\u06FF]/.test(err.message) ? err.message : "تعذّر حفظ الروابط. يرجى المحاولة مرة أخرى.";
  const details = (err as { details?: { fieldErrors?: Partial<Record<CompanyLinkField, string>> } } | null)?.details;
  return { message, fieldErrors: details?.fieldErrors || {} };
}

export async function adminReviewCompanyWebsite(uid: string, websiteURL: string, decision: "approve" | "reject"): Promise<void> {
  await httpsCallable<{ uid: string; websiteURL: string; decision: "approve" | "reject" }, { status: string }>(
    functions,
    "adminReviewCompanyWebsite"
  )({ uid, websiteURL, decision });
}

export type ClearCompanyLinksResult = { linksRemoved: boolean; websiteRejected: boolean };

export async function adminClearCompanyLinks(uid: string): Promise<ClearCompanyLinksResult> {
  const res = await httpsCallable<{ uid: string }, ClearCompanyLinksResult>(functions, "adminClearCompanyLinks")({ uid });
  return res.data;
}
