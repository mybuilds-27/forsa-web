// ═══ روابط الشركة: الموقع الإلكتروني وفيسبوك ولينكدإن وإنستجرام ═══
// المنطق هنا والتصدير في index.js، والاختبارات في functions/test/companyLinks.test.js (Web Risk فيها وهمي دايمًا).
//
// - company_links/{uid}: اللي الزوار يقدروا يقروه (روابط السوشيال، والموقع بعد موافقة الأدمن بس).
// - company_link_reviews/{uid}: الموقع اللي صاحب العمل بعته وحالته (pending / approved / rejected)، وعداد مرات الحفظ. قراءته
//   لصاحب العمل نفسه والأدمن بس. المجموعتين كتابتهم من السيرفر بس (firestore.rules).
// - أي رابط جديد أو متغيّر بيتفحص بـWeb Risk قبل الحفظ. لو الفحص نفسه فشل، الحفظ بيترفض كله والمنشور بيفضل زي ما هو.
// - موقع جديد أو متغيّر = pending، والقديم المعتمد بيختفي على طول. نفس الموقع من غير تغيير بيحتفظ بحالته.
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");

const MAX_LINK_LENGTH = 300;
const MAX_SAVES_PER_DAY = 20;
const WEB_RISK_TIMEOUT_MS = 5000;
const THREAT_TYPES = ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"];
const SOCIAL_FIELDS = ["facebookURL", "linkedinURL", "instagramURL"];
const FIELDS = ["websiteURL", ...SOCIAL_FIELDS];

// القواعد دي منسوخة في web-next/src/lib/companyLinks.ts (للرد السريع في الفورم، وللتأكد قبل العرض). أي تغيير هنا لازم يتعمل هناك.
const SOCIAL_DOMAINS = { facebookURL: ["facebook.com", "fb.com"], linkedinURL: ["linkedin.com"], instagramURL: ["instagram.com"] };
// روابط تحويل جوه نفس المواقع (بتودّي لأي موقع تاني)
const REDIRECT_HOSTS = ["l.facebook.com", "lm.facebook.com", "l.instagram.com"];
const REDIRECT_PATH = /^\/(l\.php|flx\/warn|redir|safety\/go|linkshim)(\/|$)/i;
const MESSAGING_DOMAINS = ["wa.me", "wa.link", "whatsapp.com", "t.me", "telegram.me", "telegram.dog"];
const SHORTENER_DOMAINS = [
  "bit.ly", "bitly.com", "j.mp", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "v.gd", "buff.ly", "cutt.ly", "rebrand.ly",
  "rb.gy", "shorturl.at", "t.ly", "tiny.cc", "lnkd.in", "fb.me", "s.id", "adf.ly", "bl.ink", "short.io", "soo.gd", "shorte.st", "ouo.io",
];

const LINK_MSG = {
  invalid: "الرابط غير صحيح. يرجى مراجعته.",
  tooLong: `يجب ألا يتجاوز الرابط ${MAX_LINK_LENGTH} حرف.`,
  websiteHttps: "يجب أن يبدأ رابط الموقع الإلكتروني بـ https://\u200E", // \u200E عشان "https://" متتقلبش في السطر العربي
  https: "يجب أن يبدأ الرابط بـ https://\u200E", // \u200E عشان "https://" متتقلبش في السطر العربي
  facebookURL: "يجب أن يكون الرابط لصفحة على facebook.com",
  linkedinURL: "يجب أن يكون الرابط لصفحة على linkedin.com",
  instagramURL: "يجب أن يكون الرابط لحساب على instagram.com",
  messaging: "لا يُسمح بروابط واتساب أو تيليجرام في هذا الحقل.",
  shortener: "لا يُسمح بالروابط المختصرة. يرجى إدخال الرابط الكامل للموقع.",
  unsafe: "لا يمكن حفظ هذا الرابط لأنه مصنّف كرابط غير آمن. يرجى مراجعة الرابط أو استخدام رابط آخر.",
};

