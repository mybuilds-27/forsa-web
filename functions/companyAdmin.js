// ═══ أدوات الأدمن للشركات (المرحلة 2، الخطوة 3، الدفعة A): ربط حسابات أصحاب عمل كشركة واحدة، وفك الربط، والوكالة،
// والحد الشهري المخصص، والعرض. المنطق هنا والتصدير في index.js — نفس نمط submitJobPost.js، عشان الاختبارات
// (functions/test/companyAdmin.test.js) تشغّله على Firestore وهمي في الذاكرة من غير Admin SDK حقيقي.
//
// - البيانات (شوف submitJobPost.js): employer_company/{uid}.companyKey (مفيش مستند = الـuid نفسه)، وcompanies/{key}
//   (members[] وagency وmonthlyJobsOverride وbanned)، وcompanies/{key}/job_usage/{YYYY-MM}.count. المجموعات دي مالهاش
//   قواعد Firestore، فالعميل (حتى الأدمن) مبيوصلهاش غير من هنا.
// - الربط بيكتب employer_company لكل الحسابات (الرئيسي كمان)، وcompanyKey = الحساب الرئيسي اللي الأدمن بيختاره.
// - العداد الشهري بيزيد بس: عند الربط وفك الربط عداد الشهر الحالي = max(المخزّن، إعادة العد لحسابات الشركة). يعني فك
//   الربط في نص الشهر مبيرجّعش وظايف للشركة اللي فضلت، والحساب اللي اتفك بيتحسب له اللي نشره هو بس.
// - الحظر على مستوى الشركة مش هنا (الدفعة B). لحد ما ييجي، الربط بشركة محظورة مرفوض عشان الحظر ميختلفش بين الحسابات.
// - القراءات بترجع أسماء وباقات وأعداد بس، أبدًا أرقام تليفون أو إيميلات.
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { resolveCompany, companyMonthlyLimit, countMonthJobs, cairoMonthKey } = require("./submitJobPost");

const MAX_LINK_ACCOUNTS = 20;
const MAX_MONTHLY_OVERRIDE = 500;
const LIST_COMPANIES_LIMIT = 200;

const MSG = {
  badUid: "معرّف الحساب غير صالح.",
  notFound: "لا يوجد صاحب عمل بهذا المعرّف.",
  tooFew: "يجب اختيار حسابين على الأقل للربط.",
  tooMany: `لا يمكن ربط أكثر من ${MAX_LINK_ACCOUNTS} حسابًا في عملية واحدة.`,
  otherCompany: "أحد الحسابات المختارة مرتبط بشركة أخرى. يجب فك ربطه أولًا.",
  ownCompany: "أحد الحسابات المختارة له سجل شركة خاص به (حسابات مرتبطة أو وكالة أو حد مخصص)، ولا يمكن ربطه إلا كحساب رئيسي.",
  adminAccount: "لا يمكن ربط حساب أدمن بشركة.",
  adminCompany: "لا يمكن تعديل إعدادات الشركة لحساب أدمن.",
  bannedTarget: "لا يمكن الربط بشركة محظورة. يجب فك حظر الشركة أولًا.",
  notLinked: "هذا الحساب غير مرتبط بأي شركة.",
  primaryWithMembers: "لا يمكن فك ربط الحساب الرئيسي للشركة قبل فك ربط باقي الحسابات.",
  memberNotKey: "هذا الحساب عضو في شركة أخرى. استخدم معرّف الحساب الرئيسي للشركة.",
  badAgency: "قيمة agency يجب أن تكون true أو false.",
  badLimit: `الحد الشهري يجب أن يكون عددًا صحيحًا من 0 إلى ${MAX_MONTHLY_OVERRIDE}، أو null للعودة إلى القواعد الافتراضية.`,
};

const invalid = (message) => new HttpsError("invalid-argument", message);

function parseUid(value) {
  const uid = typeof value === "string" ? value.trim() : "";
  if (!uid || uid.length > 128 || uid.includes("/")) throw invalid(MSG.badUid);
  return uid;
}

