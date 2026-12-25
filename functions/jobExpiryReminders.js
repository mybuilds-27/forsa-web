// ═══ employerJobExpiryReminders: تنبيه صاحب العمل قبل انتهاء الوظيفة (خلال 48 ساعة) ═══
// المنطق هنا والتصدير في index.js — نفس نمط submitJobPost.js، والاختبارات في functions/test/jobExpiryReminders.test.js.
//
// - إشعار داخلي + push لكل وظيفة، وإيميل واحد لكل صاحب عمل فيه كل وظايفه.
// - job_expiry_reminders/{jobId} = { expiresAt, notifiedAt, emailedAt }: التنبيه مرة واحدة لكل قيمة expiresAt، فوظيفة
//   اتجددت (تاريخ جديد) بتاخد تنبيه جديد. المجموعة مالهاش قاعدة Firestore، فالمتصفح ممنوع منها تلقائيًا.
// - الإيميل من الحصة المشتركة لغير الأساسي (sendViaResend) وبسقف maxEmails في التشغيل. لو السقف أو الحصة وقفوه، emailedAt
//   بيفضل فاضي وبيتجرب تاني اليوم اللي بعده (الـ48 ساعة بتغطي تشغيلين).
// - اللوج أعداد بس: من غير إيميلات ولا أسماء ولا uid.
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { resolveCompany } = require("./submitJobPost");
const { cairoDateAr } = require("./renewJobPost");

const WINDOW_MS = 48 * 60 * 60 * 1000;
const DASHBOARD_LINK = "/employer?tab=company";
const PUSH_TITLE = "وظيفة قاربت على الانتهاء";
const EMAIL_SUBJECT = "تنبيه: وظائف تنتهي خلال يومين على موقع الشغل";
const EMAIL_INTRO = "تنتهي الوظائف التالية خلال يومين:";
const EMAIL_NOTE =
  "يمكنكم تجديد أي وظيفة من لوحة التحكم ليستمر ظهورها للباحثين عن عمل. يُحتسب التجديد ضمن الحد الشهري للوظائف في باقتكم.";
const EMAIL_CTA = "تجديد الوظائف";
const EMAIL_CTA_LINK = `https://www.elshoghl.com${DASHBOARD_LINK}`;

const greeting = (companyName) => (companyName ? `مرحبًا ${companyName}،` : "مرحبًا،");

