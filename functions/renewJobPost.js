// ═══ renewJobPost: تجديد وظيفة منتهية أو قربت تنتهي (من 3 أيام قبل expiresAt، وأي وقت بعده) ═══
// المنطق هنا والتصدير في index.js — نفس نمط submitJobPost.js، والاختبارات في functions/test/renewJobPost.test.js.
//
// - التجديد بيتحسب وظيفة واحدة في companies/{key}/job_usage/{YYYY-MM} (نفس عداد submitJobPost ونفس طريقة تحديد
//   الشركة والحد والـseed). مسح أو إيقاف الوظيفة بعدها مبيرجّعش العدد.
// - الحد هنا مطبّق فعليًا من أول يوم، ومش مربوط بـSUBMIT_JOB_ENFORCE (ده للنشر بس). الرفض بيتسجل في نفس سطر اللوج
//   بتاع submitJobPost ومعاه action: "renew".
// - المدة والتمييز من الباقة السارية لصاحب الوظيفة وقت التجديد. createdAt مبيتغيرش.
// - الأدمن (إيميل متأكد) يقدر يجدد أي وظيفة، ومستثنى من الحد والعداد زي submitJobPost. الحظر بيتطبق عليه برضه.
// - expiresAt مبيتغيرش من المتصفح: قاعدة update في firestore.rules بتمنع صاحب الوظيفة من تغييره.
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const {
  resolveCompany,
  companyMonthlyLimit,
  countMonthJobs,
  cairoMonthKey,
  hashKey,
  isActivePremium,
  FREE_ACTIVE_DAYS,
  PREMIUM_ACTIVE_DAYS,
} = require("./submitJobPost");

// نفس RENEW_WINDOW_DAYS في web-next/src/lib/jobPostActions.ts. لو اتغيّر هنا لازم يتغيّر هناك.
const RENEW_WINDOW_DAYS = 3;
const DAY_MS = 86400000;

const MSG_NOT_FOUND = "الوظيفة غير موجودة.";
const MSG_NOT_OWNER = "لا يمكنكم تجديد هذه الوظيفة.";
const MSG_BANNED = "لا يمكن تجديد الوظائف من هذا الحساب حاليًا.";
const MSG_NO_EXPIRY = "لا يمكن تجديد هذه الوظيفة لأنها بلا تاريخ انتهاء.";
const MSG_LIMIT = "وصلتم للحد الشهري للوظائف في باقتكم. يمكنكم التجديد بداية الشهر القادم أو الترقية للباقة المدفوعة.";

function cairoDateAr(ms) {
  return new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", year: "numeric" }).format(new Date(ms));
}

function createRenewJobPost({
  getDb,
  startOfCairoMonth,
  adminEmails,
  logger,
  now = () => new Date(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
}) {
  return async function renewJobPost(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يرجى تسجيل الدخول أولًا.");
    const uid = request.auth.uid;
    const jobId = request.data?.jobId;
    if (typeof jobId !== "string" || !jobId || jobId.includes("/")) throw new HttpsError("invalid-argument", MSG_NOT_FOUND);
    const isAdmin = adminEmails.includes(request.auth.token?.email || "") && request.auth.token?.email_verified === true;

    const db = getDb();
    const jobRef = db.collection("job_posts").doc(jobId);
    const nowDate = now();
    const nowMs = nowDate.getTime();

    // كل شروط الوظيفة نفسها. بتتنادى قبل الـtransaction (رفض بدري من غير باقي القراءات) وجواها تاني على النسخة
    // المقروءة في الـtransaction، فضغطتين ورا بعض مبيجددوش مرتين: التانية بتلاقي expiresAt الجديد بعيد.
    function assertRenewable(snap) {
      if (!snap.exists) throw new HttpsError("not-found", MSG_NOT_FOUND);
      const job = snap.data();
      if (job.employerId !== uid && !isAdmin) throw new HttpsError("permission-denied", MSG_NOT_OWNER);
      if (job.deactivatedByBan === true) throw new HttpsError("permission-denied", MSG_BANNED);
      if (!job.expiresAt || typeof job.expiresAt.toMillis !== "function") throw new HttpsError("failed-precondition", MSG_NO_EXPIRY);
      const renewableAt = job.expiresAt.toMillis() - RENEW_WINDOW_DAYS * DAY_MS;
      if (nowMs < renewableAt) {
        throw new HttpsError("failed-precondition", `يمكنكم تجديد هذه الوظيفة بدءًا من ${cairoDateAr(renewableAt)}.`, {
          reason: "too_early",
          renewableAtMillis: renewableAt,
        });
      }
      return job;
    }

    const ownerId = assertRenewable(await jobRef.get()).employerId;

    const employerSnap = await db.collection("employers").doc(ownerId).get();
    const employer = employerSnap.exists ? employerSnap.data() : {};
    const company = await resolveCompany(db, ownerId);
    if (employer.banned === true || company.company?.banned === true) throw new HttpsError("permission-denied", MSG_BANNED);

    const isPremium = isActivePremium(employer, nowMs);
    const expiry = new Date(nowMs);
    expiry.setDate(expiry.getDate() + (isPremium ? PREMIUM_ACTIVE_DAYS : FREE_ACTIVE_DAYS));

    const month = cairoMonthKey(startOfCairoMonth, nowDate);
    const usageRef = db.collection("companies").doc(company.companyKey).collection("job_usage").doc(month);
    let limit = null;
    let seed = null;
    if (!isAdmin) {
      limit = await companyMonthlyLimit(db, company, nowMs);
      if (!(await usageRef.get()).exists) {
        seed = await countMonthJobs(db, company.members, Timestamp.fromDate(startOfCairoMonth(nowDate)));
      }
    }

    const result = await db.runTransaction(async (tx) => {
      const [jobSnap, usage] = await Promise.all([tx.get(jobRef), isAdmin ? null : tx.get(usageRef)]);
      const job = assertRenewable(jobSnap);
      if (!isAdmin) {
        const count = usage.exists ? Number(usage.get("count")) || 0 : seed ?? 0;
        if (count >= limit) return { blocked: true, count };
        tx.set(usageRef, { count: count + 1, month, lastJobId: jobId, updatedAt: serverTimestamp() });
      }
      // تمييز الأدمن اليدوي بيفضل طول عمر الوظيفة بس (نفس قاعدة toggleJobActive في jobPostActions.ts): وظيفة لسه
      // سارية بتحتفظ بيه، والمنتهية بترجع لتمييز الباقة.
      const keepAdminFeatured = job.featuredByAdmin === true && job.expiresAt.toMillis() > nowMs;
      tx.update(jobRef, {
        expiresAt: Timestamp.fromDate(expiry),
        isActive: true,
        featured: isPremium || keepAdminFeatured,
        featuredByAdmin: keepAdminFeatured,
        renewedAt: serverTimestamp(),
        renewCount: (Number(job.renewCount) || 0) + 1,
      });
      return { blocked: false };
    });

    if (result.blocked) {
      logger.warn("submitJobPost_would_block", { action: "renew", companyKeyHash: hashKey(company.companyKey), count: result.count, limit, month });
      throw new HttpsError("resource-exhausted", MSG_LIMIT, { reason: "monthly_limit", limit });
    }
    return { jobId, expiresAtMillis: expiry.getTime() };
  };
}

module.exports = { createRenewJobPost, RENEW_WINDOW_DAYS, cairoDateAr };