function createCompanyAdmin({
  getDb,
  startOfCairoMonth,
  assertAdminCaller,
  guardedAdminAction = (name, fn) => fn(),
  isAdminUid,
  now = () => new Date(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
}) {
  const companyRef = (db, key) => db.collection("companies").doc(key);
  const linkRef = (db, uid) => db.collection("employer_company").doc(uid);
  const usageRef = (db, key, month) => companyRef(db, key).collection("job_usage").doc(month);

  async function requireEmployers(db, uids) {
    const snaps = await db.getAll(...uids.map((u) => db.collection("employers").doc(u)));
    const missing = snaps.find((s) => !s.exists);
    if (missing) throw new HttpsError("not-found", MSG.notFound, { employerId: missing.id });
    return new Map(snaps.map((s) => [s.id, s.data()]));
  }

  // ملخص الشركة: أسماء وباقات الحسابات، والحد الفعلي، واستهلاك الشهر (العداد المخزّن، أو إعادة العد لو لسه مفيش عداد)
  async function companySummary(db, uid) {
    const resolved = await resolveCompany(db, uid);
    const { companyKey, company, members } = resolved;
    const nowDate = now();
    const month = cairoMonthKey(startOfCairoMonth, nowDate);
    const [employerSnaps, usageSnap, limit] = await Promise.all([
      db.getAll(...members.map((m) => db.collection("employers").doc(m))),
      usageRef(db, companyKey, month).get(),
      companyMonthlyLimit(db, resolved, nowDate.getTime()),
    ]);
    let usedThisMonth;
    let usageSource;
    if (usageSnap.exists) {
      usedThisMonth = Number(usageSnap.get("count")) || 0;
      usageSource = "counter";
    } else {
      usedThisMonth = await countMonthJobs(db, members, Timestamp.fromDate(startOfCairoMonth(nowDate)));
      usageSource = "recount";
    }
    const override = company ? company.monthlyJobsOverride : null;
    return {
      companyKey,
      hasCompanyRecord: !!company,
      memberCount: members.length,
      members: employerSnaps.map((s) => ({
        employerId: s.id,
        companyName: s.exists && typeof s.get("companyName") === "string" ? s.get("companyName") : "",
        plan: s.exists && s.get("plan") === "premium" ? "premium" : "free",
        isPrimary: s.id === companyKey,
      })),
      agency: !!(company && company.agency === true),
      monthlyJobsOverride: Number.isInteger(override) ? override : null,
      banned: !!(company && company.banned === true),
      month,
      limit,
      usedThisMonth,
      usageSource,
    };
  }

  // عداد الشهر الحالي = max(المخزّن، العد من جديد)، جوه transaction. counts بتتحسب قبلها (استعلامات العد مش transactional).
  async function recountFor(db, members, nowDate) {
    return countMonthJobs(db, members, Timestamp.fromDate(startOfCairoMonth(nowDate)));
  }

  function wrap(name, fn) {
    return async (request) => {
      assertAdminCaller(request);
      return guardedAdminAction(name, () => fn(request.data || {}, request));
    };
  }

  // صلاحية companyKey لإعدادات الشركة: شركة موجودة، أو حساب صاحب عمل مش عضو في شركة تانية (مش أدمن)
  async function loadCompanyForSettings(db, rawKey) {
    const companyKey = parseUid(rawKey);
    const [companySnap, linkSnap, employerSnap] = await Promise.all([
      companyRef(db, companyKey).get(),
      linkRef(db, companyKey).get(),
      db.collection("employers").doc(companyKey).get(),
    ]);
    if (linkSnap.exists && linkSnap.get("companyKey") !== companyKey) throw new HttpsError("failed-precondition", MSG.memberNotKey);
    if (!companySnap.exists) {
      if (!employerSnap.exists) throw new HttpsError("not-found", MSG.notFound, { employerId: companyKey });
      if (await isAdminUid(companyKey)) throw new HttpsError("permission-denied", MSG.adminCompany);
    }
    return { companyKey, companySnap };
  }

  async function setCompanyFields(db, companyKey, fields, adminUid) {
    const ref = companyRef(db, companyKey);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const base = snap.exists ? snap.data() : { members: [companyKey], banned: false, createdAt: serverTimestamp() };
      tx.set(ref, { ...base, ...fields, updatedAt: serverTimestamp(), updatedBy: adminUid });
    });
  }

  const adminGetCompany = wrap("adminGetCompany", async (data) => {
    const db = getDb();
    const uid = parseUid(data.uid);
    await requireEmployers(db, [uid]);
    return companySummary(db, uid);
  });

  const adminListCompanies = wrap("adminListCompanies", async () => {
    const db = getDb();
    const [companies, links, signals, list] = await Promise.all([
      db.collection("companies").count().get(),
      db.collection("employer_company").count().get(),
      db.collection("company_signals").count().get(),
      db.collection("companies").limit(LIST_COMPANIES_LIMIT).get(),
    ]);
    const summaries = [];
    for (const d of list.docs) summaries.push(await companySummary(db, d.id));
    return {
      counts: {
        companies: companies.data().count,
        employerCompanyLinks: links.data().count,
        companySignals: signals.data().count,
      },
      companies: summaries,
      truncated: companies.data().count > list.docs.length,
    };
  });

  const adminLinkEmployers = wrap("adminLinkEmployers", async (data, request) => {
    const db = getDb();
    const primaryUid = parseUid(data.primaryUid);
    if (!Array.isArray(data.memberUids)) throw invalid(MSG.tooFew);
    const accounts = [...new Set([primaryUid, ...data.memberUids.map(parseUid)])];
    if (accounts.length < 2) throw invalid(MSG.tooFew);
    if (accounts.length > MAX_LINK_ACCOUNTS) throw invalid(MSG.tooMany);

    await requireEmployers(db, accounts);
    for (const uid of accounts) {
      if (await isAdminUid(uid)) throw new HttpsError("permission-denied", MSG.adminAccount, { employerId: uid });
    }

    // الحسابات اللي هتبقى في الشركة بعد الربط (الموجودين فيها قبل كده + الجداد)، والعد من جديد ليهم كلهم
    const existing = await companyRef(db, primaryUid).get();
    const existingMembers = existing.exists && Array.isArray(existing.get("members")) ? existing.get("members") : [];
    const allMembers = [...new Set([primaryUid, ...existingMembers, ...accounts])];
    const nowDate = now();
    const month = cairoMonthKey(startOfCairoMonth, nowDate);
    const recount = await recountFor(db, allMembers, nowDate);
    const adminUid = request.auth.uid;

    await db.runTransaction(async (tx) => {
      const cRef = companyRef(db, primaryUid);
      const uRef = usageRef(db, primaryUid, month);
      const others = accounts.filter((u) => u !== primaryUid);
      const [companySnap, usageSnap, ...rest] = await Promise.all([
        tx.get(cRef),
        tx.get(uRef),
        ...accounts.map((u) => tx.get(linkRef(db, u))),
        ...others.map((u) => tx.get(companyRef(db, u))),
      ]);
      const linkSnaps = rest.slice(0, accounts.length);
      const ownCompanySnaps = rest.slice(accounts.length);

      const company = companySnap.exists ? companySnap.data() : null;
      if (company && company.banned === true) throw new HttpsError("failed-precondition", MSG.bannedTarget);
      for (const s of linkSnaps) {
        if (s.exists && s.get("companyKey") !== primaryUid) throw new HttpsError("failed-precondition", MSG.otherCompany, { employerId: s.id });
      }
      // حساب عنده سجل شركة خاص (أعضاء أو وكالة أو حد) كعضو تحت حساب تاني كان هيسيب إعداداته يتيمة
      for (const s of ownCompanySnaps) {
        if (s.exists) throw new HttpsError("failed-precondition", MSG.ownCompany, { employerId: s.id });
      }

      const members = [...new Set([...(company && Array.isArray(company.members) ? company.members : []), primaryUid, ...accounts])];
      tx.set(cRef, {
        ...(company || { banned: false, agency: false, monthlyJobsOverride: null, createdAt: serverTimestamp() }),
        members,
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });
      linkSnaps.forEach((s, i) => {
        if (!s.exists) tx.set(linkRef(db, accounts[i]), { companyKey: primaryUid, linkedAt: serverTimestamp(), linkedBy: adminUid });
      });
      const stored = usageSnap.exists ? Number(usageSnap.get("count")) || 0 : 0;
      tx.set(uRef, {
        ...(usageSnap.exists ? usageSnap.data() : {}),
        count: Math.max(stored, recount),
        month,
        updatedAt: serverTimestamp(),
      });
    });
    return companySummary(db, primaryUid);
  });

  const adminUnlinkEmployer = wrap("adminUnlinkEmployer", async (data, request) => {
    const db = getDb();
    const uid = parseUid(data.uid);
    const link = await linkRef(db, uid).get();
    if (!link.exists) throw new HttpsError("failed-precondition", MSG.notLinked);
    const companyKey = link.get("companyKey");
    const companySnap = await companyRef(db, companyKey).get();
    const members = companySnap.exists && Array.isArray(companySnap.get("members")) ? companySnap.get("members") : [companyKey];
    const remaining = members.filter((m) => m !== uid);
    if (uid === companyKey && remaining.length > 0) throw new HttpsError("failed-precondition", MSG.primaryWithMembers);

    const nowDate = now();
    const month = cairoMonthKey(startOfCairoMonth, nowDate);
    const [leftoverRecount, ownRecount] = await Promise.all([
      remaining.length > 0 ? recountFor(db, remaining, nowDate) : Promise.resolve(0),
      recountFor(db, [uid], nowDate),
    ]);
    const adminUid = request.auth.uid;

    await db.runTransaction(async (tx) => {
      const cRef = companyRef(db, companyKey);
      const leftoverUsageRef = usageRef(db, companyKey, month);
      const ownUsageRef = usageRef(db, uid, month);
      const [again, cSnap, leftoverUsage, ownUsage] = await Promise.all([
        tx.get(linkRef(db, uid)),
        tx.get(cRef),
        tx.get(leftoverUsageRef),
        tx.get(ownUsageRef),
      ]);
      if (!again.exists || again.get("companyKey") !== companyKey) throw new HttpsError("failed-precondition", MSG.notLinked);
      tx.delete(linkRef(db, uid));
      if (uid === companyKey) return; // الحساب الرئيسي لوحده: سجل الشركة (وكالة/حد/حظر) بيفضل على حسابه زي ما هو

      if (cSnap.exists) {
        const current = Array.isArray(cSnap.get("members")) ? cSnap.get("members") : [];
        tx.set(cRef, { ...cSnap.data(), members: current.filter((m) => m !== uid), updatedAt: serverTimestamp(), updatedBy: adminUid });
      }
      const leftoverStored = leftoverUsage.exists ? Number(leftoverUsage.get("count")) || 0 : 0;
      tx.set(leftoverUsageRef, {
        ...(leftoverUsage.exists ? leftoverUsage.data() : {}),
        count: Math.max(leftoverStored, leftoverRecount),
        month,
        updatedAt: serverTimestamp(),
      });
      const ownStored = ownUsage.exists ? Number(ownUsage.get("count")) || 0 : 0;
      tx.set(ownUsageRef, {
        ...(ownUsage.exists ? ownUsage.data() : {}),
        count: Math.max(ownStored, ownRecount),
        month,
        updatedAt: serverTimestamp(),
      });
    });
    return { unlinked: uid, previousCompanyKey: companyKey, account: await companySummary(db, uid) };
  });

  const adminSetCompanyAgency = wrap("adminSetCompanyAgency", async (data, request) => {
    const db = getDb();
    if (typeof data.agency !== "boolean") throw invalid(MSG.badAgency);
    const { companyKey } = await loadCompanyForSettings(db, data.companyKey);
    await setCompanyFields(db, companyKey, { agency: data.agency }, request.auth.uid);
    return companySummary(db, companyKey);
  });

  const adminSetCompanyLimit = wrap("adminSetCompanyLimit", async (data, request) => {
    const db = getDb();
    const value = data.monthlyJobsOverride;
    if (!(value === null || (Number.isInteger(value) && value >= 0 && value <= MAX_MONTHLY_OVERRIDE))) throw invalid(MSG.badLimit);
    const { companyKey } = await loadCompanyForSettings(db, data.companyKey);
    await setCompanyFields(db, companyKey, { monthlyJobsOverride: value }, request.auth.uid);
    return companySummary(db, companyKey);
  });

  return { adminGetCompany, adminListCompanies, adminLinkEmployers, adminUnlinkEmployer, adminSetCompanyAgency, adminSetCompanyLimit };
}

module.exports = { createCompanyAdmin, MAX_LINK_ACCOUNTS, MAX_MONTHLY_OVERRIDE, COMPANY_ADMIN_MESSAGES: MSG };