const MSG = {
  signIn: "يرجى تسجيل الدخول أولًا.",
  noCompany: "يرجى استكمال بيانات الشركة أولًا.",
  banned: "لا يمكن تعديل روابط الشركة من هذا الحساب حاليًا.",
  badRequest: "تعذّر حفظ الروابط. حدّث الصفحة وحاول مرة أخرى.",
  checkFields: "يرجى مراجعة الروابط الموضّحة أدناه. لم يتم حفظ التغييرات.",
  riskUnavailable: "تعذّر التحقق من الروابط حاليًا. لم يتم حفظ التغييرات. يرجى المحاولة بعد قليل.",
  dailyLimit: `وصلتم إلى الحد اليومي لتعديل الروابط (${MAX_SAVES_PER_DAY} مرة). يرجى المحاولة غدًا.`,
  changed: "تغيّرت الروابط أثناء الحفظ. حدّث الصفحة وحاول مرة أخرى.",
  badUid: "معرّف الحساب غير صالح.",
  badDecision: "القرار يجب أن يكون approve أو reject.",
  notPending: "لا يوجد رابط بانتظار المراجعة لهذه الشركة، أو تغيّر الرابط بعد فتح القائمة. حدّث القائمة.",
  bannedCompany: "لا يمكن الموافقة على رابط لشركة محظورة.",
  unsafeReview: "لا يمكن الموافقة على هذا الرابط لأنه مصنّف كرابط غير آمن.",
  riskUnavailableReview: "تعذّر التحقق من الرابط حاليًا. لم تتم الموافقة. حاول مرة أخرى بعد قليل.",
};

const onDomain = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));