// jobs = [{ title, date }]. buildEmailHeader وescapeHtml من index.js (نفس هيدر وتخطيط باقي إيميلات أصحاب العمل)
function buildJobExpiryEmailHtml({ companyName, jobs }, { buildEmailHeader, escapeHtml }) {
  const p = "margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;";
  const jobRows = jobs
    .map(
      (j, i) => `
                      <tr>
                        <td style="padding:10px 0;${i < jobs.length - 1 ? "border-bottom:1px solid #DED2B5;" : ""}font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#14213D;line-height:1.8;text-align:right;">
                          <strong>${escapeHtml(j.title)}</strong>: تنتهي يوم ${escapeHtml(j.date)}
                        </td>
                      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${EMAIL_SUBJECT}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;900&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background-color:#FAF6EC;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#FAF6EC;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:14px;border:1px solid #DED2B5;">
          <tr>
            ${buildEmailHeader()}
          </tr>
          <tr>
            <td style="padding:28px;direction:rtl;text-align:right;">
              <p style="${p}">${escapeHtml(greeting(companyName))}</p>
              <p style="${p}">${EMAIL_INTRO}</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;margin-bottom:18px;">
                <tr>
                  <td style="padding:6px 18px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${jobRows}
                    </table>
                  </td>
                </tr>
              </table>
              <p style="${p}">${EMAIL_NOTE}</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${EMAIL_CTA_LINK}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            ${EMAIL_CTA}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#F1EAD9;text-align:center;border-radius:0 0 14px 14px;">
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;line-height:1.8;">
                فريق الشغل<br>
                <a href="https://www.elshoghl.com" style="color:#14213D;text-decoration:underline;">elshoghl.com</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildJobExpiryEmailText({ companyName, jobs }) {
  return [
    greeting(companyName),
    EMAIL_INTRO,
    ...jobs.map((j) => `- ${j.title}: تنتهي يوم ${j.date}`),
    EMAIL_NOTE,
    "",
    `${EMAIL_CTA}: ${EMAIL_CTA_LINK}`,
    "",
    "فريق الشغل",
    "elshoghl.com",
  ].join("\n");
}

function createEmployerJobExpiryReminders({
  getDb,
  sendEmail, // sendViaResend: true اتبعت، false اترفض، null الحصة خلصت
  sendPush, // sendPushToUser
  isDeliverableEmail,
  buildEmailHeader,
  escapeHtml,
  maxEmails,
  logger,
  now = () => new Date(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
}) {
  const LOG = "employerJobExpiryReminders";
  // كود الخطأ بس: رسالة الخطأ ممكن يكون فيها مسار مستند بالـuid
  const logError = (stage, err) => logger.error(`${LOG}: فشل ${stage}`, { code: (err && err.code) || "unknown" });

  async function isBanned(db, employerId, employer) {
    if (employer.banned === true) return true;
    const { company } = await resolveCompany(db, employerId);
    return company?.banned === true;
  }

  // الإشعار الداخلي والعلامة في transaction واحدة: يا الاتنين يا محدش، ولو الدالة اشتغلت مرتين الإشعار مبيتكررش.
  async function notifyOnce(db, job) {
    const markerRef = db.collection("job_expiry_reminders").doc(job.id);
    return db.runTransaction(async (tx) => {
      const marker = await tx.get(markerRef);
      const sameExpiry = marker.exists && marker.get("expiresAt")?.toMillis() === job.expiresAt.toMillis();
      if (sameExpiry && marker.get("notifiedAt")) return { notified: false, emailed: !!marker.get("emailedAt") };
      tx.set(db.collection("notifications").doc(), {
        userId: job.employerId,
        type: "job_expiring",
        message: job.message,
        link: DASHBOARD_LINK,
        read: false,
        createdAt: serverTimestamp(),
      });
      tx.set(markerRef, { expiresAt: job.expiresAt, notifiedAt: serverTimestamp(), emailedAt: null });
      return { notified: true, emailed: false };
    });
  }

  return async function run() {
    const db = getDb();
    const nowMs = now().getTime();
    const counts = { jobsFound: 0, notificationsSent: 0, emailsSent: 0, emailsSkippedByQuotaOrCap: 0, emailsFailed: 0, employersWithoutEmail: 0 };

    let jobs;
    try {
      const snap = await db
        .collection("job_posts")
        .where("expiresAt", ">", Timestamp.fromMillis(nowMs))
        .where("expiresAt", "<=", Timestamp.fromMillis(nowMs + WINDOW_MS))
        .get();
      jobs = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((j) => j.isActive === true && j.deactivatedByBan !== true && typeof j.employerId === "string" && j.employerId)
        .sort((a, b) => a.expiresAt.toMillis() - b.expiresAt.toMillis());
    } catch (err) {
      logError("جلب الوظايف", err);
      return counts;
    }

    // الترتيب بأقرب انتهاء، فلو السقف خلص الأولوية للي مش هيلحق تشغيل تاني
    const byEmployer = new Map();
    for (const j of jobs) {
      const date = cairoDateAr(j.expiresAt.toMillis());
      const title = (typeof j.title === "string" && j.title.trim()) || "وظيفة";
      const job = { ...j, title, date, message: `تنتهي وظيفة "${title}" يوم ${date}. يمكنكم تجديدها من لوحة التحكم.` };
      if (!byEmployer.has(j.employerId)) byEmployer.set(j.employerId, []);
      byEmployer.get(j.employerId).push(job);
    }

    let quotaStopped = false;
    for (const [employerId, employerJobs] of byEmployer) {
      try {
        const employerSnap = await db.collection("employers").doc(employerId).get();
        const employer = employerSnap.exists ? employerSnap.data() : {};
        if (await isBanned(db, employerId, employer)) continue;
        counts.jobsFound += employerJobs.length;

        const toEmail = [];
        for (const job of employerJobs) {
          try {
            const { notified, emailed } = await notifyOnce(db, job);
            if (!emailed) toEmail.push(job);
            if (!notified) continue;
            counts.notificationsSent += 1;
            await sendPush({ userId: employerId, title: PUSH_TITLE, body: job.message, link: DASHBOARD_LINK });
          } catch (err) {
            logError("إرسال إشعار", err);
          }
        }
        if (toEmail.length === 0) continue;

        const userSnap = await db.collection("users").doc(employerId).get();
        const email = userSnap.exists ? userSnap.get("email") : null;
        if (!isDeliverableEmail(email)) {
          counts.employersWithoutEmail += 1;
          continue;
        }
        if (quotaStopped || counts.emailsSent >= maxEmails) {
          counts.emailsSkippedByQuotaOrCap += 1;
          continue;
        }

        const companyName = typeof employer.companyName === "string" ? employer.companyName.trim() : "";
        const content = { companyName, jobs: toEmail };
        const delivered = await sendEmail({
          to: email,
          subject: EMAIL_SUBJECT,
          html: buildJobExpiryEmailHtml(content, { buildEmailHeader, escapeHtml }),
          text: buildJobExpiryEmailText(content),
          logPrefix: LOG,
        });
        if (delivered === null) {
          quotaStopped = true;
          counts.emailsSkippedByQuotaOrCap += 1;
          continue;
        }
        if (delivered !== true) {
          counts.emailsFailed += 1;
          continue;
        }
        counts.emailsSent += 1;
        const batch = db.batch();
        toEmail.forEach((job) => batch.update(db.collection("job_expiry_reminders").doc(job.id), { emailedAt: serverTimestamp() }));
        await batch.commit();
      } catch (err) {
        // مشكلة مع صاحب عمل واحد متوقفش الباقي
        logError("معالجة صاحب عمل", err);
      }
    }

    logger.info(`${LOG}: خلص`, counts);
    return counts;
  };
}

module.exports = { createEmployerJobExpiryReminders, buildJobExpiryEmailHtml, buildJobExpiryEmailText, EMAIL_SUBJECT };
