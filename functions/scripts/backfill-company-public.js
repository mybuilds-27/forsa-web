// ملء company_public/{uid} = { companyKey } للحسابات المرتبطة قبل ما companyAdmin.js يبدأ يكتبها. المصدر: employer_company.
//
// - dry-run هو الافتراضي: بيطبع أعداد بس. الكتابة بـ--apply صريحة بس، والإعادة آمنة (اللي مظبوط بيتساب).
// - كل حساب في transaction بتقرا الربط من جديد، فلو الأدمن فك الربط في نفس اللحظة مفيش مستند قديم بيتكتب.
// - الناتج أعداد بس: مفيش أسماء ولا ids.
//
// التشغيل من Command Prompt (من فولدر functions):
//   set "GOOGLE_APPLICATION_CREDENTIALS=C:\path\to\service-account.json"
//   node scripts\backfill-company-public.js            (dry-run)
//   node scripts\backfill-company-public.js --apply    (كتابة)

async function backfillCompanyPublic(db, { apply = false } = {}) {
  const links = await db.collection("employer_company").get();
  const counts = { links: links.docs.length, invalid: 0, alreadyCorrect: 0, toWrite: 0, written: 0 };
  for (const { id } of links.docs) {
    const outcome = await db.runTransaction(async (tx) => {
      const publicRef = db.collection("company_public").doc(id);
      const [link, pub] = await Promise.all([tx.get(db.collection("employer_company").doc(id)), tx.get(publicRef)]);
      const companyKey = link.exists ? link.get("companyKey") : null;
      if (typeof companyKey !== "string" || !companyKey) return "invalid";
      if (pub.exists && pub.get("companyKey") === companyKey) return "alreadyCorrect";
      if (apply) tx.set(publicRef, { companyKey });
      return "toWrite";
    });
    counts[outcome] += 1;
    if (apply && outcome === "toWrite") counts.written += 1;
  }
  return counts;
}

module.exports = { backfillCompanyPublic };

if (require.main === module) {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error("GOOGLE_APPLICATION_CREDENTIALS مش متظبط — مفيش تشغيل.");
    process.exit(1);
  }
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const apply = process.argv.includes("--apply");
  initializeApp({ credential: applicationDefault() });
  backfillCompanyPublic(getFirestore(), { apply }).then(
    (counts) => console.log(apply ? "apply" : "dry-run", counts),
    (err) => {
      console.error("backfill-company-public failed:", err.message);
      process.exit(1);
    }
  );
}
