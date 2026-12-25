// ═══ submitJobPost: نشر وظيفة جديدة من السيرفر مع حد شهري على مستوى الشركة (المرحلة 2، الخطوة 1) ═══
// المنطق هنا والتصدير في index.js (exports.submitJobPost) — نفس نمط articlePush.js، عشان الاختبارات
// (functions/test/submitJobPost.test.js) تشغّله على Firestore وهمي في الذاكرة من غير Admin SDK حقيقي.
//
// - الشركة (companyKey): employer_company/{uid}.companyKey، ولو مفيش مستند = uid نفسه. companies/{key} فيه
//   members[] وbanned وagency وmonthlyJobsOverride. المجموعات دي مالهاش قواعد Firestore، فالعميل ممنوع منها تلقائيًا.
// - العداد الشهري: companies/{key}/job_usage/{YYYY-MM} (شهر القاهرة) — بيزيد بس، ومسح وظيفة مبيرجّعوش.
//   أول مرة في الشهر بيتبدأ بعدد الوظايف اللي اتنشرت الشهر ده من كل حسابات الشركة (نفس استعلام PostJobTab.tsx).
// - وضع الظل (الافتراضي): لو الشركة عدّت الحد، الوظيفة بتتنشر عادي وبيتكتب سطر submitJobPost_would_block في
//   اللوج (hash الشركة والعدد والحد بس). SUBMIT_JOB_ENFORCE=true (في functions/.env) = رفض resource-exhausted.
// - الأدمن (ADMIN_EMAILS بإيميل متأكد) مستثنى من الحد ومن العداد.
// - بعد إنشاء وظيفة جديدة قابلة للفهرسة: إشعار IndexNow (3 ثواني بالكتير)، وفشله مبيأثرش على النشر ولا على النتيجة.
const crypto = require("crypto");
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");

// نفس أرقام web-next/src/lib/planLimits.ts (FREE_PLAN_MONTHLY_JOBS / PREMIUM_PLAN_MONTHLY_JOBS)، ومدة الظهور
// نفس PostJobTab.tsx (30 يوم مجاني / 60 مدفوع). لو اتغيّرت هناك لازم تتغيّر هنا.
const FREE_PLAN_MONTHLY_JOBS = 2;
const PREMIUM_PLAN_MONTHLY_JOBS = 10;
const AGENCY_DEFAULT_MONTHLY_JOBS = 20;
const FREE_ACTIVE_DAYS = 30;
const PREMIUM_ACTIVE_DAYS = 60;

// نفس قيود الفورم في PostJobTab.tsx: MAX_KEYWORDS في KeywordsPicker.tsx، وmaxLength بتاع التخصص الدراسي
const MAX_KEYWORDS = 8;
const MAX_EDUCATION_FIELD = 60;
const JOB_TYPES = ["full_time", "part_time", "remote", "freelance"];
const CONTACT_METHODS = ["email", "whatsapp", "phone"];

// ── IndexNow ──
// المفتاح معلن بطبيعته (مش سر): نفسه اسم ومحتوى web-next/public/{key}.txt. لو اتغيّر هنا لازم الملف يتغيّر معاه.
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const INDEXNOW_HOST = "www.elshoghl.com";
const INDEXNOW_KEY = "cf7f461ab2354102026f3d138d1b1eb6";
const INDEXNOW_TIMEOUT_MS = 3000;

// نسخة من sanitizeJobDescription وjobDescriptionWordCount وisJobDescriptionIndexable في
// web-next/src/lib/jobCardStyles.ts (شرط noindex في web-next/src/app/jobs/[id]/page.tsx). لو اتغيّرت هناك لازم تتغيّر هنا.
// شرط الـnoindex التاني في الصفحة (الوظيفة المنتهية) مينطبقش على وظيفة لسه متنشرة.
const MIN_JOB_DESCRIPTION_WORDS_FOR_INDEX = 120;
function isJobDescriptionIndexable(description) {
  if (typeof description !== "string") return false;
  const text = description
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^[*-]\s+/gm, "• ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*/g, "")
    .replace(/•/g, " ")
    .trim();
  return (text ? text.split(/\s+/).length : 0) >= MIN_JOB_DESCRIPTION_WORDS_FOR_INDEX;
}

