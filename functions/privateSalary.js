// أداة مؤقتة للأدمن: نقل الراتب المتوقع المخفي من مستند job_seekers العام لـjob_seekers/{uid}/private/contact، والتراجع عنه.
// بعد ما النقل يخلص الدالة دي وقسمها في لوحة الأدمن بيتمسحوا.
//
// - مخفي = showSalaryToEmployers مش true صراحةً (الحقل الناقص = مخفي). نفس قاعدة web-next/src/lib/seekerContact.ts.
// - الـmode: dry (أعداد بس)، apply (نقل)، verify (كام مستند عام لسه فيه راتب مخفي)، rollback (أعداد بس، والكتابة بـapply: true).
// - المستندين بتوع الباحث الواحد في نفس الـbatch، بشرط إن المستند العام ما اتغيّرش من ساعة ما اتقرا (lastUpdateTime): حفظ
//   الراتب من البروفايل بيكتب في العام دايمًا، فلو الباحث حفظ في نفس اللحظة الصفحة بتتقري من جديد.
// - updatedAt مبيتلمسش (بيحدد ترتيب نتايج البحث عن كوادر وشارة "نشط مؤخرًا").
// - الإعادة آمنة: اللي اتنقل مبيتنقلش تاني. الرد واللوج أعداد بس، من غير أسماء ولا uids ولا مبالغ.
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldPath, FieldValue } = require("firebase-admin/firestore");

const LOG = "adminMigratePrivateSalary";
const FIELD = "expectedSalary";
const MODES = ["dry", "apply", "verify", "rollback"];
const PAGE_SIZE = 200; // كتابتين لكل باحث، فالـbatch 400 كتابة بالكتير (الحد 500)
const MAX_PAGE_ATTEMPTS = 3;
const MSG_FAILED = "حدثت مشكلة أثناء التنفيذ. يرجى المحاولة مرة أخرى، فالإعادة آمنة.";

const hasSalary = (v) => v !== undefined && v !== null && v !== "";

// "move" = راتب مخفي لسه في العام، و"done" = راتب مخفي في الخاص بس، و"nothing" = الباقي (معروض، أو من غير راتب)
function classify(publicData, privateData) {
  if (publicData.showSalaryToEmployers === true) return "nothing";
  if (hasSalary(publicData[FIELD])) return "move";
  if (!(FIELD in publicData) && hasSalary(privateData[FIELD])) return "done";
  return "nothing";
}

// التراجع: أي راتب في الخاص بس. لو الحقل موجود في العام (حتى null) فهو الأحدث وبيتساب.
const canRestore = (publicData, privateData) => !(FIELD in publicData) && hasSalary(privateData[FIELD]);

function createPrivateSalaryMigration({ getDb, logger, assertAdminCaller, deleteField = () => FieldValue.delete(), pageSize = PAGE_SIZE }) {
  async function readPage(db, lastId) {
    let query = db.collection("job_seekers").orderBy(FieldPath.documentId()).select(FIELD, "showSalaryToEmployers").limit(pageSize);
    if (lastId) query = query.startAfter(lastId);
    const { docs } = await query.get();
    if (docs.length === 0) return [];
    const privates = await db.getAll(...docs.map((d) => d.ref.collection("private").doc("contact")), { fieldMask: [FIELD] });
    return docs.map((d, i) => ({ snap: d, publicData: d.data(), privateRef: privates[i].ref, privateData: privates[i].data() || {} }));
  }

  // كل صفحة: عدّ، ولو فيه كتابة batch واحد. visit بترجع اسم العداد، وبتضيف كتابتها على الـbatch لو write
  async function run(db, write, visit) {
    const counts = {};
    let checked = 0;
    let lastId = null;
    for (;;) {
      let page;
      let pageCounts;
      for (let attempt = 1; ; attempt++) {
        page = await readPage(db, lastId);
        pageCounts = {};
        const batch = db.batch();
        let writes = 0;
        for (const seeker of page) {
          const { key, changes } = visit(seeker);
          pageCounts[key] = (pageCounts[key] || 0) + 1;
          if (!write || !changes) continue;
          changes(batch);
          writes++;
        }
        if (writes === 0) break;
        try {
          await batch.commit();
          break;
        } catch (err) {
          // 9 = العام اتغيّر من ساعة ما اتقرا، و5 = مستند اتمسح: الـbatch كله ما اتكتبش، فبنقرا الصفحة من جديد
          if ((err.code !== 9 && err.code !== 5) || attempt >= MAX_PAGE_ATTEMPTS) throw err;
        }
      }
      checked += page.length;
      for (const [key, n] of Object.entries(pageCounts)) counts[key] = (counts[key] || 0) + n;
      if (page.length < pageSize) return { checked, counts };
      lastId = page[page.length - 1].snap.id;
    }
  }

  const visitMove = ({ snap, publicData, privateRef, privateData }) => {
    const key = classify(publicData, privateData);
    if (key !== "move") return { key };
    return {
      key,
      changes: (batch) => {
        batch.set(privateRef, { [FIELD]: publicData[FIELD] }, { merge: true });
        batch.update(snap.ref, { [FIELD]: deleteField() }, { lastUpdateTime: snap.updateTime });
      },
    };
  };

  const visitRestore = ({ snap, publicData, privateRef, privateData }) => {
    if (!canRestore(publicData, privateData)) return { key: "nothing" };
    return {
      key: "restore",
      changes: (batch) => {
        batch.update(snap.ref, { [FIELD]: privateData[FIELD] }, { lastUpdateTime: snap.updateTime });
        batch.update(privateRef, { [FIELD]: deleteField() });
      },
    };
  };

  async function execute(db, mode, applyRollback) {
    if (mode === "rollback") {
      const { checked, counts } = await run(db, applyRollback, visitRestore);
      return { mode, applied: applyRollback, checked, toRestore: counts.restore || 0, nothing: counts.nothing || 0 };
    }
    const applied = mode === "apply";
    const { checked, counts } = await run(db, applied, visitMove);
    if (mode === "verify") return { mode, applied, checked, remaining: counts.move || 0 };
    return { mode, applied, checked, toMove: counts.move || 0, alreadyDone: counts.done || 0, nothing: counts.nothing || 0 };
  }

  async function adminMigratePrivateSalary(request) {
    assertAdminCaller(request);
    const mode = request.data?.mode;
    if (!MODES.includes(mode)) throw new HttpsError("invalid-argument", "طلب غير صالح.");
    try {
      const result = await execute(getDb(), mode, mode === "rollback" && request.data?.apply === true);
      logger.info(LOG, result);
      return result;
    } catch (err) {
      // الكود بس: رسالة خطأ Firestore ممكن يكون فيها مسار المستند (uid)
      logger.error(`${LOG}: فشل التنفيذ`, { mode, code: err.code ?? null });
      throw new HttpsError("internal", MSG_FAILED);
    }
  }

  return { adminMigratePrivateSalary };
}

module.exports = { createPrivateSalaryMigration };
