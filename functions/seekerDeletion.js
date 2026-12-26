// ═══ حذف حساب باحث عن عمل (المرحلة 1: الأدمن + المتابعة اليومية) ═══
// deleteSeeker هو المنطق المشترك: الأدمن (adminDeleteSeeker)، والمتابعة اليومية (seekerDeletionFollowUp)، وبعدين زرار الباحث نفسه
// (المرحلة 2: source = "self" وuid من request.auth.uid بس). التصدير في index.js والاختبارات في test/seekerDeletion.test.js.
//
// الترتيب مقصود: كل خطوة بتدوّر على اللي لسه موجود وبتتجاهل اللي اتمسح، وحساب الدخول آخر حاجة، فأي فشل في النص بيتكمّل
// بإعادة التشغيل. إشعارات أصحاب العمل قبل التقديمات لأن القديم منها بيتعرف من التقديمات بس.
//
// سجل account_deletions/{sha256(uid)}: تواريخ وأعداد وحالة، ومعاه الـuid مؤقتًا لحد ما المتابعة اليومية تتأكد (verified) وبعدها
// بيتشال. المجموعة مالهاش قاعدة Firestore فالمتصفح ممنوع منها. اللوج أعداد وأكواد أخطاء بس: من غير uid ولا اسم ولا إيميل.
const { createHash } = require("node:crypto");
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");

const BATCH_SIZE = 400;
const VIEWER_READ_CHUNK = 300;
const MAX_FOLLOW_UPS = 20;
const MAX_SEARCH_RESULTS = 5;
// توكن دخول اتعمل قبل الحذف بيفضل شغال لحد ساعة، فالتأكيد بيستنى ساعتين عشان ينضف أي كتابة متأخرة
const VERIFY_AFTER_MS = 2 * 60 * 60 * 1000;
// تشغيل أحدث من كده ممكن يكون لسه شغال (timeout الدالة 9 دقايق)
const STALE_RUN_MS = 15 * 60 * 1000;
// uid بيدخل في مسارات Storage وFirestore، فأي قيمة غريبة (فاضية أو فيها /) لازم تترفض قبل أي حذف
const UID_PATTERN = /^[A-Za-z0-9]{20,128}$/;

const MSG_NOT_FOUND = "لا يوجد حساب باحث مطابق.";
const MSG_IS_EMPLOYER = "هذا الحساب مرتبط ببيانات صاحب عمل، ولا يمكن حذفه من هنا.";
const MSG_IS_ADMIN = "لا يمكن حذف حساب مدير.";
const MSG_BAD_CONFIRM = "الاسم المكتوب غير مطابق.";
const MSG_INCOMPLETE = "لم يكتمل الحذف. يمكنك إعادة المحاولة الآن، وإلا فسيُستكمل تلقائيًا في المتابعة اليومية.";

// نص إشعار «مرشح جديد» لصاحب العمل (onApplicationCreated). هنا عشان شيل الاسم يفضل مطابق لشكل الرسالة.
function newApplicantMessage(jobTitle, applicantName) {
  const base = `تقدّم مرشح جديد على وظيفة "${jobTitle}"`;
  return applicantName ? `${base}: ${applicantName}` : base;
}
const withoutApplicantName = (message) => String(message || "").replace(/^(تقدّم مرشح جديد على وظيفة ".*"): [\s\S]*$/, "$1");

const deletionRecordId = (uid) => createHash("sha256").update(uid).digest("hex");
const cleanName = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
// كود الخطأ بس: رسالة الخطأ ممكن يكون فيها مسار مستند أو إيميل
function errorCode(err) {
  const code = String(err?.code ?? "unknown");
  return /^[a-z0-9/_-]{1,60}$/i.test(code) ? code : "unknown";
}