// بيرجّع { url } (فاضي = من غير رابط) أو { error }. لو مفيش :// بنضيف https://، وhttp:// المكتوبة صراحة مرفوضة.
function normalizeCompanyLink(field, raw) {
  const text = String(raw).trim();
  if (!text) return { url: "" };
  if (text.length > MAX_LINK_LENGTH) return { error: LINK_MSG.tooLong };
  if (/[\s\u0000-\u001f\\<>"']/.test(text)) return { error: LINK_MSG.invalid };
  const hasScheme = text.includes("://");
  if (hasScheme && !/^https:\/\//i.test(text)) return { error: field === "websiteURL" ? LINK_MSG.websiteHttps : LINK_MSG.https };
  let u;
  try {
    u = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return { error: LINK_MSG.invalid };
  }
  const host = u.hostname;
  if (u.protocol !== "https:" || u.username || u.password || u.port) return { error: LINK_MSG.invalid };
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host)) return { error: LINK_MSG.invalid };
  if (field === "websiteURL") {
    if (onDomain(host, MESSAGING_DOMAINS)) return { error: LINK_MSG.messaging };
    if (onDomain(host, SHORTENER_DOMAINS)) return { error: LINK_MSG.shortener };
  } else if (
    !onDomain(host, SOCIAL_DOMAINS[field]) || u.pathname === "/" || REDIRECT_HOSTS.includes(host) || REDIRECT_PATH.test(u.pathname)
  ) {
    return { error: LINK_MSG[field] };
  }
  if (u.href.length > MAX_LINK_LENGTH) return { error: LINK_MSG.tooLong };
  return { url: u.href };
}

// Web Risk Lookup (uris.search) بحساب الخدمة بتاع الدالة نفسها (getAccessToken)، من غير أي مفتاح. مهلة 5 ثواني للمحاولة، ومحاولة تانية
// واحدة. بيرجّع true لو الرابط خطر وfalse لو سليم، وبيرمي لو المحاولتين فشلوا. الرابط نفسه مبيتكتبش في اللوج.
function createWebRiskCheck({ getAccessToken, fetchImpl = (...args) => fetch(...args), logger, timeoutMs = WEB_RISK_TIMEOUT_MS }) {
  async function attempt(url) {
    const params = new URLSearchParams([...THREAT_TYPES.map((t) => ["threatTypes", t]), ["uri", url]]);
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("timeout"));
      }, timeoutMs);
    });
    const request = (async () => {
      const token = await getAccessToken();
      const res = await fetchImpl(`https://webrisk.googleapis.com/v1/uris:search?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad response");
      return !!body.threat;
    })();
    request.catch(() => {}); // لو المهلة سبقت، فشل الطلب بعدها مايطلعش كـunhandled rejection
    try {
      return await Promise.race([request, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }
  return async function isUnsafe(url) {
    try {
      return await attempt(url);
    } catch (first) {
      logger.warn(`webRisk: المحاولة الأولى فشلت (${first.message})`);
      try {
        return await attempt(url);
      } catch (second) {
        logger.error(`webRisk: المحاولة التانية فشلت (${second.message})`);
        throw second;
      }
    }
  };
}

const cairoDay = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const pickLinks = (data) => Object.fromEntries(FIELDS.map((f) => [f, typeof data?.[f] === "string" ? data[f] : ""]));
const withoutEmpty = (links) => Object.fromEntries(Object.entries(links).filter(([, v]) => v));

function createCompanyLinks({
  getDb,
  isUnsafe,
  assertAdminCaller,
  guardedAdminAction = (_name, fn) => fn(),
  logger,
  now = () => new Date(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
}) {
  const publicRef = (db, uid) => db.collection("company_links").doc(uid);
  const reviewRef = (db, uid) => db.collection("company_link_reviews").doc(uid);
  const employerRef = (db, uid) => db.collection("employers").doc(uid);

  function assertOwnCompany(snap) {
    if (!snap.exists) throw new HttpsError("failed-precondition", MSG.noCompany);
    if (snap.get("banned") === true) throw new HttpsError("permission-denied", MSG.banned);
  }

  // الحساب دايمًا request.auth.uid: مفيش أي uid بيتقبل من المتصفح، فمحدش يقدر يكتب روابط شركة غيره.
  async function submitCompanyLinks(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", MSG.signIn);
    const uid = request.auth.uid;
    const data = request.data || {};
    // الأربع حقول لازم يتبعتوا: حقل ناقص مايتفهمش كأنه مسح للرابط
    if (FIELDS.some((f) => typeof data[f] !== "string")) throw new HttpsError("invalid-argument", MSG.badRequest);
    const next = {};
    const fieldErrors = {};
    for (const f of FIELDS) {
      const { url, error } = normalizeCompanyLink(f, data[f]);
      if (error) fieldErrors[f] = error;
      else next[f] = url;
    }
    if (Object.keys(fieldErrors).length > 0) throw new HttpsError("invalid-argument", MSG.checkFields, { fieldErrors });

    const db = getDb();
    // اللي محفوظ دلوقتي: السوشيال من المستند العام، والموقع من مستند المراجعة (العام فيه المعتمد بس)
    const readCurrent = async (get) => {
      const [employer, pub, review] = [await get(employerRef(db, uid)), await get(publicRef(db, uid)), await get(reviewRef(db, uid))];
      assertOwnCompany(employer);
      return { review: review.data() || {}, links: { ...pickLinks(pub.data()), websiteURL: pickLinks(review.data()).websiteURL } };
    };
    const day = cairoDay(now());

    // العدد بيتحجز قبل الفحص، فمحدش يقدر يستهلك Web Risk بمحاولات مرفوضة. حفظ من غير أي تغيير مبيتحسبش.
    const before = await db.runTransaction(async (tx) => {
      const current = await readCurrent((ref) => tx.get(ref));
      if (FIELDS.every((f) => current.links[f] === next[f])) return { ...current, unchanged: true };
      const used = current.review.saveDay === day ? Number(current.review.saveCount) || 0 : 0;
      if (used >= MAX_SAVES_PER_DAY) throw new HttpsError("resource-exhausted", MSG.dailyLimit);
      tx.set(reviewRef(db, uid), { ...current.review, saveDay: day, saveCount: used + 1 });
      return current;
    });
    if (before.unchanged) return { links: before.links, websiteStatus: before.review.websiteStatus || null };

    const toCheck = FIELDS.filter((f) => next[f] && next[f] !== before.links[f]);
    let results;
    try {
      results = await Promise.all(toCheck.map((f) => isUnsafe(next[f])));
    } catch {
      throw new HttpsError("unavailable", MSG.riskUnavailable);
    }
    toCheck.forEach((f, i) => {
      if (results[i]) fieldErrors[f] = LINK_MSG.unsafe;
    });
    if (Object.keys(fieldErrors).length > 0) throw new HttpsError("invalid-argument", MSG.checkFields, { fieldErrors });

    const websiteStatus = await db.runTransaction(async (tx) => {
      const current = await readCurrent((ref) => tx.get(ref));
      // حفظ تاني خلص في النص: الفحص اتعمل بالمقارنة بالقديم، فمبنكملش عليه
      if (FIELDS.some((f) => current.links[f] !== before.links[f])) throw new HttpsError("aborted", MSG.changed);
      const kept = Object.fromEntries(Object.entries(current.review).filter(([k]) => !["websiteURL", "websiteStatus", "submittedAt", "reviewedAt"].includes(k)));
      let status = null;
      let website = {};
      if (next.websiteURL && next.websiteURL === current.links.websiteURL) {
        const { websiteURL, submittedAt = null, reviewedAt = null } = current.review;
        status = current.review.websiteStatus;
        website = { websiteURL, websiteStatus: status, submittedAt, reviewedAt };
      } else if (next.websiteURL) {
        status = "pending";
        website = { websiteURL: next.websiteURL, websiteStatus: status, submittedAt: serverTimestamp(), reviewedAt: null };
      }
      tx.set(reviewRef(db, uid), { ...kept, ...website });
      const visible = withoutEmpty({ ...next, websiteURL: status === "approved" ? next.websiteURL : "" });
      if (Object.keys(visible).length > 0) tx.set(publicRef(db, uid), visible);
      else tx.delete(publicRef(db, uid));
      return status;
    });
    return { links: next, websiteStatus };
  }

  // websiteURL = الرابط اللي الأدمن شافه في القايمة: القرار بيتنفذ عليه هو بس، ولو اتغيّر بعدها بيترفض.
  async function adminReviewCompanyWebsite(request) {
    assertAdminCaller(request);
    const { uid, websiteURL, decision } = request.data || {};
    if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new HttpsError("invalid-argument", MSG.badUid);
    if (decision !== "approve" && decision !== "reject") throw new HttpsError("invalid-argument", MSG.badDecision);
    if (typeof websiteURL !== "string" || !websiteURL) throw new HttpsError("invalid-argument", MSG.notPending);

    return guardedAdminAction("adminReviewCompanyWebsite", async () => {
      const db = getDb();
      const assertPending = (snap) => {
        if (snap.get("websiteStatus") !== "pending" || snap.get("websiteURL") !== websiteURL) throw new HttpsError("failed-precondition", MSG.notPending);
      };
      assertPending(await reviewRef(db, uid).get());
      const approve = decision === "approve";
      if (approve) {
        let unsafe;
        try {
          unsafe = normalizeCompanyLink("websiteURL", websiteURL).url !== websiteURL || (await isUnsafe(websiteURL));
        } catch {
          throw new HttpsError("unavailable", MSG.riskUnavailableReview);
        }
        if (unsafe) throw new HttpsError("failed-precondition", MSG.unsafeReview);
      }
      const status = approve ? "approved" : "rejected";
      await db.runTransaction(async (tx) => {
        const review = await tx.get(reviewRef(db, uid));
        const pub = await tx.get(publicRef(db, uid));
        const employer = await tx.get(employerRef(db, uid));
        assertPending(review);
        if (approve && (!employer.exists || employer.get("banned") === true)) throw new HttpsError("failed-precondition", MSG.bannedCompany);
        tx.set(reviewRef(db, uid), { ...review.data(), websiteStatus: status, reviewedAt: serverTimestamp() });
        if (approve) tx.set(publicRef(db, uid), { ...(pub.data() || {}), websiteURL });
      });
      logger.info(`adminReviewCompanyWebsite: ${status} لحساب ${uid} بواسطة ${request.auth.uid}`);
      return { status };
    });
  }

  // مسح كل روابط الشركة من صفحتها (زرار سطر بلاغ الشركة في /admin). الموقع المحفوظ بيبقى مرفوض، فنفس الرابط مبيرجعش بحفظ جديد،
  // وعداد الحفظ اليومي بيفضل. السوشيال ممكن تتحفظ تاني، وبتعدّي على Web Risk من الأول.
  async function adminClearCompanyLinks(request) {
    assertAdminCaller(request);
    const { uid } = request.data || {};
    if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new HttpsError("invalid-argument", MSG.badUid);

    return guardedAdminAction("adminClearCompanyLinks", async () => {
      const db = getDb();
      const result = await db.runTransaction(async (tx) => {
        const pub = await tx.get(publicRef(db, uid));
        const review = await tx.get(reviewRef(db, uid));
        const websiteRejected = review.exists && !!review.get("websiteURL");
        if (pub.exists) tx.delete(publicRef(db, uid));
        if (websiteRejected) tx.set(reviewRef(db, uid), { ...review.data(), websiteStatus: "rejected", reviewedAt: serverTimestamp() });
        return { linksRemoved: pub.exists, websiteRejected };
      });
      logger.info(`adminClearCompanyLinks: حساب ${uid} بواسطة ${request.auth.uid}`, result);
      return result;
    });
  }

  return { submitCompanyLinks, adminReviewCompanyWebsite, adminClearCompanyLinks };
}

// مسح حساب صاحب عمل (adminDeleteEmployer في index.js): المستندين، لو موجودين.
async function deleteCompanyLinks(db, uid) {
  await db.collection("company_links").doc(uid).delete();
  await db.collection("company_link_reviews").doc(uid).delete();
}

// لـonCompanyWebsitePending في index.js: موقع لسه داخل المراجعة (ماكانش pending قبل الكتابة دي، أو كان pending برابط تاني).
// عداد الحفظ وحفظ السوشيال بس بيكتبوا نفس المستند بنفس الموقع pending، فمش بيتحسبوا. before/after = بيانات المستند أو undefined.
function isNewPendingWebsite(before, after) {
  if (after?.websiteStatus !== "pending" || !after.websiteURL) return false;
  return before?.websiteStatus !== "pending" || before.websiteURL !== after.websiteURL;
}

module.exports = {
  createCompanyLinks,
  isNewPendingWebsite,
  createWebRiskCheck,
  deleteCompanyLinks,
  normalizeCompanyLink,
  MAX_SAVES_PER_DAY,
  COMPANY_LINK_MESSAGES: { ...LINK_MSG, ...MSG },
};
