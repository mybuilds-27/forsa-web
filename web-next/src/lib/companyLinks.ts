// روابط الشركة (الموقع الإلكتروني وفيسبوك ولينكدإن وإنستجرام): القواعد والنصوص بس، من غير Firebase (شوف companyLinksActions.ts).
// القواعد نسخة من functions/companyLinks.js: السيرفر هو اللي بيقرر، والنسخة دي للرد السريع في الفورم وللتأكد قبل عرض الرابط في
// صفحة الشركة. scripts/test-company-links.mjs بيتأكد إن النسختين متطابقتين.
export type CompanyLinkField = "websiteURL" | "facebookURL" | "linkedinURL" | "instagramURL";
export type CompanyLinks = Record<CompanyLinkField, string>;
export type WebsiteStatus = "pending" | "approved" | "rejected" | null;

export const COMPANY_LINK_FIELDS: { field: CompanyLinkField; label: string; publicLabel: string; placeholder: string }[] = [
  { field: "websiteURL", label: "الموقع الإلكتروني", publicLabel: "الموقع الإلكتروني", placeholder: "https://example.com" },
  { field: "facebookURL", label: "صفحة فيسبوك", publicLabel: "فيسبوك", placeholder: "https://www.facebook.com/company" },
  { field: "linkedinURL", label: "صفحة لينكدإن", publicLabel: "لينكدإن", placeholder: "https://www.linkedin.com/company/name" },
  { field: "instagramURL", label: "حساب إنستجرام", publicLabel: "إنستجرام", placeholder: "https://www.instagram.com/company" },
];
export const EMPTY_COMPANY_LINKS: CompanyLinks = { websiteURL: "", facebookURL: "", linkedinURL: "", instagramURL: "" };

const MAX_LINK_LENGTH = 300;
const SOCIAL_DOMAINS: Partial<Record<CompanyLinkField, string[]>> = {
  facebookURL: ["facebook.com", "fb.com"],
  linkedinURL: ["linkedin.com"],
  instagramURL: ["instagram.com"],
};
const REDIRECT_HOSTS = ["l.facebook.com", "lm.facebook.com", "l.instagram.com"];
const REDIRECT_PATH = /^\/(l\.php|flx\/warn|redir|safety\/go|linkshim)(\/|$)/i;
const MESSAGING_DOMAINS = ["wa.me", "wa.link", "whatsapp.com", "t.me", "telegram.me", "telegram.dog"];
const SHORTENER_DOMAINS = [
  "bit.ly", "bitly.com", "j.mp", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "v.gd", "buff.ly", "cutt.ly", "rebrand.ly",
  "rb.gy", "shorturl.at", "t.ly", "tiny.cc", "lnkd.in", "fb.me", "s.id", "adf.ly", "bl.ink", "short.io", "soo.gd", "shorte.st", "ouo.io",
];

const MSG = {
  invalid: "الرابط غير صحيح. يرجى مراجعته.",
  tooLong: `يجب ألا يتجاوز الرابط ${MAX_LINK_LENGTH} حرف.`,
  websiteHttps: "يجب أن يبدأ رابط الموقع الإلكتروني بـ https://\u200E", // \u200E عشان "https://" متتقلبش في السطر العربي
  https: "يجب أن يبدأ الرابط بـ https://\u200E", // \u200E عشان "https://" متتقلبش في السطر العربي
  websiteURL: "",
  facebookURL: "يجب أن يكون الرابط لصفحة على facebook.com",
  linkedinURL: "يجب أن يكون الرابط لصفحة على linkedin.com",
  instagramURL: "يجب أن يكون الرابط لحساب على instagram.com",
  messaging: "لا يُسمح بروابط واتساب أو تيليجرام في هذا الحقل.",
  shortener: "لا يُسمح بالروابط المختصرة. يرجى إدخال الرابط الكامل للموقع.",
};

const onDomain = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

export type NormalizedLink = { url: string; error?: undefined } | { url?: undefined; error: string };

export function normalizeCompanyLink(field: CompanyLinkField, raw: string): NormalizedLink {
  const text = raw.trim();
  if (!text) return { url: "" };
  if (text.length > MAX_LINK_LENGTH) return { error: MSG.tooLong };
  if (/[\s\u0000-\u001f\\<>"']/.test(text)) return { error: MSG.invalid };
  const hasScheme = text.includes("://");
  if (hasScheme && !/^https:\/\//i.test(text)) return { error: field === "websiteURL" ? MSG.websiteHttps : MSG.https };
  let u: URL;
  try {
    u = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return { error: MSG.invalid };
  }
  const host = u.hostname;
  if (u.protocol !== "https:" || u.username || u.password || u.port) return { error: MSG.invalid };
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host)) return { error: MSG.invalid };
  const social = SOCIAL_DOMAINS[field];
  if (!social) {
    if (onDomain(host, MESSAGING_DOMAINS)) return { error: MSG.messaging };
    if (onDomain(host, SHORTENER_DOMAINS)) return { error: MSG.shortener };
  } else if (!onDomain(host, social) || u.pathname === "/" || REDIRECT_HOSTS.includes(host) || REDIRECT_PATH.test(u.pathname)) {
    return { error: MSG[field] };
  }
  if (u.href.length > MAX_LINK_LENGTH) return { error: MSG.tooLong };
  return { url: u.href };
}

// روابط صفحة الشركة العامة: أي قيمة مش بنفس الشكل اللي السيرفر بيحفظه بالظبط مبتتعرضش
export function publicCompanyLinks(data: Record<string, unknown> | undefined): { field: CompanyLinkField; label: string; url: string }[] {
  return COMPANY_LINK_FIELDS.flatMap(({ field, publicLabel }) => {
    const url = data?.[field];
    if (typeof url !== "string" || !url || normalizeCompanyLink(field, url).url !== url) return [];
    return [{ field, label: publicLabel, url }];
  });
}