function indexNowPayload(jobId) {
  return {
    host: INDEXNOW_HOST,
    key: INDEXNOW_KEY,
    keyLocation: `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`,
    urlList: [`https://${INDEXNOW_HOST}/jobs/${jobId}`],
  };
}

// الإرسال الحقيقي (index.js بيمرره كـpingIndexNow). fetchImpl للاختبارات بس.
function postIndexNow(payload, { signal, fetchImpl = fetch } = {}) {
  return fetchImpl(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal,
  });
}

const MSG_BANNED = "لا يمكن نشر وظائف من هذا الحساب حاليًا.";
const MSG_RETRY = "تعذّر نشر الوظيفة. يرجى المحاولة مرة أخرى.";

function invalid(message) {
  return new HttpsError("invalid-argument", message);
}

function hashKey(key) {
  return crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 16);
}

// شهر القاهرة بصيغة YYYY-MM من بداية الشهر (startOfCairoMonth في index.js بترجع لحظة منتصف ليل يوم 1 بتوقيت
// القاهرة بالـUTC)؛ +12 ساعة بتضمن إن التاريخ بالـUTC جوه نفس الشهر مهما كان فرق التوقيت.
function cairoMonthKey(startOfCairoMonth, now = new Date()) {
  const d = new Date(startOfCairoMonth(now).getTime() + 12 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ── التحقق من البيانات: نفس قواعد الفورم النهارده (required، min/max، الحد الأدنى ≤ الأقصى، بيانات التواصل) ──
const isStr = (v) => typeof v === "string";
const isBool = (v) => typeof v === "boolean";

function optStr(data, key) {
  const v = data[key];
  if (v === undefined || v === null) return "";
  if (!isStr(v)) throw invalid(`قيمة غير صالحة: ${key}`);
  return v;
}

function optNum(data, key, { min = 0, max = Infinity } = {}) {
  const v = data[key];
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw invalid(`قيمة غير صالحة: ${key}`);
  return v;
}

function validateJobInput(data) {
  if (!data || typeof data !== "object") throw invalid("بيانات الوظيفة ناقصة.");
  const title = data.title;
  if (!isStr(title) || !title.trim()) throw invalid("يرجى إدخال المسمى الوظيفي.");
  if (!isStr(data.specialization) || !data.specialization.trim()) throw invalid("يرجى اختيار التخصص.");
  if (!isStr(data.governorate) || !data.governorate.trim()) throw invalid("يرجى اختيار المحافظة.");
  if (!JOB_TYPES.includes(data.jobType)) throw invalid("يرجى اختيار نوع الدوام.");

  const keywords = data.keywords === undefined ? [] : data.keywords;
  if (!Array.isArray(keywords) || keywords.length > MAX_KEYWORDS || !keywords.every(isStr)) throw invalid("قيمة غير صالحة: keywords");

  const minExperience = optNum(data, "minExperience");
  const maxExperience = optNum(data, "maxExperience");
  if (minExperience !== null && maxExperience !== null && minExperience > maxExperience) {
    throw invalid("الحد الأدنى لسنوات الخبرة أكبر من الحد الأقصى. راجع القيمتين.");
  }

  const vacanciesRaw = data.vacancies === undefined || data.vacancies === null || data.vacancies === "" ? 1 : data.vacancies;
  if (typeof vacanciesRaw !== "number" || !Number.isFinite(vacanciesRaw) || vacanciesRaw < 1) throw invalid("قيمة غير صالحة: vacancies");

  for (const key of ["showCompanyName", "salaryNegotiable", "showSalary"]) {
    if (!isBool(data[key])) throw invalid(`قيمة غير صالحة: ${key}`);
  }
  const salaryNegotiable = data.salaryNegotiable;
  const salaryFrom = optNum(data, "salaryFrom");
  const salaryTo = optNum(data, "salaryTo");

  const educationField = optStr(data, "educationField");
  if (educationField.length > MAX_EDUCATION_FIELD) throw invalid("قيمة غير صالحة: educationField");

  const receiveMethod = data.receiveMethod;
  if (receiveMethod !== "platform" && receiveMethod !== "contact") throw invalid("قيمة غير صالحة: receiveMethod");
  const contactMethod = receiveMethod === "contact" ? data.contactMethod : "";
  const contactValue = receiveMethod === "contact" ? data.contactValue : "";
  if (receiveMethod === "contact" && (!CONTACT_METHODS.includes(contactMethod) || !isStr(contactValue) || !contactValue.trim())) {
    throw invalid('اخترت "إظهار وسيلة تواصل". حدّد طريقة التواصل وأدخل بياناتها.');
  }

  const screeningRaw = data.screeningQuestions === undefined ? [] : data.screeningQuestions;
  if (!Array.isArray(screeningRaw)) throw invalid("قيمة غير صالحة: screeningQuestions");
  const screeningQuestions = screeningRaw.map((q) => {
    if (!q || !isStr(q.id) || !isStr(q.text) || !q.text.trim() || (q.type !== "text" && q.type !== "number") || !isBool(q.required)) {
      throw invalid("قيمة غير صالحة: screeningQuestions");
    }
    return { id: q.id, text: q.text, type: q.type, required: q.required };
  });

  // نفس حقول postData في PostJobTab.tsx بالظبط (أي حقل زيادة في الطلب بيتجاهل)
  return {
    companyName: optStr(data, "companyName"),
    showCompanyName: data.showCompanyName,
    title,
    specialization: data.specialization,
    keywords,
    jobType: data.jobType,
    jobLevel: optStr(data, "jobLevel"),
    minExperience,
    maxExperience,
    governorate: data.governorate,
    city: optStr(data, "city"),
    vacancies: vacanciesRaw,
    salaryNegotiable,
    salaryFrom: salaryNegotiable ? null : salaryFrom,
    salaryTo: salaryNegotiable ? null : salaryTo,
    showSalary: data.showSalary,
    description: optStr(data, "description"),
    hoursPerDay: optNum(data, "hoursPerDay", { min: 1, max: 24 }),
    daysOffPerMonth: optNum(data, "daysOffPerMonth", { min: 0, max: 30 }),
    socialInsurance: optStr(data, "socialInsurance"),
    privateHealthInsurance: optStr(data, "privateHealthInsurance"),
    transportationAvailable: optStr(data, "transportationAvailable"),
    transportationAreas: optStr(data, "transportationAreas"),
    housingForExpats: optStr(data, "housingForExpats"),
    ageFrom: optNum(data, "ageFrom"),
    ageTo: optNum(data, "ageTo"),
    needsCar: optStr(data, "needsCar"),
    educationRequirement: optStr(data, "educationRequirement"),
    educationField,
    requirements: optStr(data, "requirements"),
    receiveMethod,
    contactMethod,
    contactValue,
    additionalBenefits: optStr(data, "additionalBenefits"),
    screeningQuestions,
  };
}

// ── الشركة والحد ──
async function resolveCompany(db, uid) {
  const linkSnap = await db.collection("employer_company").doc(uid).get();
  const linked = linkSnap.exists ? linkSnap.get("companyKey") : null;
  const companyKey = isStr(linked) && linked ? linked : uid;
  const companySnap = await db.collection("companies").doc(companyKey).get();
  const company = companySnap.exists ? companySnap.data() : null;
  const listed = company && Array.isArray(company.members) ? company.members.filter((m) => isStr(m) && m) : [];
  const members = [...new Set([companyKey, uid, ...listed])];
  return { companyKey, company, members };
}

function isActivePremium(employer, nowMs) {
  if (!employer || employer.plan !== "premium") return false;
  const exp = employer.planExpiresAt;
  return !exp || typeof exp.toMillis !== "function" || exp.toMillis() > nowMs;
}

// monthlyJobsOverride ← وإلا وكالة (20) ← وإلا 10 لو أي حساب مرتبط باقته المدفوعة سارية ← وإلا 2
async function companyMonthlyLimit(db, { company, members }, nowMs) {
  const override = company ? company.monthlyJobsOverride : null;
  if (Number.isInteger(override) && override >= 0) return override;
  if (company && company.agency === true) return AGENCY_DEFAULT_MONTHLY_JOBS;
  const snaps = await db.getAll(...members.map((m) => db.collection("employers").doc(m)));
  const anyPremium = snaps.some((s) => s.exists && isActivePremium(s.data(), nowMs));
  return anyPremium ? PREMIUM_PLAN_MONTHLY_JOBS : FREE_PLAN_MONTHLY_JOBS;
}

// عدد الوظايف اللي اتنشرت من بداية الشهر من كل حسابات الشركة (نفس استعلام PostJobTab.tsx لكل حساب)
async function countMonthJobs(db, members, monthStart) {
  const counts = await Promise.all(
    members.map((m) =>
      db.collection("job_posts").where("employerId", "==", m).where("createdAt", ">=", monthStart).count().get()
    )
  );
  return counts.reduce((s, c) => s + c.data().count, 0);
}

function createSubmitJobPost({
  getDb,
  startOfCairoMonth,
  adminEmails,
  logger,
  // (payload, { signal }) => Promise<Response>. من غيرها مفيش إشعار.
  pingIndexNow = null,
  indexNowTimeoutMs = INDEXNOW_TIMEOUT_MS,
  isEnforced = () => process.env.SUBMIT_JOB_ENFORCE === "true",
  now = () => new Date(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
}) {
  // بيتنادى بعد نجاح الـtransaction وقبل الرد (بعد الرد الـinstance ممكن يقف). عمره ما بيرمي، وبيخلص خلال
  // indexNowTimeoutMs حتى لو الإرسال نفسه تجاهل الـabort.
  async function notifyIndexNow(jobId, description) {
    if (!pingIndexNow || !isJobDescriptionIndexable(description)) return;
    const controller = new AbortController();
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("timeout"));
          controller.abort();
        }, indexNowTimeoutMs);
      });
      const res = await Promise.race([pingIndexNow(indexNowPayload(jobId), { signal: controller.signal }), timeout]);
      if (!res || !res.ok) logger.warn("submitJobPost_indexnow_failed", { jobId, status: res ? res.status : null });
    } catch (err) {
      logger.warn("submitJobPost_indexnow_failed", { jobId, error: String((err && err.message) || err) });
    } finally {
      clearTimeout(timer);
    }
  }

  return async function submitJobPost(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يرجى تسجيل الدخول أولًا.");
    const uid = request.auth.uid;
    const data = request.data || {};
    const jobId = data.jobId;
    if (!isStr(jobId) || !/^[A-Za-z0-9]{20}$/.test(jobId)) throw invalid("قيمة غير صالحة: jobId");
    const fields = validateJobInput(data);

    const db = getDb();
    const jobRef = db.collection("job_posts").doc(jobId);
    const contactRef = jobRef.collection("private").doc("contact");

    // إعادة محاولة لنفس الوظيفة (نفس jobId ونفس صاحب العمل) = نجاح من غير ما تتحسب تاني
    const existing = await jobRef.get();
    if (existing.exists) {
      if (existing.get("employerId") === uid) return { jobId, created: false, duplicate: true };
      throw new HttpsError("already-exists", MSG_RETRY);
    }

    const employerSnap = await db.collection("employers").doc(uid).get();
    const employer = employerSnap.exists ? employerSnap.data() : {};
    if (employer.banned === true) throw new HttpsError("permission-denied", MSG_BANNED);
    const company = await resolveCompany(db, uid);
    if (company.company && company.company.banned === true) throw new HttpsError("permission-denied", MSG_BANNED);

    // featured والمدة من باقة الحساب اللي بينشر نفسه، زي PostJobTab.tsx النهارده
    const nowDate = now();
    const isPremium = employer.plan === "premium";
    const expiry = new Date(nowDate.getTime());
    expiry.setDate(expiry.getDate() + (isPremium ? PREMIUM_ACTIVE_DAYS : FREE_ACTIVE_DAYS));
    const jobDoc = {
      ...fields,
      employerId: uid,
      featured: isPremium,
      isActive: true,
      expiresAt: Timestamp.fromDate(expiry),
      createdAt: serverTimestamp(),
      createdVia: "server",
    };
    const contactData = fields.receiveMethod === "contact" ? { contactMethod: fields.contactMethod, contactValue: fields.contactValue } : null;

    const email = request.auth.token?.email || "";
    const isAdmin = adminEmails.includes(email) && request.auth.token?.email_verified === true;
    if (isAdmin) {
      const result = await db.runTransaction(async (tx) => {
        const again = await tx.get(jobRef);
        if (again.exists) return { duplicate: again.get("employerId") === uid, conflict: again.get("employerId") !== uid };
        tx.create(jobRef, jobDoc);
        if (contactData) tx.set(contactRef, contactData);
        return { duplicate: false, conflict: false };
      });
      if (result.conflict) throw new HttpsError("already-exists", MSG_RETRY);
      if (!result.duplicate) await notifyIndexNow(jobId, fields.description);
      return { jobId, created: !result.duplicate, duplicate: result.duplicate };
    }

    const limit = await companyMonthlyLimit(db, company, nowDate.getTime());
    const month = cairoMonthKey(startOfCairoMonth, nowDate);
    const usageRef = db.collection("companies").doc(company.companyKey).collection("job_usage").doc(month);
    let seed = null;
    if (!(await usageRef.get()).exists) {
      seed = await countMonthJobs(db, company.members, Timestamp.fromDate(startOfCairoMonth(nowDate)));
    }
    const enforce = isEnforced();

    const result = await db.runTransaction(async (tx) => {
      const [again, usage] = await Promise.all([tx.get(jobRef), tx.get(usageRef)]);
      if (again.exists) return { duplicate: again.get("employerId") === uid, conflict: again.get("employerId") !== uid };
      const count = usage.exists ? Number(usage.get("count")) || 0 : seed ?? 0;
      const overLimit = count >= limit;
      if (overLimit && enforce) {
        throw new HttpsError(
          "resource-exhausted",
          "تم الوصول إلى الحد الشهري لنشر الوظائف لشركتكم. يمكنكم نشر وظائف إضافية بالاشتراك في الباقة المدفوعة، أو الانتظار حتى بداية الشهر القادم.",
          { reason: "monthly_limit", limit }
        );
      }
      tx.create(jobRef, jobDoc);
      if (contactData) tx.set(contactRef, contactData);
      tx.set(usageRef, { count: count + 1, month, lastJobId: jobId, updatedAt: serverTimestamp() });
      return { duplicate: false, conflict: false, overLimit, count };
    });
    if (result.conflict) throw new HttpsError("already-exists", MSG_RETRY);
    if (result.duplicate) return { jobId, created: false, duplicate: true };
    // بعد نجاح الـtransaction بس (لو اتعادت بسبب تعارض، السطر ميتكتبش أكتر من مرة)
    if (result.overLimit) {
      logger.warn("submitJobPost_would_block", { companyKeyHash: hashKey(company.companyKey), count: result.count, limit, month });
    }
    await notifyIndexNow(jobId, fields.description);
    return { jobId, created: true, duplicate: false };
  };
}

module.exports = {
  createSubmitJobPost,
  validateJobInput,
  resolveCompany,
  companyMonthlyLimit,
  countMonthJobs,
  cairoMonthKey,
  hashKey,
  isActivePremium,
  FREE_ACTIVE_DAYS,
  PREMIUM_ACTIVE_DAYS,
  postIndexNow,
  isJobDescriptionIndexable,
  INDEXNOW_KEY,
  INDEXNOW_TIMEOUT_MS,
  FREE_PLAN_MONTHLY_JOBS,
  PREMIUM_PLAN_MONTHLY_JOBS,
  AGENCY_DEFAULT_MONTHLY_JOBS,
};
