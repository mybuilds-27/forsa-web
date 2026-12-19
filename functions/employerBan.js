// ═══ حظر/فك حظر حساب صاحب عمل واحد (المرحلة 2، الخطوة 3.4) ═══
// المنطق اللي كان جوه adminSetEmployerBanned في index.js، اتنقل هنا من غير أي تغيير في السلوك عشان حظر الشركة
// (adminSetCompanyBanned في companyAdmin.js) يطبّق نفس الحظر بالظبط على كل حساب فيها. index.js بيمرر getFirestore
// وgetAuth وFieldValue الحقيقيين؛ الاختبارات (test/employerBan.test.js + test/banSuite.js) بتمرر Firestore وAuth وهميين.
//
// حظر: banned: true + bannedAt على employers/{uid} (قواعد Firestore بتمنع المحظور من نشر/تعديل الوظايف بناءً عليه)، +
// إيقاف كل وظايفه النشطة (بتتعلّم deactivatedByBan: true ويتشال التمييز)، + تعطيل حسابه في Auth وإبطال جلساته.
// فك الحظر: Auth الأول، وبعدين العلامة، وبعدين ترجيع الوظايف المعلّمة بس (اللي انتهت بتتشال علامتها وتفضل واقفة).
// الترتيب مقصود: في الحظر العلامة الأول (القواعد تقفل النشر فورًا) وآخر حاجة Auth.

const ADMIN_BATCH_SIZE = 400;

function createEmployerBan({ getDb, getAuth, serverTimestamp, deleteField, now = () => Date.now() }) {
  async function updateInChunks(db, updates) {
    for (let i = 0; i < updates.length; i += ADMIN_BATCH_SIZE) {
      const batch = db.batch();
      updates.slice(i, i + ADMIN_BATCH_SIZE).forEach(([ref, data]) => batch.update(ref, data));
      await batch.commit();
    }
  }

  function isJobExpired(job, nowMs) {
    return !!job.expiresAt && job.expiresAt.toMillis() <= nowMs;
  }

  // هل للحساب مستخدم في Auth؟ (نفس اللي loadEmployerForAdminAction في index.js بيعمله)
  async function authUserExists(uid) {
    try {
      await getAuth().getUser(uid);
      return true;
    } catch (err) {
      if (err.code !== "auth/user-not-found") throw err;
      return false;
    }
  }

  // options.authUserExists: لو المنادي عارفه (adminSetEmployerBanned بيعرفه من loadEmployerForAdminAction) بيتبعت،
  // وإلا بيتجاب من Auth هنا.
  async function setEmployerBannedCore(employerId, banned, options = {}) {
    const db = getDb();
    const ref = db.collection("employers").doc(employerId);
    const hasAuthUser = typeof options.authUserExists === "boolean" ? options.authUserExists : await authUserExists(employerId);
    const jobsSnap = await db.collection("job_posts").where("employerId", "==", employerId).get();

    if (banned) {
      await ref.update({ banned: true, bannedAt: serverTimestamp() });
      const updates = jobsSnap.docs
        .filter((d) => d.data().isActive === true)
        .map((d) => [d.ref, { isActive: false, featured: false, featuredByAdmin: false, deactivatedByBan: true }]);
      await updateInChunks(db, updates);
      if (hasAuthUser) {
        await getAuth().updateUser(employerId, { disabled: true });
        await getAuth().revokeRefreshTokens(employerId);
      }
      return { banned: true, jobsDeactivated: updates.length };
    }

    if (hasAuthUser) {
      await getAuth().updateUser(employerId, { disabled: false });
    }
    await ref.update({ banned: false, bannedAt: deleteField() });
    const nowMs = now();
    const updates = [];
    let jobsSkippedExpired = 0;
    for (const d of jobsSnap.docs) {
      const job = d.data();
      if (job.deactivatedByBan !== true) continue;
      if (isJobExpired(job, nowMs)) {
        jobsSkippedExpired += 1;
        updates.push([d.ref, { deactivatedByBan: deleteField() }]);
      } else {
        updates.push([d.ref, { isActive: true, deactivatedByBan: deleteField() }]);
      }
    }
    await updateInChunks(db, updates);
    return { banned: false, jobsReactivated: updates.length - jobsSkippedExpired, jobsSkippedExpired };
  }

  return { setEmployerBannedCore, authUserExists };
}

// handler الـcallable adminSetEmployerBanned بنفس خطوات index.js القديمة بالظبط: فحص الأدمن، ثم banned، ثم
// guardedAdminAction وloadEmployerForAdminAction (نفس الدوال اللي في index.js)، ثم الحظر نفسه.
function createAdminSetEmployerBanned({ assertAdminCaller, guardedAdminAction, loadEmployerForAdminAction, getDb, HttpsError, core }) {
  return async (request) => {
    assertAdminCaller(request);
    const banned = request.data?.banned;
    if (typeof banned !== "boolean") {
      throw new HttpsError("invalid-argument", "banned لازم يكون true أو false");
    }
    return guardedAdminAction("adminSetEmployerBanned", async () => {
      const db = getDb();
      const { employerId, authUserExists } = await loadEmployerForAdminAction(db, request.data?.employerId);
      return core(employerId, banned, { authUserExists });
    });
  };
}

module.exports = { createEmployerBan, createAdminSetEmployerBanned, ADMIN_BATCH_SIZE };