function createSeekerDeletion({
  getDb,
  getAuth,
  getBucket,
  logger,
  adminEmails,
  assertAdminCaller,
  phoneKey, // dupPhoneKey
  phoneVariants, // phoneContactVariants
  now = () => Date.now(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
  deleteField = () => FieldValue.delete(),
}) {
  const LOG = "seekerDeletion";

  async function findAuthUser(lookup) {
    try {
      return await lookup();
    } catch (err) {
      if (err.code === "auth/user-not-found") return null;
      throw err;
    }
  }

  async function ignoreMissingUser(action) {
    try {
      await action();
      return 1;
    } catch (err) {
      if (err.code === "auth/user-not-found") return 0;
      throw err;
    }
  }

  // بيكرر الاستعلام لحد ما يفضى. batch بدل BulkWriter عشان أي عملية فاشلة ترمي وتوقف التشغيل.
  async function drainQuery(db, query, addToBatch) {
    let total = 0;
    for (;;) {
      const snap = await query.limit(BATCH_SIZE).get();
      if (snap.empty) return total;
      const batch = db.batch();
      snap.docs.forEach((d) => addToBatch(batch, d));
      await batch.commit();
      total += snap.size;
    }
  }

  async function commitUpdates(db, updates) {
    for (let i = 0; i < updates.length; i += BATCH_SIZE) {
      const batch = db.batch();
      updates.slice(i, i + BATCH_SIZE).forEach(([ref, data]) => batch.update(ref, data));
      await batch.commit();
    }
  }

  async function assertDeletableSeeker(db, uid, authUser) {
    const [userSnap, employerSnap] = await db.getAll(db.collection("users").doc(uid), db.collection("employers").doc(uid));
    if ([authUser?.email, userSnap.get("email")].some((email) => adminEmails.includes(email))) {
      throw new HttpsError("permission-denied", MSG_IS_ADMIN);
    }
    const jobs = await db.collection("job_posts").where("employerId", "==", uid).limit(1).get();
    if (employerSnap.exists || !jobs.empty) throw new HttpsError("failed-precondition", MSG_IS_EMPLOYER);
  }

  // إشعارات «مرشح جديد» عند أصحاب العمل بتفضل، والاسم بيتشال منها:
  // - الجديدة: بحقل seekerId (بيتشال هو كمان).
  // - القديمة من غير الحقل: إشعارات صاحب العمل اللي الاسم في آخرها هو نفس الاسم المحفوظ في تقديم الباحث عنده.
  async function anonymizeEmployerNotifications(db, uid) {
    let total = await drainQuery(db, db.collection("notifications").where("seekerId", "==", uid), (batch, d) =>
      batch.update(d.ref, { message: withoutApplicantName(d.get("message")), seekerId: deleteField() })
    );
    const apps = await db.collection("applications").where("seekerId", "==", uid).get();
    const namesByEmployer = new Map();
    for (const app of apps.docs) {
      const employerId = app.get("employerId");
      const name = app.get("seekerSnapshot")?.fullName;
      if (!employerId || !name) continue;
      if (!namesByEmployer.has(employerId)) namesByEmployer.set(employerId, new Set());
      namesByEmployer.get(employerId).add(name);
    }
    for (const [employerId, names] of namesByEmployer) {
      const snap = await db
        .collection("notifications")
        .where("userId", "==", employerId)
        .where("type", "==", "new_applicant")
        .get();
      const updates = snap.docs
        .filter((d) => !d.get("seekerId") && [...names].some((name) => String(d.get("message") || "").endsWith(`": ${name}`)))
        .map((d) => [d.ref, { message: withoutApplicantName(d.get("message")) }]);
      await commitUpdates(db, updates);
      total += updates.length;
    }
    return total;
  }

  // job_contact_views/{jobId}/viewers/{uid}: الـuid معرّف المستند بس، فمفيش استعلام يجيبه. listDocuments بيرجّع كمان
  // المستندات اللي مالهاش غير subcollection (وده حال المجموعة دي)، ومنها وظايف اتمسحت.
  async function deleteViewerEntries(db, uid) {
    const jobRefs = await db.collection("job_contact_views").listDocuments();
    let total = 0;
    for (let i = 0; i < jobRefs.length; i += VIEWER_READ_CHUNK) {
      const refs = jobRefs.slice(i, i + VIEWER_READ_CHUNK).map((ref) => ref.collection("viewers").doc(uid));
      const found = (await db.getAll(...refs)).filter((snap) => snap.exists);
      if (found.length === 0) continue;
      const batch = db.batch();
      found.forEach((snap) => batch.delete(snap.ref));
      await batch.commit();
      total += found.length;
    }
    return total;
  }

  const storagePrefixes = (uid) => [`cvs/${uid}/`, `photos/${uid}/`];

  // أي خطأ في مسح ملف بيوقف التشغيل (السجل بيفضل started والمتابعة اليومية بتعيده)
  async function deleteStorageFiles(uid) {
    let total = 0;
    for (const prefix of storagePrefixes(uid)) {
      const [files] = await getBucket().getFiles({ prefix });
      for (const file of files) {
        await file.delete({ ignoreNotFound: true });
        total += 1;
      }
    }
    return total;
  }

  // المنطق المشترك. source: "admin" أو "self" (المتابعة اليومية مبتغيّرش المصدر الأصلي). بيرجّع الأعداد، أو بيرمي بعد
  // ما يسجّل الحالة started وكود الخطأ.
  async function deleteSeeker({ uid, source }) {
    if (typeof uid !== "string" || !UID_PATTERN.test(uid)) throw new HttpsError("invalid-argument", MSG_NOT_FOUND);
    const db = getDb();
    const authUser = await findAuthUser(() => getAuth().getUser(uid));
    await assertDeletableSeeker(db, uid, authUser);
    // التأكد إن Storage شغال قبل أول حذف، بدل ما نكتشف في النص
    for (const prefix of storagePrefixes(uid)) await getBucket().getFiles({ prefix });

    const recordRef = db.collection("account_deletions").doc(deletionRecordId(uid));
    const previous = await recordRef.get();
    await recordRef.set({
      uid,
      source: previous.get("source") || source,
      status: "started",
      requestedAt: previous.get("requestedAt") || serverTimestamp(),
      lastRunAt: serverTimestamp(),
      runs: (previous.get("runs") || 0) + 1,
      counts: previous.get("counts") || {},
    });

    const counts = {};
    const totals = () => {
      const sum = { ...(previous.get("counts") || {}) };
      for (const [key, n] of Object.entries(counts)) sum[key] = (sum[key] || 0) + n;
      return sum;
    };
    const profileRef = db.collection("job_seekers").doc(uid);
    const userRef = db.collection("users").doc(uid);
    const bySeeker = (name, field = "seekerId") => db.collection(name).where(field, "==", uid);
    const remove = (batch, d) => batch.delete(d.ref);

    const steps = [
      ["hideProfile", null, async () => {
        if ((await profileRef.get()).exists) await profileRef.update({ consentToShare: false });
      }],
      ["lockSignIn", null, () =>
        ignoreMissingUser(async () => {
          await getAuth().updateUser(uid, { disabled: true });
          await getAuth().revokeRefreshTokens(uid);
        })],
      ["employerNotifications", "employerNotificationsAnonymized", () => anonymizeEmployerNotifications(db, uid)],
      ["applications", "applications", () => drainQuery(db, bySeeker("applications"), remove)],
      ["savedJobs", "savedJobs", () => drainQuery(db, bySeeker("saved_jobs"), remove)],
      ["invitations", "invitations", () => drainQuery(db, bySeeker("invitations"), remove)],
      ["contactReveals", "contactReveals", () => drainQuery(db, bySeeker("contact_reveals"), remove)],
      ["notifications", "notifications", () => drainQuery(db, bySeeker("notifications", "userId"), remove)],
      ["errorLogs", "errorLogs", () => drainQuery(db, bySeeker("error_logs", "uid"), remove)],
      ["jobReports", "jobReportsAnonymized", () =>
        drainQuery(db, bySeeker("job_reports", "reporterId"), (batch, d) => batch.update(d.ref, { reporterId: null }))],
      ["jobViewers", "jobViewers", () => deleteViewerEntries(db, uid)],
      ["files", "files", () => deleteStorageFiles(uid)],
      ["profile", "profile", async () => {
        const existed = (await profileRef.get()).exists;
        await db.recursiveDelete(profileRef);
        return existed ? 1 : 0;
      }],
      ["userDoc", "userDoc", async () => {
        const existed = (await userRef.get()).exists;
        await db.recursiveDelete(userRef);
        return existed ? 1 : 0;
      }],
      ["authUser", "authUser", () => ignoreMissingUser(() => getAuth().deleteUser(uid))],
    ];

    for (const [step, countKey, run] of steps) {
      try {
        const n = await run();
        if (countKey) counts[countKey] = n;
      } catch (err) {
        const code = errorCode(err);
        logger.error(`${LOG}: فشلت خطوة`, { step, code, counts });
        try {
          await recordRef.update({ counts: totals(), lastErrorStep: step, lastErrorCode: code });
        } catch (recordErr) {
          logger.error(`${LOG}: فشل تحديث السجل`, { code: errorCode(recordErr) });
        }
        throw new HttpsError("internal", MSG_INCOMPLETE);
      }
    }

    await recordRef.update({ status: "completed", completedAt: serverTimestamp(), counts: totals() });
    logger.info(`${LOG}: خلص`, { source, counts });
    return { deleted: true, counts };
  }

  // {uid, name, createdAtMillis, applications} أو null لو مفيش أي أثر للحساب
  async function describeSeeker(db, uid) {
    const authUser = await findAuthUser(() => getAuth().getUser(uid));
    const [userSnap, profileSnap, recordSnap] = await db.getAll(
      db.collection("users").doc(uid),
      db.collection("job_seekers").doc(uid),
      db.collection("account_deletions").doc(deletionRecordId(uid))
    );
    // حذف بدأ ومكملش: لازم يفضل ممكن إعادته حتى لو المستندات اتمسحت
    const unfinished = recordSnap.get("status") === "started";
    if (!authUser && !userSnap.exists && !profileSnap.exists && !unfinished) return null;
    await assertDeletableSeeker(db, uid, authUser);
    const applications = await db.collection("applications").where("seekerId", "==", uid).count().get();
    const authCreated = Date.parse(authUser?.metadata?.creationTime || "");
    return {
      uid,
      name: cleanName(profileSnap.get("fullName")) || cleanName(userSnap.get("displayName")),
      createdAtMillis: Number.isNaN(authCreated) ? userSnap.get("createdAt")?.toMillis?.() ?? null : authCreated,
      applications: applications.data().count,
    };
  }

  // نفس نمط guardedAdminAction في index.js، بس من غير تسجيل الخطأ نفسه (رسالته ممكن يكون فيها بيانات)
  async function guarded(name, fn) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error(`${LOG}: فشل ${name}`, { code: errorCode(err) });
      throw new HttpsError("internal", "حدثت مشكلة أثناء التنفيذ. يرجى المحاولة مرة أخرى.");
    }
  }

  async function searchUids(db, search) {
    const uids = new Set();
    const addAuth = (user) => user && uids.add(user.uid);
    if (search.includes("@")) {
      const email = search.toLowerCase();
      addAuth(await findAuthUser(() => getAuth().getUserByEmail(email)));
      for (const value of new Set([search, email])) {
        const snap = await db.collection("users").where("email", "==", value).limit(MAX_SEARCH_RESULTS).get();
        snap.docs.forEach((d) => uids.add(d.id));
      }
      return uids;
    }
    const phone = phoneKey(search);
    if (/^\+201[0125]\d{8}$/.test(phone)) {
      addAuth(await findAuthUser(() => getAuth().getUserByPhoneNumber(phone)));
      // رقم التواصل في البروفايل (نفس استعلام وفهرس checkPhoneAlreadyRegistered)، بحسابات الباحثين بس
      const snap = await db.collectionGroup("private").where("phone", "in", phoneVariants(phone)).get();
      snap.docs.map((d) => d.ref.path.split("/")).forEach(([root, uid]) => root === "job_seekers" && uids.add(uid));
      return uids;
    }
    if (UID_PATTERN.test(search)) uids.add(search);
    return uids;
  }

  async function adminFindSeeker(request) {
    assertAdminCaller(request);
    const search = typeof request.data?.search === "string" ? request.data.search.trim() : "";
    if (!search || search.length > 200) {
      throw new HttpsError("invalid-argument", "اكتب البريد الإلكتروني أو رقم الهاتف أو معرّف الحساب.");
    }
    return guarded("adminFindSeeker", async () => {
      const db = getDb();
      const results = [];
      let refused = null;
      for (const uid of [...(await searchUids(db, search))].slice(0, MAX_SEARCH_RESULTS)) {
        try {
          const seeker = await describeSeeker(db, uid);
          if (seeker) results.push(seeker);
        } catch (err) {
          if (!(err instanceof HttpsError)) throw err;
          refused = err; // حساب صاحب عمل أو أدمن: بيتعرض سببه بس لو مفيش باحث مطابق
        }
      }
      if (results.length === 0) throw refused || new HttpsError("not-found", MSG_NOT_FOUND);
      return { results };
    });
  }

  async function adminDeleteSeeker(request) {
    assertAdminCaller(request);
    const uid = typeof request.data?.uid === "string" ? request.data.uid.trim() : "";
    if (!UID_PATTERN.test(uid)) throw new HttpsError("invalid-argument", MSG_NOT_FOUND);
    return guarded("adminDeleteSeeker", async () => {
      const seeker = await describeSeeker(getDb(), uid);
      if (!seeker) throw new HttpsError("not-found", MSG_NOT_FOUND);
      // الاسم، أو الـuid لو الحساب من غير اسم (نفس نمط adminDeleteEmployer)
      if (cleanName(request.data?.confirmName) !== (seeker.name || uid)) {
        throw new HttpsError("failed-precondition", MSG_BAD_CONFIRM);
      }
      return deleteSeeker({ uid, source: "admin" });
    });
  }

  // يوميًا: (1) بيكمّل أي حذف بدأ ومكملش، (2) بيعيد الحذف لأي حساب خلص من أكتر من ساعتين (ينضف الكتابات المتأخرة) وبعدها
  // بيشيل الـuid من السجل ويعلّمه verified.
  async function followUp() {
    const db = getDb();
    const summary = { resumed: 0, verified: 0, failed: 0 };
    const records = (status) => db.collection("account_deletions").where("status", "==", status).limit(MAX_FOLLOW_UPS).get();
    const olderThan = (value, ms) => now() - (value?.toMillis?.() ?? 0) >= ms;
    let started;
    let completed;
    try {
      [started, completed] = await Promise.all([records("started"), records("completed")]);
    } catch (err) {
      logger.error(`${LOG}: فشل جلب السجلات في المتابعة`, { code: errorCode(err) });
      throw new Error("seekerDeletionFollowUp failed to read records");
    }
    const run = async (record, onDone) => {
      try {
        await deleteSeeker({ uid: record.get("uid"), source: "follow-up" });
        await onDone();
      } catch (err) {
        summary.failed += 1;
        logger.error(`${LOG}: فشلت متابعة حذف`, { code: errorCode(err) });
      }
    };
    for (const record of started.docs) {
      if (olderThan(record.get("lastRunAt"), STALE_RUN_MS)) await run(record, async () => void (summary.resumed += 1));
    }
    for (const record of completed.docs) {
      if (!olderThan(record.get("completedAt"), VERIFY_AFTER_MS)) continue;
      await run(record, async () => {
        await record.ref.update({ status: "verified", verifiedAt: serverTimestamp(), uid: deleteField() });
        summary.verified += 1;
      });
    }
    logger.info(`${LOG}: المتابعة اليومية خلصت`, summary);
    return summary;
  }

  return { deleteSeeker, adminFindSeeker, adminDeleteSeeker, followUp };
}

module.exports = { createSeekerDeletion, newApplicantMessage, deletionRecordId };
