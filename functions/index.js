const { setGlobalOptions } = require("firebase-functions");
const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { getStorage } = require("firebase-admin/storage");
const { getMessaging } = require("firebase-admin/messaging");
const { runArticlePush, isDeadTokenError } = require("./articlePush");
const { createSubmitJobPost, postIndexNow } = require("./submitJobPost");
const { createRenewJobPost } = require("./renewJobPost");
const { createEmployerJobExpiryReminders } = require("./jobExpiryReminders");
const { createCompanyAdmin, removeEmployerFromCompany } = require("./companyAdmin");
const { createEmployerBan, createAdminSetEmployerBanned } = require("./employerBan");
const { createSeekerDeletion, newApplicantMessage } = require("./seekerDeletion");
const { createPrivateSalaryMigration } = require("./privateSalary");
const { createCompanyLinks, createWebRiskCheck, deleteCompanyLinks, isNewPendingWebsite } = require("./companyLinks");

// نفس القايمة المستخدمة في web-next (Navbar.tsx وadmin/page.tsx وpage.tsx) لتحديد حسابات
// الأدمن — هنا بنستخدمها لتحويل الإيميل لـuid عشان نبعت إشعار داخلي (notifications collection
// بتتفلتر بـuserId مش إيميل).
const ADMIN_EMAILS = ["elshoghl27@gmail.com", "mohamedzakaria2727@gmail.com"];

// For cost control, you can set the maximum number of containers that can be
// running at the same time. This helps mitigate the impact of unexpected
// traffic spikes by instead downgrading performance. This limit is a
// per-function limit. You can override the limit for each function using the
// `maxInstances` option in the function's options.
setGlobalOptions({ maxInstances: 10 });

initializeApp();

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

// هيدر موحّد لكل قوالب الإيميل — لوجو PNG بدل النص، لأن بعض عملاء البريد (خصوصًا نسخ
// أوت لوك القديمة) مش بيدعموا الخطوط المرفوعة (Cairo/Tajawal) ولا SVG، فالنص كان بيظهر
// بخط النظام الافتراضي بلا هوية بصرية واضحة. الصورة مستضافة على نفس دومين الموقع
// (public/email-logo.png)، خلفية شفافة عشان تناسب أي لون هيدر.
function buildEmailHeader() {
  return `
            <td style="background-color:#14213D;padding:24px 28px;text-align:center;border-radius:14px 14px 0 0;">
              <img src="https://www.elshoghl.com/email-logo.png" width="160" height="40" alt="الشغل" style="display:block;margin:0 auto;border:0;outline:none;" />
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;color:#E8A33D;font-size:13px;margin-top:8px;">موقع توظيف مصري</div>
            </td>`;
}

function buildInvitationEmailHtml({ companyName, jobTitle, jobLink }) {
  const safeCompany = escapeHtml(companyName);
  const safeJobTitle = escapeHtml(jobTitle);

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>دعوة للتقديم</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                عندك دعوة جديدة للتقديم على وظيفة:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;margin-bottom:24px;">
                <tr>
                  <td style="padding:16px 18px;direction:rtl;text-align:right;">
                    <div style="font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:16px;font-weight:700;color:#14213D;margin-bottom:8px;">
                      ${safeJobTitle}
                    </div>
                    <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#4A5568;">
                      من شركة <strong style="color:#14213D;">${safeCompany}</strong>
                    </div>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${jobLink}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            عرض الوظيفة والتقديم عليها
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildInvitationEmailText({ companyName, jobTitle, jobLink }) {
  return [
    `عندك دعوة جديدة للتقديم على وظيفة "${jobTitle}" من شركة ${companyName}.`,
    "",
    `اعرض الوظيفة وقدّم عليها من هنا: ${jobLink}`,
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

// بلاغ عن شركة (type: "company" في job_reports، من صفحة الشركة) بيستخدم نفس الإيميل بنصوص الشركة. بلاغ الوظيفة هو الافتراضي.
const JOB_REPORT_COPY = {
  title: "بلاغ عن وظيفة",
  intro: "بلاغ جديد من زائر عن وظيفة",
  button: "عرض الوظيفة",
  textLink: "اعرض الوظيفة من هنا",
};
const COMPANY_REPORT_COPY = {
  title: "بلاغ عن شركة",
  intro: "بلاغ جديد من زائر عن شركة",
  button: "عرض صفحة الشركة",
  textLink: "اعرض صفحة الشركة من هنا",
};

function buildJobReportEmailHtml({ jobTitle, reason, details, jobLink, copy = JOB_REPORT_COPY }) {
  const safeJobTitle = escapeHtml(jobTitle);
  const safeReason = escapeHtml(reason);
  const safeDetails = escapeHtml(details || "");

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${copy.title}</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                🚩 ${copy.intro} على الموقع:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;margin-bottom:20px;">
                <tr>
                  <td style="padding:16px 18px;direction:rtl;text-align:right;">
                    <div style="font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:16px;font-weight:700;color:#14213D;margin-bottom:10px;">
                      ${safeJobTitle}
                    </div>
                    <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#4A5568;margin-bottom:${safeDetails ? "8px" : "0"};">
                      السبب: <strong style="color:#B03A14;">${safeReason}</strong>
                    </div>
                    ${
                      safeDetails
                        ? `<div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:13.5px;color:#4A5568;line-height:1.7;white-space:pre-wrap;">${safeDetails}</div>`
                        : ""
                    }
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${jobLink}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            ${copy.button}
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildJobReportEmailText({ jobTitle, reason, details, jobLink, copy = JOB_REPORT_COPY }) {
  return [
    `${copy.intro} "${jobTitle}".`,
    `السبب: ${reason}`,
    ...(details ? ["", `تفاصيل إضافية: ${details}`] : []),
    "",
    `${copy.textLink}: ${jobLink}`,
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

// برامج البريد بتحوّل أي رابط مكتوب نص للينك لوحدها، والموقع ده لسه ماتراجعش. مسافة صفرية العرض قبل :// وكل نقطة بتمنع ده،
// والرابط بيبان زي ما هو.
function unlinkedUrl(url) {
  return String(url).replace(/:\/\/|\./g, "\u200B$&");
}

const WEBSITE_REVIEW_LINK = "https://www.elshoghl.com/admin";

function buildWebsitePendingEmailHtml({ companyName, websiteURL }) {
  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>رابط موقع بانتظار المراجعة</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                أضافت شركة رابطًا لموقعها الإلكتروني، ولن يظهر للزوار قبل الموافقة عليه:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;margin-bottom:20px;">
                <tr>
                  <td style="padding:16px 18px;direction:rtl;text-align:right;">
                    <div style="font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:16px;font-weight:700;color:#14213D;margin-bottom:10px;">
                      ${escapeHtml(companyName)}
                    </div>
                    <div dir="ltr" style="font-family:Tahoma,Arial,sans-serif;font-size:14px;color:#4A5568;text-align:left;word-break:break-all;">${escapeHtml(unlinkedUrl(websiteURL))}</div>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${WEBSITE_REVIEW_LINK}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            مراجعة الرابط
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildWebsitePendingEmailText({ companyName, websiteURL }) {
  return [
    "أضافت شركة رابطًا لموقعها الإلكتروني، ولن يظهر للزوار قبل الموافقة عليه.",
    "",
    `الشركة: ${companyName}`,
    `الرابط: ${unlinkedUrl(websiteURL)}`,
    "",
    `مراجعة الرابط: ${WEBSITE_REVIEW_LINK}`,
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

function buildPremiumExpiryEmailHtml({ employers }) {
  const rows = employers
    .map(
      (e) => `
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #DED2B5;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#14213D;text-align:right;">
                    ${escapeHtml(e.companyName)}
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #DED2B5;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:${e.daysLeft < 0 ? "#B03A14" : "#8A570D"};text-align:left;white-space:nowrap;">
                    ${e.daysLeft < 0 ? `منتهية من ${Math.abs(e.daysLeft)} يوم` : e.daysLeft === 0 ? "بتنتهي النهاردة" : `باقي ${e.daysLeft} يوم`}
                  </td>
                </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>باقات مدفوعة قربت تخلص</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                ⏰ الباقات المدفوعة دي قربت تخلص (أو خلصت) — لازم تتابعها:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;padding:4px 18px;">
                ${rows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#F1EAD9;text-align:center;border-radius:0 0 14px 14px;">
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildPremiumExpiryEmailText({ employers }) {
  return [
    "الباقات المدفوعة دي قربت تخلص (أو خلصت) — لازم تتابعها:",
    "",
    ...employers.map(
      (e) =>
        `- ${e.companyName}: ${
          e.daysLeft < 0 ? `منتهية من ${Math.abs(e.daysLeft)} يوم` : e.daysLeft === 0 ? "بتنتهي النهاردة" : `باقي ${e.daysLeft} يوم`
        }`
    ),
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

// إيميل منفصل عن التذكير أعلاه — بيتبعت بس للشركات اللي خلصت باقتها فعليًا واترجعت للمجانية
// أوتوماتيكيًا (شوف exports.premiumExpiryReminders)، مش لسه قربت.
function buildPremiumDowngradedEmailHtml({ employers }) {
  const rows = employers
    .map(
      (e) => `
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #DED2B5;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#14213D;text-align:right;">
                    ${escapeHtml(e.companyName)}
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #DED2B5;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#B03A14;text-align:left;white-space:nowrap;">
                    منتهية من ${Math.abs(e.daysLeft)} يوم
                  </td>
                </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>رجوع تلقائي للباقة المجانية</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                ↩️ تم إرجاع الشركات دي للباقة المجانية تلقائيًا بعد انتهاء 3 شهور:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;padding:4px 18px;">
                ${rows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#F1EAD9;text-align:center;border-radius:0 0 14px 14px;">
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildPremiumDowngradedEmailText({ employers }) {
  return [
    "تم إرجاع الشركات دي للباقة المجانية تلقائيًا بعد انتهاء 3 شهور:",
    "",
    ...employers.map((e) => `- ${e.companyName}: منتهية من ${Math.abs(e.daysLeft)} يوم`),
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

function buildDailySummaryEmailHtml({ totalCount, jobs }) {
  const jobRows = jobs
    .map(
      (j) => `
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #DED2B5;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#14213D;text-align:right;">
                    ${escapeHtml(j.title)}
                  </td>
                  <td style="padding:10px 0;border-bottom:1px solid #DED2B5;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;color:#4A5568;text-align:left;white-space:nowrap;">
                    ${j.count}
                  </td>
                </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ملخص المرشحين اليومي</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                عدد المرشحين الجدد على وظائفك خلال آخر 24 ساعة: <strong>${totalCount}</strong>
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;margin-bottom:24px;">
                <tr>
                  <td style="padding:6px 18px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${jobRows}
                    </table>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="https://www.elshoghl.com/employer" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            عرض التفاصيل من لوحة الشركة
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildDailySummaryEmailText({ totalCount, jobs }) {
  return [
    `عدد المرشحين الجدد على وظائفك خلال آخر 24 ساعة: ${totalCount}`,
    "",
    ...jobs.map((j) => `- ${j.title}: ${j.count}`),
    "",
    "عرض التفاصيل من لوحة الشركة: https://www.elshoghl.com/employer",
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

// لازم يفضل متطابق مع JOB_TYPE_LABELS في web-next/src/lib/jobCardStyles.ts
const JOB_TYPE_LABELS = {
  full_time: "دوام كامل",
  part_time: "دوام جزئي",
  remote: "عن بعد",
  freelance: "فريلانس",
};

function jobTypeLabel(jobType) {
  return JOB_TYPE_LABELS[jobType] || jobType || "";
}

// لازم يفضل متطابق مع APPLICATION_STATUS_LABELS في web-next/src/lib/jobCardStyles.ts
const APPLICATION_STATUS_LABELS = {
  submitted: "تقديم",
  shortlisted: "قيد المراجعة",
  interview: "مقابلة",
  accepted: "قبول",
  rejected: "رفض",
};

const APPLICATION_STATUS_MESSAGES = {
  submitted: (jobTitle, companyName) => `تقديمك على وظيفة "${jobTitle}" من ${companyName} رجع لحالة "تقديم".`,
  shortlisted: (jobTitle, companyName) => `تقديمك على وظيفة "${jobTitle}" من ${companyName} بقى قيد المراجعة.`,
  interview: (jobTitle, companyName) => `مبروك! ${companyName} عايزة تعمل معاك مقابلة على وظيفة "${jobTitle}".`,
  accepted: (jobTitle, companyName) => `مبروك! اتقبلت على وظيفة "${jobTitle}" من ${companyName}.`,
  rejected: (jobTitle, companyName) => `للأسف، ${companyName} قررت المتابعة مع مرشح تاني لوظيفة "${jobTitle}". فيه فرص تانية كتير مستنياك على الموقع.`,
};

function buildStatusUpdateEmailHtml({ jobTitle, companyName, status, jobLink }) {
  const safeMessage = escapeHtml(
    (APPLICATION_STATUS_MESSAGES[status] || APPLICATION_STATUS_MESSAGES.submitted)(jobTitle, companyName)
  );
  const statusLabel = escapeHtml(APPLICATION_STATUS_LABELS[status] || status);

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>تحديث حالة تقديمك</title>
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
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
                <tr>
                  <td style="background-color:#F1EAD9;border-radius:999px;padding:5px 14px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:13px;font-weight:700;color:#14213D;">
                    الحالة الجديدة: ${statusLabel}
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 24px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                ${safeMessage}
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${jobLink}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            عرض الوظيفة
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildStatusUpdateEmailText({ jobTitle, companyName, status, jobLink }) {
  const message = (APPLICATION_STATUS_MESSAGES[status] || APPLICATION_STATUS_MESSAGES.submitted)(jobTitle, companyName);
  return [
    message,
    "",
    `اعرض الوظيفة من هنا: ${jobLink}`,
    "",
    "الشغل — موقع توظيف مصري · elshoghl.com",
  ].join("\n");
}

function buildJobRowHtml(j, ctaLabel) {
  const meta = [j.companyName, j.governorate, jobTypeLabel(j.jobType)].filter(Boolean).map(escapeHtml).join(" · ");
  return `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1EAD9;border-radius:10px;margin-bottom:12px;">
                  <tr>
                    <td style="padding:14px 16px;direction:rtl;text-align:right;">
                      <div style="font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:15px;font-weight:700;color:#14213D;margin-bottom:6px;">
                        ${escapeHtml(j.title)}
                      </div>
                      <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:13px;color:#4A5568;margin-bottom:10px;">
                        ${meta}
                      </div>
                      <a href="https://www.elshoghl.com/jobs/${j.id}" target="_blank" style="display:inline-block;padding:8px 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:13px;font-weight:700;color:#ffffff;background-color:#14213D;text-decoration:none;border-radius:6px;">
                        ${ctaLabel}
                      </a>
                    </td>
                  </tr>
                </table>`;
}

function buildWeeklyDigestEmailHtml({ newJobs, savedJobs, unsubscribeUrl }) {
  const newJobsHtml = newJobs.map((j) => buildJobRowHtml(j, "قدّم الآن")).join("");
  const savedJobsHtml =
    savedJobs.length > 0
      ? `
              <p style="margin:26px 0 12px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#14213D;">
                متنساش، وظايفك المحفوظة لسه متاحة:
              </p>
              ${savedJobs.map((j) => buildJobRowHtml(j, "عرض الوظيفة")).join("")}`
      : "";

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>وظايف جديدة تناسبك</title>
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
              <p style="margin:0 0 18px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#14213D;line-height:1.8;">
                لقينالك ${newJobs.length} وظيفة جديدة تناسب تخصصك الأسبوع ده:
              </p>
              ${newJobsHtml}
              ${savedJobsHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#F1EAD9;text-align:center;border-radius:0 0 14px 14px;">
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;margin-bottom:8px;">
                الشغل — موقع توظيف مصري ·
                <a href="https://www.elshoghl.com" style="color:#14213D;text-decoration:underline;">elshoghl.com</a>
              </div>
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:11.5px;color:#4A5568;">
                <a href="${unsubscribeUrl}" style="color:#4A5568;text-decoration:underline;">إلغاء الاشتراك من الإيميلات دي</a>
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

function buildWeeklyDigestEmailText({ newJobs, savedJobs, unsubscribeUrl }) {
  const lines = [
    `لقينالك ${newJobs.length} وظيفة جديدة تناسب تخصصك الأسبوع ده:`,
    "",
    ...newJobs.map(
      (j) =>
        `- ${j.title} (${[j.companyName, j.governorate, jobTypeLabel(j.jobType)].filter(Boolean).join(" · ")}): https://www.elshoghl.com/jobs/${j.id}`
    ),
  ];
  if (savedJobs.length > 0) {
    lines.push("", "متنساش، وظايفك المحفوظة لسه متاحة:", "");
    lines.push(...savedJobs.map((j) => `- ${j.title}: https://www.elshoghl.com/jobs/${j.id}`));
  }
  lines.push("", "الشغل — موقع توظيف مصري · elshoghl.com", "", `إلغاء الاشتراك من الإيميلات دي: ${unsubscribeUrl}`);
  return lines.join("\n");
}

function buildSignupReminderEmailHtml({ userType, ctaLink }) {
  const isEmployer = userType === "employer";
  const heading = isEmployer ? "أكمل بيانات شركتك لنشر أول وظيفة" : "محتاج مساعدة تكمّل بروفايلك؟";
  const body = isEmployer
    ? "سجّلت الدخول إلى موقع الشغل، ولم تكمل بيانات شركتك بعد. تستغرق هذه الخطوة دقائق، وبعدها يمكنك نشر أول وظيفة والوصول إلى مرشحين مناسبين."
    : "لاحظنا إنك سجّلت دخول على موقع الشغل بس لسه ما استكملتش بروفايلك. باقيلك دقيقة بس عشان تقدر تتصفح وتقدّم على الوظائف المناسبة ليك.";
  const ctaLabel = isEmployer ? "أكمل بيانات الشركة" : "كمّل بروفايلك";

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${heading}</title>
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
              <div style="font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:18px;font-weight:700;color:#14213D;margin-bottom:14px;">
                ${heading}
              </div>
              <p style="margin:0 0 24px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#4A5568;line-height:1.8;">
                ${body}
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${ctaLink}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            ${ctaLabel}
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildSignupReminderEmailText({ userType, ctaLink }) {
  const isEmployer = userType === "employer";
  const heading = isEmployer ? "أكمل بيانات شركتك لنشر أول وظيفة" : "محتاج مساعدة تكمّل بروفايلك؟";
  const body = isEmployer
    ? "سجّلت الدخول إلى موقع الشغل، ولم تكمل بيانات شركتك بعد. تستغرق هذه الخطوة دقائق، وبعدها يمكنك نشر أول وظيفة والوصول إلى مرشحين مناسبين."
    : "لاحظنا إنك سجّلت دخول على موقع الشغل بس لسه ما استكملتش بروفايلك. باقيلك دقيقة بس.";
  const ctaLine = isEmployer ? `أكمل بيانات الشركة من هنا: ${ctaLink}` : `كمّل من هنا: ${ctaLink}`;
  return [heading, "", body, "", ctaLine, "", "الشغل — موقع توظيف مصري · elshoghl.com"].join("\n");
}

function buildFirstJobReminderEmailHtml({ ctaLink }) {
  const heading = "انشر وظيفتك الأولى على موقع الشغل";
  const body =
    "أكملت بيانات شركتك على موقع الشغل قبل أيام، ولم تنشر وظيفتك الأولى بعد. النشر دون رسوم ويستغرق دقائق.";

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${heading}</title>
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
              <div style="font-family:'Cairo',Tahoma,Arial,sans-serif;font-size:18px;font-weight:700;color:#14213D;margin-bottom:14px;">
                ${heading}
              </div>
              <p style="margin:0 0 24px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:15px;color:#4A5568;line-height:1.8;">
                ${body}
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="border-radius:8px;background-color:#14213D;">
                          <a href="${ctaLink}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                            انشر وظيفتك الأولى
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
              <div style="font-family:'Tajawal',Tahoma,Arial,sans-serif;font-size:12px;color:#4A5568;">
                الشغل — موقع توظيف مصري ·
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

function buildFirstJobReminderEmailText({ ctaLink }) {
  const heading = "انشر وظيفتك الأولى على موقع الشغل";
  const body =
    "أكملت بيانات شركتك على موقع الشغل قبل أيام، ولم تنشر وظيفتك الأولى بعد. النشر دون رسوم ويستغرق دقائق.";
  return [heading, "", body, "", `انشر وظيفتك الأولى من هنا: ${ctaLink}`, "", "الشغل — موقع توظيف مصري · elshoghl.com"].join("\n");
}

function unsubscribePageHtml({ success, message }) {
  const title = success ? "تم إلغاء الاشتراك" : "حصلت مشكلة";
  const body = success
    ? "تم إيقاف إيميلات الوظائف الأسبوعية بنجاح. لسه هتوصلك إيميلات مهمة تانية زي تحديثات حالة تقديماتك."
    : message || "حصلت مشكلة، حاول تاني لاحقًا.";
  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
</head>
<body style="margin:0;padding:40px 20px;background-color:#FAF6EC;font-family:Tahoma,Arial,sans-serif;text-align:center;">
  <div style="max-width:420px;margin:0 auto;background:#fff;border:1px solid #DED2B5;border-radius:14px;padding:32px 24px;">
    <div style="font-size:22px;font-weight:900;color:#14213D;margin-bottom:12px;">الشغل</div>
    <h2 style="color:#14213D;margin:0 0 12px;">${title}</h2>
    <p style="color:#4A5568;line-height:1.8;margin:0;">${body}</p>
    <a href="https://www.elshoghl.com" style="display:inline-block;margin-top:20px;padding:10px 24px;background:#14213D;color:#fff;text-decoration:none;border-radius:8px;">رجوع للموقع</a>
  </div>
</body>
</html>`;
}

// بترجّع true لو Resend قبل الإيميل، وfalse لو رد بخطأ HTTP (بيتسجّل زي الأول)، وnull لو اتوقف عشان الحصة.
// لو الطلب نفسه فشل (شبكة) الخطأ بيتعدّى للمستدعي زي الأول.
// حماية حصة Resend: عدّاد يومي وشهري في email_quota (بيتكتب من هنا بس بالـAdmin SDK). أي إيميل "غير أساسي"
// (الافتراضي — ملخصات وتذكيرات ودعوات وتحديث حالة) بيتوقف لو العدّاد اليومي أو الشهري وصل الحد، و"الأساسي"
// (إيميلات الأدمن، وأي إيميل أمان/تأكيد لو اتضاف هنا) بيفضل يتبعت ويتحسب في العدّاد. اليوم والشهر بتوقيت UTC.
// الفحص قبل الإرسال والزيادة بعد النجاح، فإيميلات متزامنة ممكن تعدّي الحد بكام إيميل — مقبول كهامش.
// الحدود أقل من حد Resend (100 يوميًا / 3000 شهريًا) بهامش كبير: آخر 30 يوم كان فيه حوالي 72 حساب جديد يوميًا
// (منهم حوالي 65 بإيميل حقيقي)، وإيميلات تأكيد الحساب من Firebase Auth بتاخد معظم الحصة اليومية ومش بتعدّي على
// العدّاد ده، فلازم يفضل لها مساحة.
const EMAIL_DAILY_NON_ESSENTIAL_LIMIT = 15;
const EMAIL_MONTHLY_NON_ESSENTIAL_LIMIT = 400;

function emailQuotaRefs() {
  const iso = new Date().toISOString();
  const quota = getFirestore().collection("email_quota");
  return { day: quota.doc(`day-${iso.slice(0, 10)}`), month: quota.doc(`month-${iso.slice(0, 7)}`) };
}

// بيرجّع true لو اتبعت، false لو Resend رفض، وnull لو اتوقف عشان الحصة (غير أساسي بس).
async function sendViaResend({ to, subject, html, text, logPrefix, essential = false }) {
  const { day, month } = emailQuotaRefs();
  if (!essential) {
    try {
      const [daySnap, monthSnap] = await getFirestore().getAll(day, month);
      const dayCount = daySnap.exists ? daySnap.get("count") || 0 : 0;
      const monthCount = monthSnap.exists ? monthSnap.get("count") || 0 : 0;
      if (dayCount >= EMAIL_DAILY_NON_ESSENTIAL_LIMIT || monthCount >= EMAIL_MONTHLY_NON_ESSENTIAL_LIMIT) {
        logger.warn(
          `${logPrefix}: اتوقف الإرسال (حصة الإيميلات غير الأساسية) — اليوم ${dayCount}/${EMAIL_DAILY_NON_ESSENTIAL_LIMIT}، الشهر ${monthCount}/${EMAIL_MONTHLY_NON_ESSENTIAL_LIMIT}`
        );
        return null;
      }
    } catch (err) {
      // لو قراءة العدّاد نفسها فشلت منقفلش الإرسال كله — بنكمّل ونسجّل
      logger.error(`${logPrefix}: فشل قراءة عدّاد حصة الإيميلات، هيتبعت من غير فحص`, err);
    }
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY.value()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: "الشغل <noreply@elshoghl.com>", to, subject, html, text }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    logger.error(`${logPrefix}: فشل إرسال الإيميل عبر Resend (HTTP ${res.status})`, errBody);
    return false;
  }

  // كل إيميل اتبعت (أساسي أو لأ) بيتحسب، عدد المستلمين مش عدد الطلبات (Resend بيحسب بالمستلم)
  const recipients = Array.isArray(to) ? to.length : 1;
  try {
    const batch = getFirestore().batch();
    batch.set(day, { count: FieldValue.increment(recipients) }, { merge: true });
    batch.set(month, { count: FieldValue.increment(recipients) }, { merge: true });
    await batch.commit();
  } catch (err) {
    logger.error(`${logPrefix}: اتبعت الإيميل بس فشل تحديث عدّاد الحصة`, err);
  }
  return true;
}

// إيميل يستاهل نحاول نبعتله: مش الإيميل الداخلي الوهمي لحسابات التليفون (phone+...@elshoghl.internal،
// نفس تعريف RegisterForm.tsx) وبشكل إيميل بسيط صالح (@ ونقطة بعدها).
function isDeliverableEmail(email) {
  if (typeof email !== "string") return false;
  const value = email.trim().toLowerCase();
  if (value.endsWith("@elshoghl.internal") || value.includes("phone+")) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// seekerId اختياري: الباحث اللي الإشعار عنه (مش المستلم)، عشان seekerDeletion.js يلاقيه ويشيل اسمه لو حسابه اتحذف
async function createNotification({ userId, type, message, link, seekerId }) {
  try {
    await getFirestore().collection("notifications").add({
      userId,
      type,
      message,
      link,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
      ...(seekerId ? { seekerId } : {}),
    });
  } catch (err) {
    logger.error(`createNotification (${type}): فشل إنشاء إشعار لليوزر ${userId}`, err);
  }
}

// نفس createNotification بس بـbatch write واحد بدل .add() منفصل لكل إشعار — مهم لما العدد
// كبير (زي إشعار وظيفة جديدة لكل الباحثين المطابقين لتخصص معيّن دفعة واحدة). بيقسّم لدفعات
// 450 عشان حد الـ500 عملية لكل batch في Firestore.
//
// pushTitle اختياري لكل عنصر — لو موجود، بعد ما الإشعارات الداخلية كلها تتكتب، بنبعت push
// لكل مستلم بيه (المنادي هو اللي عارف السياق المناسب للعنوان، مش الـhelper). بنستخدم نفس
// message كـbody للـpush (مصدر واحد للنص، مفيش تكرار). الإرسال بالتوازي (Promise.all) مش
// بالتسلسل — عدد المستلمين ممكن يكون كبير (كل الباحثين المطابقين لتخصص معيّن مثلًا)، وبالتسلسل
// الوقت الكلي كان هيكبر مع كل مستلم إضافي.
async function createNotificationsBatch(notifications, logPrefix) {
  if (notifications.length === 0) return;
  const db = getFirestore();
  const CHUNK_SIZE = 450;
  for (let i = 0; i < notifications.length; i += CHUNK_SIZE) {
    const chunk = notifications.slice(i, i + CHUNK_SIZE);
    try {
      const batch = db.batch();
      chunk.forEach((n) => {
        const ref = db.collection("notifications").doc();
        batch.set(ref, {
          userId: n.userId,
          type: n.type,
          message: n.message,
          link: n.link,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (err) {
      logger.error(`${logPrefix || "createNotificationsBatch"}: فشل batch commit لـ${chunk.length} إشعار`, err);
    }
  }

  await Promise.all(
    notifications
      .filter((n) => n.pushTitle)
      .map((n) => sendPushToUser({ userId: n.userId, title: n.pushTitle, body: n.message, link: n.link }))
  );
}

// مرحلة أولى من Push Notifications (FCM) — بتتنادى بشكل صريح جوه الأحداث اللي قررنا نختبرها
// بيها الأول (onApplicationStatusChanged بس دلوقتي)، مش من جوه createNotification/
// createNotificationsBatch نفسهم — عشان الاتنين دول بيتستخدموا كمان من أحداث تانية (زي
// onNewInvitation وonApplicationCreated) لسه مش عايزين نغطيها في المرحلة دي. best-effort
// زي إرسال الإيميل بالظبط: فشله ميوقفش ولا يأثر على الإشعار الداخلي اللي أصلًا اتكتب قبل
// النداء ده. بيمسح أي توكن فشل الإرسال بيه بسبب إلغاء تسجيله (تطبيق اتشال، صلاحية اتلغت)
// عشان الـsubcollection متتجمعش توكنات ميتة.
async function sendPushToUser({ userId, title, body, link }) {
  const db = getFirestore();
  let tokensSnap;
  try {
    tokensSnap = await db.collection("users").doc(userId).collection("fcmTokens").get();
  } catch (err) {
    logger.error(`sendPushToUser: فشل جلب توكنات اليوزر ${userId}`, err);
    return;
  }
  if (tokensSnap.empty) return;

  const tokens = tokensSnap.docs.map((d) => d.id);

  try {
    const response = await getMessaging().sendEachForMulticast({
      tokens,
      notification: { title, body },
      webpush: {
        fcmOptions: { link: `https://www.elshoghl.com${link}` },
        notification: { icon: "/icon-192.png" },
      },
    });

    const staleTokenRefs = [];
    response.responses.forEach((r, i) => {
      const code = r.error?.code;
      if (!r.success && isDeadTokenError(code)) {
        staleTokenRefs.push(tokensSnap.docs[i].ref);
      } else if (code === "messaging/invalid-argument") {
        // ممكن تكون غلطة في الرسالة نفسها مش في الـtoken، فبيتسجل بس من غير مسح
        console.error(`sendPushToUser: invalid-argument لليوزر ${userId} — الـtoken متمسحش`, r.error);
      }
    });
    if (staleTokenRefs.length > 0) {
      const batch = db.batch();
      staleTokenRefs.forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  } catch (err) {
    logger.error(`sendPushToUser: فشل إرسال push لليوزر ${userId}`, err);
  }
}

exports.onNewInvitation = onDocumentCreated(
  { document: "invitations/{invitationId}", secrets: [RESEND_API_KEY] },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const invitation = snap.data();
    const db = getFirestore();

    const companyName = invitation.employerCompanyName || "صاحب عمل";
    const jobTitle = invitation.jobTitle || "وظيفة";
    const message = `${companyName} دعتك للتقديم على وظيفة "${jobTitle}"`;
    const link = `/jobs/${invitation.jobPostId}`;

    // رابع حدث بيتغطى بـPush Notifications بعد onApplicationStatusChanged/onApplicationCreated/
    // onNewJobReport — نفس منطق التوازي (Promise.all) عشان الإشعار الداخلي والـpush والإيميل
    // يشتغلوا مع بعض بدل التسلسل، وكل عنصر معزول بـtry/catch خاص بيه (زي onNewJobReport).
    await Promise.all([
      createNotification({ userId: invitation.seekerId, type: "new_invitation", message, link }),
      sendPushToUser({ userId: invitation.seekerId, title: "دعوة جديدة للتقديم", body: message, link }),
      (async () => {
        try {
          const seekerUserSnap = await db.collection("users").doc(invitation.seekerId).get();
          const seekerEmail = seekerUserSnap.exists ? seekerUserSnap.data().email : null;

          if (!seekerEmail) {
            logger.error(
              `onNewInvitation: مفيش بريد إلكتروني مسجّل للباحث ${invitation.seekerId} — تم تجاهل الإيميل (الإشعار الداخلي اتعمل)`
            );
            return;
          }

          if (!isDeliverableEmail(seekerEmail)) {
            logger.info(`onNewInvitation: تخطّي الإيميل (إيميل وهمي لحساب تليفون) — skippedFakeEmail: 1`);
            return;
          }

          const jobLink = `https://www.elshoghl.com/jobs/${invitation.jobPostId}`;
          const emailFields = { companyName, jobTitle, jobLink };

          await sendViaResend({
            to: seekerEmail,
            subject: `${companyName} دعتك للتقديم على وظيفة ${jobTitle}`,
            html: buildInvitationEmailHtml(emailFields),
            text: buildInvitationEmailText(emailFields),
            logPrefix: "onNewInvitation",
          });
        } catch (err) {
          logger.error("onNewInvitation: حصلت مشكلة غير متوقعة", err);
        }
      })(),
    ]);
  }
);

// الحالات اللي بتبعت إيميل للباحث عند تغيير حالة تقديمه (الباقي: إشعار داخل الموقع + push بس) — توفير لحصة Resend.
const STATUS_EMAIL_STATUSES = new Set(["interview", "accepted", "rejected"]);

exports.onApplicationStatusChanged = onDocumentUpdated(
  { document: "applications/{applicationId}", secrets: [RESEND_API_KEY] },
  async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (!before || !after) return;

    const beforeStatus = before.status || "submitted";
    const afterStatus = after.status || "submitted";
    if (beforeStatus === afterStatus) return; // مفيش تغيير حقيقي في الحالة

    const db = getFirestore();
    const statusLabel = APPLICATION_STATUS_LABELS[afterStatus] || afterStatus;

    const jobSnap = await db.collection("job_posts").doc(after.jobPostId).get();
    const jobData = jobSnap.exists ? jobSnap.data() : null;
    const jobTitle = jobData?.title || "وظيفة";
    // نفس منطق الإخفاء المستخدم في الواجهة بالظبط (JobCard.tsx وغيره):
    // لو صاحب العمل ما فعّلش "أظهر اسم الشركة"، الإشعار/الإيميل يعرضوا نفس النص البديل زي أي مكان تاني في الموقع
    const companyName = jobData?.showCompanyName && jobData?.companyName ? jobData.companyName : "شركة غير معلنة";

    await createNotification({
      userId: after.seekerId,
      type: "status_changed",
      message: `تقديمك على وظيفة "${jobTitle}" بقى ${statusLabel}`,
      link: `/jobs/${after.jobPostId}`,
    });

    // أول حدث بيتغطى بـPush Notifications (FCM) — مرحلة أولى للاختبار قبل ما نوسّع للأحداث
    // التلاتة الباقيين. sendPushToUser وإرسال الإيميل مستقلين تمامًا عن بعض (مفيش نتيجة
    // واحدة محتاجة التانية)، فبنشغّلهم بالتوازي (Promise.all) بدل التسلسل — الوقت الكلي
    // بقى أطول عملية من الاتنين بدل مجموعهم. لازم يفضلوا الاتنين awaited (مش fire-and-forget
    // حقيقي) عشان Cloud Functions ممكن "تجمّد" الـinstance بمجرد ما الـfunction ترجع، حتى
    // لو فيه شغل async لسه ماخلصش.
    await Promise.all([
      sendPushToUser({
        userId: after.seekerId,
        title: "تحديث على تقديمك",
        body: `تقديمك على وظيفة "${jobTitle}" بقى ${statusLabel}`,
        link: `/jobs/${after.jobPostId}`,
      }),
      (async () => {
        // الإيميل بس للحالات المهمة للباحث؛ "قيد المراجعة" والرجوع لـ"تقديم" بيكفيهم الإشعار والـpush فوق
        if (!STATUS_EMAIL_STATUSES.has(afterStatus)) return;
        try {
          const seekerUserSnap = await db.collection("users").doc(after.seekerId).get();
          const seekerEmail = seekerUserSnap.exists ? seekerUserSnap.data().email : null;

          if (!seekerEmail) {
            logger.error(
              `onApplicationStatusChanged: مفيش بريد إلكتروني مسجّل للباحث ${after.seekerId} — تم تجاهل الإيميل (الإشعار الداخلي اتعمل)`
            );
            return;
          }

          if (!isDeliverableEmail(seekerEmail)) {
            logger.info(`onApplicationStatusChanged: تخطّي الإيميل (إيميل وهمي لحساب تليفون) — skippedFakeEmail: 1`);
            return;
          }

          const jobLink = `https://www.elshoghl.com/jobs/${after.jobPostId}`;
          const emailFields = { jobTitle, companyName, status: afterStatus, jobLink };

          await sendViaResend({
            to: seekerEmail,
            subject: `تحديث على تقديمك لوظيفة ${jobTitle}: ${statusLabel}`,
            html: buildStatusUpdateEmailHtml(emailFields),
            text: buildStatusUpdateEmailText(emailFields),
            logPrefix: "onApplicationStatusChanged",
          });
        } catch (err) {
          logger.error("onApplicationStatusChanged: حصلت مشكلة غير متوقعة", err);
        }
      })(),
    ]);
  }
);

// إشعار داخل الموقع بس لصاحب العمل عند أي تقديم جديد — من غير إيميل فوري
// (الإيميل الفوري لكل تقديم مش مطلوب، الملخص اليومي dailyApplicationsSummary already بيغطي الإيميل)
exports.onApplicationCreated = onDocumentCreated(
  { document: "applications/{applicationId}" },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const application = snap.data();
    if (!application.employerId || !application.jobPostId) return;

    const db = getFirestore();
    const jobSnap = await db.collection("job_posts").doc(application.jobPostId).get();
    const jobTitle = jobSnap.exists ? jobSnap.data().title || "وظيفة" : "وظيفة";
    const message = newApplicantMessage(jobTitle, application.seekerSnapshot?.fullName);
    const link = `/employer?tab=company`;

    // ثاني حدث بيتغطى بـPush Notifications بعد نجاح المرحلة الأولى (onApplicationStatusChanged) —
    // نفس منطق التوازي (Promise.all) عشان الإشعار الداخلي والـpush يشتغلوا مع بعض بدل التسلسل.
    await Promise.all([
      createNotification({ userId: application.employerId, type: "new_applicant", message, link, seekerId: application.seekerId }),
      sendPushToUser({ userId: application.employerId, title: "مرشح جديد", body: message, link }),
    ]);
  }
);

exports.dailyApplicationsSummary = onSchedule(
  { schedule: "0 8 * * *", timeZone: "Africa/Cairo", secrets: [RESEND_API_KEY] },
  async () => {
    const db = getFirestore();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    let appsSnap;
    try {
      appsSnap = await db.collection("applications").where("appliedAt", ">=", since).get();
    } catch (err) {
      logger.error("dailyApplicationsSummary: فشل جلب التقديمات", err);
      return;
    }

    if (appsSnap.empty) {
      logger.info("dailyApplicationsSummary: مفيش تقديمات جديدة في آخر 24 ساعة — مفيش إيميلات هتتبعت");
      return;
    }

    // تجميع التقديمات: لكل صاحب عمل، عدد المتقدمين لكل وظيفة من وظائفه
    const byEmployer = new Map(); // employerId -> Map(jobPostId -> count)
    for (const docSnap of appsSnap.docs) {
      const data = docSnap.data();
      const { employerId, jobPostId } = data;
      if (!employerId || !jobPostId) continue;

      if (!byEmployer.has(employerId)) byEmployer.set(employerId, new Map());
      const jobCounts = byEmployer.get(employerId);
      jobCounts.set(jobPostId, (jobCounts.get(jobPostId) || 0) + 1);
    }

    // قراءة عنوان كل وظيفة مرة واحدة بس، بغض النظر عن عدد المتقدمين عليها
    const allJobIds = new Set();
    for (const jobCounts of byEmployer.values()) {
      for (const jobId of jobCounts.keys()) allJobIds.add(jobId);
    }
    const jobTitleEntries = await Promise.all(
      Array.from(allJobIds).map(async (jobId) => {
        try {
          const jobSnap = await db.collection("job_posts").doc(jobId).get();
          return [jobId, jobSnap.exists ? jobSnap.data().title || "وظيفة" : "وظيفة محذوفة"];
        } catch (err) {
          logger.error(`dailyApplicationsSummary: فشل جلب job_posts/${jobId}`, err);
          return [jobId, "وظيفة"];
        }
      })
    );
    const jobTitles = new Map(jobTitleEntries);

    // إيميل واحد لكل صاحب عمل، حتى لو عنده تقديمات على أكتر من وظيفة
    let skippedFakeEmail = 0;
    for (const [employerId, jobCounts] of byEmployer.entries()) {
      try {
        const userSnap = await db.collection("users").doc(employerId).get();
        const employerEmail = userSnap.exists ? userSnap.data().email : null;

        if (!employerEmail) {
          logger.error(
            `dailyApplicationsSummary: مفيش بريد إلكتروني مسجّل لصاحب العمل ${employerId} — تم تجاهله`
          );
          continue;
        }

        if (!isDeliverableEmail(employerEmail)) {
          skippedFakeEmail++;
          continue;
        }

        const jobs = Array.from(jobCounts.entries()).map(([jobId, count]) => ({
          title: jobTitles.get(jobId) || "وظيفة",
          count,
        }));
        const totalCount = jobs.reduce((sum, j) => sum + j.count, 0);

        const delivered = await sendViaResend({
          to: employerEmail,
          subject: `مرشحون جدد على وظائفك اليوم (${totalCount})`,
          html: buildDailySummaryEmailHtml({ totalCount, jobs }),
          text: buildDailySummaryEmailText({ totalCount, jobs }),
          logPrefix: "dailyApplicationsSummary",
        });
        // الحصة خلصت: باقي أصحاب الأعمال هيتوقفوا بنفس السبب، فمفيش داعي نكمّل
        if (delivered === null) break;
      } catch (err) {
        // خطأ مع صاحب عمل واحد ميوقفش معالجة باقي أصحاب الأعمال
        logger.error(`dailyApplicationsSummary: حصلت مشكلة مع صاحب العمل ${employerId}`, err);
      }
    }
    if (skippedFakeEmail > 0) {
      logger.info(`dailyApplicationsSummary: تخطّي ${skippedFakeEmail} صاحب عمل بإيميل وهمي (حسابات تليفون)`);
    }
  }
);

// إيميل أسبوعي مجمّع للباحثين: وظائف جديدة تطابق التخصص + تذكير بالمحفوظات، في إيميل واحد
// بدل ميزتين منفصلتين — لتقليل تكلفة Resend. الشرط الأساسي: لو مفيش وظائف جديدة تطابق
// تخصص الباحث الأسبوع ده، مفيش إيميل خالص — القسم بتاع المحفوظات إضافة على إيميل قايم
// بالفعل، مش سبب مستقل لإرسال إيميل.
// الملخص الأسبوعي أقل أولوية: أقصى عدد محاولات إرسال في التشغيل الواحد (وكمان بيتوقف لو حصة اليوم/الشهر
// للإيميلات غير الأساسية خلصت — شوف sendViaResend). اللي ما اتبعتلهمش بياخدوا أولوية الأسبوع الجاي
// (ترتيب بـweeklyDigestLastSentAt). الإيقاع بين كل إيميل والتاني عشان حد Resend (طلبين في الثانية).
// 0 مؤقتًا: حصة Resend مش مستحملة الملخص دلوقتي (إيميلات التأكيد بتاخد معظم الحد اليومي). الدالة بتشتغل عادي
// وبتسجّل كام باحث مؤهل وسبب التوقف ("cap 0") من غير ما تبعت أي إيميل — رجّعها لرقم أكبر من 0 لما الحصة تسمح.
const WEEKLY_DIGEST_MAX_SENDS_PER_RUN = 0;
const WEEKLY_DIGEST_SEND_INTERVAL_MS = 550;
const WEEKLY_DIGEST_MAX_CONSECUTIVE_FAILURES = 5;
const WEEKLY_DIGEST_RESEND_GUARD_MS = 6 * 24 * 60 * 60 * 1000;

exports.weeklySeekerDigest = onSchedule(
  { schedule: "0 9 * * 0", timeZone: "Africa/Cairo", secrets: [RESEND_API_KEY], timeoutSeconds: 540 },
  async () => {
    const db = getFirestore();
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const now = Date.now();
    const startedAt = now;

    let newJobsSnap;
    try {
      newJobsSnap = await db
        .collection("job_posts")
        .where("isActive", "==", true)
        .where("createdAt", ">=", since)
        // orderBy عشان الاستعلام يستخدم الفهرس المنشور (isActive ASC + createdAt DESC) — من غيره Firestore كان
        // بيطلب فهرس createdAt ASC مش موجود وبيفشل بـFAILED_PRECONDITION. الترتيب نفسه ملوش أثر: الوظايف
        // بتترتب تاني جوه كل تخصص تحت.
        .orderBy("createdAt", "desc")
        .get();
    } catch (err) {
      logger.error("weeklySeekerDigest: فشل جلب الوظائف الجديدة", err);
      return;
    }

    if (newJobsSnap.empty) {
      logger.info("weeklySeekerDigest: مفيش وظائف جديدة اتنشرت الأسبوع ده — مفيش إيميلات هتتبعت");
      return;
    }

    // تجميع الوظائف الجديدة حسب التخصص، عشان منعملش query منفصل لكل باحث
    const newJobsBySpecialization = new Map();
    newJobsSnap.docs.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.expiresAt && data.expiresAt.toMillis() < now) return;
      if (!data.specialization) return;

      const job = {
        id: docSnap.id,
        title: data.title || "وظيفة",
        governorate: data.governorate || "",
        jobType: data.jobType,
        companyName: data.showCompanyName && data.companyName ? data.companyName : "شركة غير معلنة",
        featured: !!data.featured,
        createdAtMillis: data.createdAt?.toMillis ? data.createdAt.toMillis() : 0,
      };
      if (!newJobsBySpecialization.has(data.specialization)) newJobsBySpecialization.set(data.specialization, []);
      newJobsBySpecialization.get(data.specialization).push(job);
    });
    for (const jobs of newJobsBySpecialization.values()) {
      jobs.sort((a, b) => Number(b.featured) - Number(a.featured) || b.createdAtMillis - a.createdAtMillis);
    }

    // كل الوظائف المحفوظة لكل الباحثين مرة واحدة، بدل query منفصل لكل باحث
    let savedJobIdsBySeeker = new Map();
    try {
      const savedJobsSnap = await db.collection("saved_jobs").get();
      savedJobsSnap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data.seekerId || !data.jobPostId) return;
        if (!savedJobIdsBySeeker.has(data.seekerId)) savedJobIdsBySeeker.set(data.seekerId, []);
        savedJobIdsBySeeker.get(data.seekerId).push(data.jobPostId);
      });
    } catch (err) {
      logger.error("weeklySeekerDigest: فشل جلب saved_jobs (هيتجاهل قسم المحفوظات بس مش هيوقف الإيميلات)", err);
    }

    // كاش لتفاصيل الوظائف المحفوظة عشان منقراش نفس المستند مرتين لو أكتر من باحث حافظ نفس الوظيفة
    const savedJobDetailsCache = new Map();
    async function getSavedJobDetails(jobPostId) {
      if (savedJobDetailsCache.has(jobPostId)) return savedJobDetailsCache.get(jobPostId);
      let details = null;
      try {
        const jobSnap = await db.collection("job_posts").doc(jobPostId).get();
        if (jobSnap.exists) {
          const data = jobSnap.data();
          const expired = data.expiresAt && data.expiresAt.toMillis() < now;
          if (data.isActive !== false && !expired) {
            details = {
              id: jobSnap.id,
              title: data.title || "وظيفة",
              governorate: data.governorate || "",
              jobType: data.jobType,
              companyName: data.showCompanyName && data.companyName ? data.companyName : "شركة غير معلنة",
            };
          }
        }
      } catch (err) {
        logger.error(`weeklySeekerDigest: فشل جلب تفاصيل الوظيفة المحفوظة ${jobPostId}`, err);
      }
      savedJobDetailsCache.set(jobPostId, details);
      return details;
    }

    let seekersSnap;
    try {
      seekersSnap = await db.collection("job_seekers").get();
    } catch (err) {
      logger.error("weeklySeekerDigest: فشل جلب job_seekers", err);
      return;
    }

    const lastSentMillis = (seeker) =>
      seeker.weeklyDigestLastSentAt?.toMillis ? seeker.weeklyDigestLastSentAt.toMillis() : 0;

    // تصنيف الباحث حسب شروط الإرسال (من غير أي قراءة) — بيتستخدم في الحلقة وفي عدّ اللي اتوقفنا قبل ما
    // نوصله لو الوقت قرّب يخلص.
    function classifySeeker(seeker) {
      // زي نفس منطق الافتراضي true المستخدم في الواجهة (PrivacyTab): غياب الحقل معناه
      // مفعّل، بس false الصريحة (بعد إلغاء الاشتراك) هي اللي بتوقف الإيميل
      if (seeker.emailNotificationsEnabled === false) return { reason: "unsubscribed" };
      if (!seeker.specialization) return { reason: "noSpecialization" };
      // استلم خلال آخر 6 أيام (تشغيل اتعاد أو اشتغل مرتين نفس الأسبوع) — منكررش
      if (now - lastSentMillis(seeker) < WEEKLY_DIGEST_RESEND_GUARD_MS) return { reason: "sentRecently" };

      let candidates = newJobsBySpecialization.get(seeker.specialization) || [];
      if (seeker.governorate) {
        candidates = candidates.filter((j) => j.governorate === seeker.governorate);
      }
      if (candidates.length === 0) return { reason: "noMatchingJobs" }; // الشرط الأساسي لتقليل التكلفة
      return { reason: "eligible", candidates };
    }

    // بنوقف الحلقة بعد 480 ثانية من البداية (المهلة 540) بدل ما الدالة تتقطع في نص باحث.
    const LOOP_DEADLINE_MS = 480 * 1000;
    const counts = {
      sent: 0,
      failed: 0,
      skippedFakeEmail: 0,
      skippedNoEmail: 0,
      noMatchingJobs: 0,
      unsubscribed: 0,
      noSpecialization: 0,
      sentRecently: 0,
    };
    let unreachedEligible = 0;
    let unreachedTotal = 0;
    let stopReason = null;
    let consecutiveFailures = 0;
    // اللي ما استلمش من أطول وقت الأول (اللي عمره ما استلم = 0 فبيبقى في الأول) — فلو السقف وقف التشغيل،
    // اللي فضلوا بيتبعتلهم الأسبوع الجاي قبل اللي استلموا.
    const seekerDocs = [...seekersSnap.docs].sort((a, b) => lastSentMillis(a.data()) - lastSentMillis(b.data()));

    // عدّ اللي فضلوا من غير ما نوصلهم (من غير أي قراءة) لما الحلقة تقف لأي سبب
    function countUnreached(fromIndex) {
      for (let j = fromIndex; j < seekerDocs.length; j++) {
        unreachedTotal++;
        if (classifySeeker(seekerDocs[j].data()).reason === "eligible") unreachedEligible++;
      }
    }

    for (let i = 0; i < seekerDocs.length; i++) {
      if (Date.now() - startedAt > LOOP_DEADLINE_MS) stopReason = `deadline ${LOOP_DEADLINE_MS / 1000}s`;
      else if (counts.sent + counts.failed >= WEEKLY_DIGEST_MAX_SENDS_PER_RUN) stopReason = `cap ${WEEKLY_DIGEST_MAX_SENDS_PER_RUN}`;
      if (stopReason) {
        countUnreached(i);
        logger.warn(
          `weeklySeekerDigest: وقفنا الحلقة (${stopReason}). باحثين لسه ما اتعالجوش: ${unreachedTotal} (منهم ${unreachedEligible} مؤهلين، هيتبعتلهم في تشغيل جاي قبل اللي استلموا)`
        );
        break;
      }

      const seekerDoc = seekerDocs[i];
      const seekerId = seekerDoc.id;
      const seeker = seekerDoc.data();

      const classified = classifySeeker(seeker);
      if (classified.reason !== "eligible") {
        counts[classified.reason]++;
        continue;
      }

      const newJobsForEmail = classified.candidates.slice(0, 8);
      const savedJobIds = savedJobIdsBySeeker.get(seekerId) || [];
      const savedJobsForEmail = (await Promise.all(savedJobIds.map(getSavedJobDetails))).filter(Boolean);

      let attemptedSend = false;
      try {
        const userSnap = await db.collection("users").doc(seekerId).get();
        const seekerEmail = userSnap.exists ? userSnap.data().email : null;

        if (!seekerEmail) {
          logger.error(`weeklySeekerDigest: مفيش بريد إلكتروني مسجّل للباحث ${seekerId} — تم تجاهله`);
          counts.skippedNoEmail++;
          continue;
        }

        // حسابات التليفون إيميلها داخلي وهمي (@elshoghl.internal / phone+) — مفيش فايدة نحاول نبعتله
        if (!isDeliverableEmail(seekerEmail)) {
          counts.skippedFakeEmail++;
          continue;
        }

        const unsubscribeUrl = `https://us-central1-recruitment-ccbea.cloudfunctions.net/unsubscribeSeekerEmails?uid=${seekerId}`;

        attemptedSend = true;
        const delivered = await sendViaResend({
          to: seekerEmail,
          subject: "وظايف جديدة تناسبك الأسبوع ده على الشغل",
          html: buildWeeklyDigestEmailHtml({ newJobs: newJobsForEmail, savedJobs: savedJobsForEmail, unsubscribeUrl }),
          text: buildWeeklyDigestEmailText({ newJobs: newJobsForEmail, savedJobs: savedJobsForEmail, unsubscribeUrl }),
          logPrefix: "weeklySeekerDigest",
        });
        if (delivered === null) {
          // حصة اليوم/الشهر للإيميلات غير الأساسية خلصت (شوف sendViaResend) — الباقيين لتشغيل جاي
          stopReason = "quota";
          countUnreached(i);
          logger.warn(
            `weeklySeekerDigest: وقفنا الحلقة (quota). باحثين لسه ما اتعالجوش: ${unreachedTotal} (منهم ${unreachedEligible} مؤهلين)`
          );
          break;
        }
        if (delivered) {
          counts.sent++;
          consecutiveFailures = 0;
          try {
            await seekerDoc.ref.update({ weeklyDigestLastSentAt: FieldValue.serverTimestamp() });
          } catch (err) {
            logger.error(`weeklySeekerDigest: اتبعت للباحث ${seekerId} بس فشل تسجيل weeklyDigestLastSentAt`, err);
          }
        } else {
          counts.failed++;
          consecutiveFailures++;
        }
      } catch (err) {
        // خطأ مع باحث واحد ميوقفش معالجة الباقيين
        counts.failed++;
        consecutiveFailures++;
        logger.error(`weeklySeekerDigest: حصلت مشكلة مع الباحث ${seekerId}`, err);
      }

      if (consecutiveFailures >= WEEKLY_DIGEST_MAX_CONSECUTIVE_FAILURES) {
        stopReason = `${consecutiveFailures} consecutive failures`;
        countUnreached(i + 1);
        logger.error(
          `weeklySeekerDigest: وقفنا الحلقة بعد ${consecutiveFailures} أخطاء متتالية (غالبًا مشكلة في Resend). باحثين لسه ما اتعالجوش: ${unreachedTotal} (منهم ${unreachedEligible} مؤهلين)`
        );
        break;
      }
      // إيقاع ثابت بين كل محاولة إرسال فعلية والتانية عشان منعدّيش حد Resend (طلبين في الثانية) — مش بعد كل باحث
      if (attemptedSend) await new Promise((resolve) => setTimeout(resolve, WEEKLY_DIGEST_SEND_INTERVAL_MS));
    }

    const summary = {
      totalSeekers: seekersSnap.size,
      sent: counts.sent,
      failed: counts.failed,
      skippedFakeEmail: counts.skippedFakeEmail,
      skippedNoEmail: counts.skippedNoEmail,
      noMatchingJobs: counts.noMatchingJobs,
      unsubscribed: counts.unsubscribed,
      noSpecialization: counts.noSpecialization,
      sentRecently: counts.sentRecently,
      unreachedTotal,
      unreachedEligible,
      stopReason: stopReason || "completed",
    };
    logger.info(
      `weeklySeekerDigest: اتبعت فعلًا ${summary.sent}، فشل ${summary.failed}، اتجاهل (إيميل وهمي) ${summary.skippedFakeEmail}، من غير إيميل ${summary.skippedNoEmail}، من غير وظايف مناسبة ${summary.noMatchingJobs}، ملغي الاشتراك ${summary.unsubscribed}، من غير تخصص ${summary.noSpecialization}، استلم خلال آخر 6 أيام ${summary.sentRecently}، لسه ما اتعالجوش ${summary.unreachedTotal} (مؤهلين ${summary.unreachedEligible})، إجمالي الباحثين ${summary.totalSeekers}، سبب التوقف: ${summary.stopReason}`,
      summary
    );
  }
);

// رابط إلغاء اشتراك من غير تسجيل دخول — بيوقف بس إيميلات الوظائف الأسبوعية، مش أي حاجة تانية
// (زي تحديثات حالة التقديم أو الدعوات)، ومش بيمسح أو يأثر على الحساب نفسه
exports.unsubscribeSeekerEmails = onRequest(async (req, res) => {
  const uid = typeof req.query.uid === "string" ? req.query.uid : null;
  if (!uid) {
    res.status(400).send(unsubscribePageHtml({ success: false, message: "رابط غير صحيح." }));
    return;
  }

  try {
    const db = getFirestore();
    const ref = db.collection("job_seekers").doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).send(unsubscribePageHtml({ success: false, message: "الحساب غير موجود." }));
      return;
    }
    await ref.update({ emailNotificationsEnabled: false });
    res.status(200).send(unsubscribePageHtml({ success: true }));
  } catch (err) {
    logger.error(`unsubscribeSeekerEmails: فشل تعطيل الإيميلات للباحث ${uid}`, err);
    res.status(500).send(unsubscribePageHtml({ success: false, message: "حصلت مشكلة، حاول تاني لاحقًا." }));
  }
});

// إشعار فوري داخل الجرس لكل باحث تخصصه بيطابق وظيفة جديدة اتنشرت — نفس منطق المطابقة
// المستخدم في weeklySeekerDigest (تخصص + محافظة لو الباحث محدد واحدة)، بس هنا فوري لحظة
// النشر مش أسبوعي. query واحد بس لكل الباحثين المطابقين للتخصص (مش query منفصل لكل باحث)،
// وbatch write واحد لكل الإشعارات دفعة واحدة.
exports.onNewJobPostMatchSeekers = onDocumentCreated(
  { document: "job_posts/{jobPostId}" },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const job = snap.data();
    const jobPostId = event.params.jobPostId;
    if (job.isActive !== true || !job.specialization) return;

    const db = getFirestore();
    let seekersSnap;
    try {
      seekersSnap = await db.collection("job_seekers").where("specialization", "==", job.specialization).get();
    } catch (err) {
      logger.error(`onNewJobPostMatchSeekers: فشل جلب الباحثين المطابقين لوظيفة ${jobPostId}`, err);
      return;
    }
    if (seekersSnap.empty) return;

    // محافظة الباحث لو محددة لازم تطابق محافظة الوظيفة (زي weeklySeekerDigest بالظبط) —
    // لو الباحث مش محدد محافظة، بيتضمن بغض النظر عن محافظة الوظيفة
    const matchingSeekerIds = seekersSnap.docs
      .filter((d) => {
        const s = d.data();
        return !s.governorate || s.governorate === job.governorate;
      })
      .map((d) => d.id);
    if (matchingSeekerIds.length === 0) return;

    const jobTitle = job.title || "وظيفة";
    const notifications = matchingSeekerIds.map((userId) => ({
      userId,
      type: "matching_job",
      message: `وظيفة جديدة تناسب تخصصك: "${jobTitle}"`,
      link: `/jobs/${jobPostId}`,
      pushTitle: "وظيفة جديدة تناسبك",
    }));

    await createNotificationsBatch(notifications, "onNewJobPostMatchSeekers");
    logger.info(`onNewJobPostMatchSeekers: اتبعت ${notifications.length} إشعار لوظيفة ${jobPostId}`);
  }
);

// onDocumentCreated بيتنفذ مرة واحدة بالظبط لكل مستند job_posts جديد، فمفيش داعي لأي علامة
// "اتبعت قبل كده" زي savedJobExpiryReminders (اللي بتشتغل على جدول متكرر فوق نفس المستندات).
exports.onNewJobPostNotifyAdmins = onDocumentCreated(
  { document: "job_posts/{jobPostId}" },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const job = snap.data();
    const jobPostId = event.params.jobPostId;
    if (job.isActive !== true) return;

    const jobTitle = job.title || "وظيفة";
    const companyName = job.companyName || "شركة غير معلنة";
    const message = `وظيفة جديدة منشورة: "${jobTitle}" من ${companyName}`;

    const notifications = [];
    for (const email of ADMIN_EMAILS) {
      try {
        const adminUser = await getAuth().getUserByEmail(email);
        notifications.push({
          userId: adminUser.uid,
          type: "new_job_post_admin",
          message,
          link: "/admin",
          pushTitle: "وظيفة جديدة تحتاج مراجعة",
        });
      } catch (err) {
        logger.error(`onNewJobPostNotifyAdmins: فشل جلب حساب الأدمن ${email}`, err);
      }
    }

    await createNotificationsBatch(notifications, "onNewJobPostNotifyAdmins");
    logger.info(`onNewJobPostNotifyAdmins: اتبعت ${notifications.length} إشعار أدمن لوظيفة ${jobPostId}`);
  }
);

// بلاغ زائر عن وظيفة (زرار "🚩 بلغنا" في صفحة تفاصيل الوظيفة) — إيميل تنبيه بسيط للأدمن
// بس دلوقتي، مفيش لوحة مراجعة كاملة لسه. job_reports قاعدتها create-only من العميل
// (مفيش read/update/delete)، فمفيش خطر إن زائر يقرا بلاغات زائرين تانيين.
exports.onNewJobReport = onDocumentCreated(
  { document: "job_reports/{reportId}", secrets: [RESEND_API_KEY] },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const report = snap.data();
    // بلاغ عن شركة: jobTitle فيه اسم الشركة. أي بلاغ تاني (من غير type) = بلاغ وظيفة زي الأول بالظبط.
    const isCompany = report.type === "company";
    const kind = isCompany ? "شركة" : "وظيفة";
    const jobTitle = report.jobTitle || kind;
    const jobLink = isCompany
      ? `https://www.elshoghl.com/companies/${encodeURIComponent(report.employerId)}`
      : `https://www.elshoghl.com/jobs/${report.jobId}`;
    const emailFields = {
      jobTitle,
      reason: report.reason || "سبب غير محدد",
      details: report.details || "",
      jobLink,
      ...(isCompany ? { copy: COMPANY_REPORT_COPY } : {}),
    };
    const message = `بلاغ جديد عن ${kind} "${jobTitle}"`;

    const tasks = [
      (async () => {
        try {
          // بلاغات الوظايف بتتبعت لمحمد بس (مش كل ADMIN_EMAILS) — طلب صريح، عشان كده إيميل
          // ثابت هنا بدل الثابت المشترك اللي باقي الدوال (زي onNewJobPostNotifyAdmins) بتستخدمه.
          await sendViaResend({
            to: "mohamedzakaria2727@gmail.com",
            // مش أساسي: job_reports بتتنشئ من أي حد (حتى من غير تسجيل)، فلازم يتحسب من حصة Resend
            // ويتوقف لما تخلص بدل ما سيل بلاغات يستهلكها. البلاغ نفسه بيتسجّل وبيوصل كإشعار داخلي للأدمن.
            essential: false,
            subject: `🚩 بلاغ عن ${kind}: ${jobTitle}`,
            html: buildJobReportEmailHtml(emailFields),
            text: buildJobReportEmailText(emailFields),
            logPrefix: "onNewJobReport",
          });
        } catch (err) {
          logger.error("onNewJobReport: حصلت مشكلة غير متوقعة أثناء إرسال الإيميل", err);
        }
      })(),
    ];

    // أول مرة البلاغ بياخد إشعار داخلي (createNotification) — زي باقي إشعارات الأدمن، بدل
    // ما يفضل إيميل بس من غير أي أثر داخل الموقع نفسه (فجوة موجودة أصلًا في النظام). لازم
    // نجيب uid الأدمن الأول (نفس طريقة onNewJobPostNotifyAdmins) قبل ما نقدر نستهدفه.
    try {
      const adminUser = await getAuth().getUserByEmail("mohamedzakaria2727@gmail.com");
      tasks.push(
        createNotification({ userId: adminUser.uid, type: "new_job_report_admin", message, link: "/admin" }),
        sendPushToUser({ userId: adminUser.uid, title: `🚩 بلاغ عن ${kind}`, body: message, link: "/admin" })
      );
    } catch (err) {
      logger.error("onNewJobReport: فشل جلب حساب الأدمن", err);
    }

    await Promise.all(tasks);
  }
);

// موقع شركة جديد مستني موافقة الأدمن (company_link_reviews بتتكتب من submitCompanyLinks): إشعار داخلي وpush وإيميل لنفس أدمن
// البلاغات. الموافقة والرفض والمسح وحفظ السوشيال بيكتبوا نفس المستند ومش بيبعتوا حاجة (isNewPendingWebsite). الرابط نفسه
// بيتكتب في الإيميل بس، ومبيتسجلش في الـlogs.
exports.onCompanyWebsitePending = onDocumentWritten(
  { document: "company_link_reviews/{uid}", secrets: [RESEND_API_KEY] },
  async (event) => {
    const after = event.data?.after.data();
    if (!isNewPendingWebsite(event.data?.before.data(), after)) return;

    const { uid } = event.params;
    let companyName = "";
    try {
      const employer = await getFirestore().collection("employers").doc(uid).get();
      // سطر واحد: الاسم بيدخل في عنوان الإيميل
      companyName = String(employer.get("companyName") || "").replace(/\s+/g, " ").trim();
    } catch (err) {
      logger.error(`onCompanyWebsitePending: فشل جلب بيانات الشركة ${uid}`, err);
    }
    companyName ||= "شركة";

    const title = "🔗 رابط موقع بانتظار المراجعة";
    const message = `رابط موقع جديد بانتظار المراجعة: ${companyName}`;
    const emailFields = { companyName, websiteURL: after.websiteURL };

    const tasks = [
      (async () => {
        try {
          await sendViaResend({
            to: "mohamedzakaria2727@gmail.com",
            essential: false,
            subject: `${title}: ${companyName}`,
            html: buildWebsitePendingEmailHtml(emailFields),
            text: buildWebsitePendingEmailText(emailFields),
            logPrefix: "onCompanyWebsitePending",
          });
        } catch (err) {
          logger.error("onCompanyWebsitePending: حصلت مشكلة غير متوقعة أثناء إرسال الإيميل", err);
        }
      })(),
    ];

    try {
      const adminUser = await getAuth().getUserByEmail("mohamedzakaria2727@gmail.com");
      tasks.push(
        createNotification({ userId: adminUser.uid, type: "company_website_pending_admin", message, link: "/admin" }),
        sendPushToUser({ userId: adminUser.uid, title, body: message, link: "/admin" })
      );
    } catch (err) {
      logger.error("onCompanyWebsitePending: فشل جلب حساب الأدمن", err);
    }

    await Promise.all(tasks);
  }
);

// تذكير يومي لأي وظيفة محفوظة (saved_jobs) باقيلها 3 أيام أو أقل على الإغلاق — مرة واحدة بس
// لكل وظيفة محفوظة (reminderSent على مستند saved_jobs نفسه) عشان ميتكررش كل يوم لنفس الوظيفة
exports.savedJobExpiryReminders = onSchedule(
  { schedule: "0 9 * * *", timeZone: "Africa/Cairo" },
  async () => {
    const db = getFirestore();

    let savedSnap;
    try {
      savedSnap = await db.collection("saved_jobs").get();
    } catch (err) {
      logger.error("savedJobExpiryReminders: فشل جلب saved_jobs", err);
      return;
    }
    if (savedSnap.empty) return;

    const now = Date.now();
    const jobCache = new Map(); // jobPostId -> بيانات الوظيفة أو null

    async function getJob(jobPostId) {
      if (jobCache.has(jobPostId)) return jobCache.get(jobPostId);
      let data = null;
      try {
        const jobSnap = await db.collection("job_posts").doc(jobPostId).get();
        if (jobSnap.exists) data = jobSnap.data();
      } catch (err) {
        logger.error(`savedJobExpiryReminders: فشل جلب job_posts/${jobPostId}`, err);
      }
      jobCache.set(jobPostId, data);
      return data;
    }

    // مطابق تمامًا لحساب "باقي X يوم" المستخدم في لوحة صاحب العمل (CompanyTab.tsx)
    const matches = [];
    for (const docSnap of savedSnap.docs) {
      const data = docSnap.data();
      if (data.reminderSent === true) continue;
      if (!data.jobPostId || !data.seekerId) continue;

      const job = await getJob(data.jobPostId);
      if (!job || job.isActive !== true || !job.expiresAt) continue;

      const daysLeft = Math.ceil((job.expiresAt.toMillis() - now) / 86400000);
      if (daysLeft > 3 || daysLeft < 0) continue;

      matches.push({
        ref: docSnap.ref,
        seekerId: data.seekerId,
        message: `وظيفة محفوظة عندك هتقفل قريبًا: "${job.title || "وظيفة"}"`,
        link: `/jobs/${data.jobPostId}`,
      });
    }

    if (matches.length === 0) {
      logger.info("savedJobExpiryReminders: مفيش وظائف محفوظة قربت تقفل النهاردة");
      return;
    }

    // batch واحد بيعمل الإشعار + يعلّم reminderSent مع بعض، عشان لو الإشعار اتبعت والتعليم
    // فشل (أو العكس) منقعش في حالة نص متسقة — الاتنين بيحصلوا مع بعض أو محدش منهم
    const CHUNK_SIZE = 225; // 225 عنصر × عمليتين (إشعار + تحديث) = 450 عملية لكل batch
    for (let i = 0; i < matches.length; i += CHUNK_SIZE) {
      const chunk = matches.slice(i, i + CHUNK_SIZE);
      try {
        const batch = db.batch();
        chunk.forEach((m) => {
          const notifRef = db.collection("notifications").doc();
          batch.set(notifRef, {
            userId: m.seekerId,
            type: "saved_job_expiring",
            message: m.message,
            link: m.link,
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          });
          batch.update(m.ref, { reminderSent: true });
        });
        await batch.commit();
      } catch (err) {
        logger.error(`savedJobExpiryReminders: فشل batch commit لـ${chunk.length} تذكير`, err);
      }
    }

    logger.info(`savedJobExpiryReminders: اتبعت ${matches.length} تذكير`);
  }
);

// تذكير داخلي (إشعار بس، مفيش إيميل) لصاحب العمل لو عنده تقديمات status=="submitted" فضلت
// من غير أي تغيير حالة 3 أيام أو أكتر. staleReminderSent بيتحط على كل مستند application
// بعد الإرسال عشان مبعتش نفس التذكير كل يوم لنفس التقديم — أول ما الحالة تتغيّر (شوف
// onApplicationStatusChanged) التقديم بيخرج من "submitted" أصلًا فمعادش بيتفحص هنا تاني.
// وقت الجدولة (12 ظهرًا) مختار عشان يفضل متباعد عن باقي التذكيرات اليومية (8، 9، 10، 11).
exports.staleApplicationReminders = onSchedule(
  { schedule: "0 12 * * *", timeZone: "Africa/Cairo" },
  async () => {
    const db = getFirestore();

    let appsSnap;
    try {
      appsSnap = await db.collection("applications").get();
    } catch (err) {
      logger.error("staleApplicationReminders: فشل جلب applications", err);
      return;
    }
    if (appsSnap.empty) return;

    const now = Date.now();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

    // نفس تعريف "submitted" المستخدم في applicationStatusOf (web-next/src/lib/jobCardStyles.ts)
    // — status غير موجود بيتحسب submitted كمان، مش بس القيمة الصريحة.
    const staleDocs = appsSnap.docs.filter((docSnap) => {
      const data = docSnap.data();
      const status = data.status || "submitted";
      if (status !== "submitted") return false;
      if (data.staleReminderSent === true) return false;
      if (!data.appliedAt) return false;
      return now - data.appliedAt.toMillis() >= THREE_DAYS_MS;
    });

    if (staleDocs.length === 0) {
      logger.info("staleApplicationReminders: مفيش تقديمات متأخرة النهاردة");
      return;
    }

    // تجميع حسب employerId — إشعار واحد مجمّع لكل صاحب عمل بدل إشعار منفصل لكل تقديم،
    // حتى لو عنده أكتر من تقديم متأخر في نفس اليوم.
    const byEmployer = new Map();
    staleDocs.forEach((docSnap) => {
      const employerId = docSnap.data().employerId;
      if (!employerId) return;
      if (!byEmployer.has(employerId)) byEmployer.set(employerId, []);
      byEmployer.get(employerId).push(docSnap);
    });

    // كل صاحب عمل = مجموعة عمليات (إشعار واحد + تعليم كل تقديماته المتأخرة) لازم تتنفذ مع
    // بعض في نفس الـbatch، عشان مفيش سيناريو نعلّم staleReminderSent من غير ما الإشعار
    // يتبعت فعليًا (أو العكس). بنقفل الـbatch الحالي ونبدأ واحد جديد لو المجموعة الجاية
    // هتخلي العدد يتخطى حد الـ500 عملية بتاع Firestore لكل batch.
    let batch = db.batch();
    let opsInBatch = 0;
    let notifiedEmployers = 0;

    for (const [employerId, docSnaps] of byEmployer) {
      const opsNeeded = 1 + docSnaps.length;
      if (opsInBatch > 0 && opsInBatch + opsNeeded > 450) {
        try {
          await batch.commit();
        } catch (err) {
          logger.error("staleApplicationReminders: فشل batch commit", err);
        }
        batch = db.batch();
        opsInBatch = 0;
      }

      const count = docSnaps.length;
      const message =
        count === 1
          ? "لديك طلب تقديم لم تتم مراجعته منذ 3 أيام. يُفضّل مراجعته."
          : `عدد طلبات التقديم التي لم تُراجَع منذ 3 أيام: ${count}. يُفضّل مراجعتها.`;

      const notifRef = db.collection("notifications").doc();
      batch.set(notifRef, {
        userId: employerId,
        type: "stale_applications",
        message,
        link: "/employer?tab=company",
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });
      docSnaps.forEach((docSnap) => batch.update(docSnap.ref, { staleReminderSent: true }));

      opsInBatch += opsNeeded;
      notifiedEmployers += 1;
    }

    if (opsInBatch > 0) {
      try {
        await batch.commit();
      } catch (err) {
        logger.error("staleApplicationReminders: فشل batch commit", err);
      }
    }

    logger.info(`staleApplicationReminders: اتبعت ${notifiedEmployers} إشعار مجمّع لـ${staleDocs.length} تقديم متأخر`);
  }
);

// معالجة الباقات المدفوعة القريبة من الانتهاء أو المنتهية بالفعل — تمهيدًا لموضوع فترة
// اشتراك 3 شهور. planExpiresAt بيتحط يدويًا في Firestore وقت ما نفعّل أي عميل (مفيش أي
// واجهة أو تعديل تاني مرتبط بيه لسه). حالتين مختلفتين تمامًا:
//   - لسه هتخلص خلال 7 أيام (0 < daysLeft <= 7): تذكير للأدمن بس، من غير أي تغيير على plan.
//   - خلصت فعليًا (daysLeft <= 0): رجوع تلقائي لـplan: "free"، وإيميل منفصل يوضح ده للأدمن.
// expiryReminderSent بيتحط بعد المعالجة في الحالتين عشان مايتكررش، زي
// staleReminderSent/firstJobReminderSent بالظبط.
exports.premiumExpiryReminders = onSchedule(
  { schedule: "0 13 * * *", timeZone: "Africa/Cairo", secrets: [RESEND_API_KEY] },
  async () => {
    const db = getFirestore();

    let premiumSnap;
    try {
      premiumSnap = await db.collection("employers").where("plan", "==", "premium").get();
    } catch (err) {
      logger.error("premiumExpiryReminders: فشل جلب employers بالباقة المدفوعة", err);
      return;
    }
    if (premiumSnap.empty) return;

    const now = Date.now();

    const expiringCandidates = []; // لسه هتخلص خلال 7 أيام — تذكير بس
    const expiredCandidates = []; // خلصت فعليًا — رجوع تلقائي للمجانية

    premiumSnap.docs.forEach((docSnap) => {
      const data = docSnap.data();
      if (!data.planExpiresAt) return;
      if (data.expiryReminderSent === true) return;
      const daysLeft = Math.ceil((data.planExpiresAt.toMillis() - now) / 86400000);
      if (daysLeft > 7) return;

      const entry = { ref: docSnap.ref, companyName: data.companyName || "شركة غير معلنة", daysLeft };
      if (daysLeft <= 0) expiredCandidates.push(entry);
      else expiringCandidates.push(entry);
    });

    if (expiringCandidates.length === 0 && expiredCandidates.length === 0) {
      logger.info("premiumExpiryReminders: مفيش باقات مدفوعة محتاجة معالجة النهاردة");
      return;
    }

    // تذكير بس، من غير أي تغيير على plan — بنعلّم expiryReminderSent بعد الإرسال الناجح
    // (زي التصميم الأصلي)، عشان لو الإيميل فشل نقدر نجرب تاني بكرة من غير ما نفوّت حد.
    if (expiringCandidates.length > 0) {
      try {
        await sendViaResend({
          // عنوان أدمن واحد بس (Resend بيحسب الحصة بالمستلم) — أساسي، مش بيتوقف بحد الحصة
          to: ADMIN_EMAILS[0],
          essential: true,
          subject: `⏰ ${expiringCandidates.length} باقة مدفوعة قربت تخلص`,
          html: buildPremiumExpiryEmailHtml({ employers: expiringCandidates }),
          text: buildPremiumExpiryEmailText({ employers: expiringCandidates }),
          logPrefix: "premiumExpiryReminders",
        });
        const batch = db.batch();
        expiringCandidates.forEach((c) => batch.update(c.ref, { expiryReminderSent: true }));
        await batch.commit();
      } catch (err) {
        logger.error("premiumExpiryReminders: فشل معالجة الباقات القريبة من الانتهاء", err);
      }
    }

    // رجوع تلقائي للباقة المجانية — ده الإجراء الأهم (تغيير فعلي في صلاحيات الحساب)، فبيتنفذ
    // الأول ومضمون بغض النظر عن نجاح الإيميل؛ الإيميل بعده إخطار بس، فشله ميرجعش plan للمدفوعة.
    if (expiredCandidates.length > 0) {
      // بنجيب وظائف كل شركة من دول النشطة والمعلّمة "مميزة" قبل الـbatch، عشان نلغي التمييز
      // عنها في نفس العملية اللي بترجّع الباقة لمجانية — من غيره حقل featured على الوظيفة
      // نفسها بيفضل true للأبد (مبيتحدّثش تلقائيًا مع تغيير باقة الشركة)، فتفضل الوظيفة
      // ظاهرة "⭐ مميزة" حتى بعد ما الاشتراك يخلص فعليًا. فشل الجلب هنا ميوقفش رجوع الباقة
      // نفسها — بيسيب الوظائف المميزة زي ما هي بس، بدل ما يمنع الإجراء الأهم.
      //
      // استثناء: featuredByAdmin === true معناها الأدمن ميّزها يدويًا بغض النظر عن الباقة —
      // دي مستثناة من الشيل التلقائي هنا (فلترة على الـdocs المجلوبة بالفعل، من غير أي
      // استعلام إضافي)، وبتفضل مميزة لحد ما الوظيفة نفسها تتقفل/تنتهي (شوف toggleJobActive
      // في jobPostActions.ts).
      let featuredJobRefs = [];
      try {
        const featuredSnaps = await Promise.all(
          expiredCandidates.map((c) =>
            db
              .collection("job_posts")
              .where("employerId", "==", c.ref.id)
              .where("isActive", "==", true)
              .where("featured", "==", true)
              .get()
          )
        );
        featuredJobRefs = featuredSnaps.flatMap((snap) =>
          snap.docs.filter((d) => d.data().featuredByAdmin !== true).map((d) => d.ref)
        );
      } catch (err) {
        logger.error("premiumExpiryReminders: فشل جلب الوظائف المميزة للشركات المنتهية", err);
      }

      try {
        const batch = db.batch();
        expiredCandidates.forEach((c) => {
          batch.update(c.ref, { plan: "free", expiryReminderSent: true });
        });
        featuredJobRefs.forEach((ref) => batch.update(ref, { featured: false }));
        await batch.commit();
      } catch (err) {
        logger.error("premiumExpiryReminders: فشل batch commit للرجوع التلقائي للباقة المجانية", err);
        return;
      }

      try {
        await sendViaResend({
          to: ADMIN_EMAILS[0],
          essential: true,
          subject: `↩️ ${expiredCandidates.length} شركة رجعت للباقة المجانية تلقائيًا`,
          html: buildPremiumDowngradedEmailHtml({ employers: expiredCandidates }),
          text: buildPremiumDowngradedEmailText({ employers: expiredCandidates }),
          logPrefix: "premiumExpiryReminders",
        });
      } catch (err) {
        logger.error("premiumExpiryReminders: فشل إرسال إيميل الرجوع التلقائي (الـplan اتغيّر فعليًا)", err);
      }
    }

    logger.info(
      `premiumExpiryReminders: ${expiringCandidates.length} تذكير قرب انتهاء، ${expiredCandidates.length} رجوع تلقائي للمجانية`
    );
  }
);

// إيميل متابعة لمرة واحدة بس للحسابات اللي سجّلت دخول (عندها مستند users) بس ماكملتش التسجيل
// الفعلي (مفيش مستند مطابق بنفس الـuid في job_seekers ولا employers) بعد 3 أيام من تاريخ
// إنشاء الحساب. signupReminderSent بيتحط على مستند users نفسه بعد الإرسال عشان الإيميل
// يتبعت مرة واحدة بس لكل حساب، مش يتكرر يوميًا.
// أقصى عدد إيميلات في التشغيل الواحد. 0 مؤقتًا: حصة Resend مش مستحملة (حوالي 72 حساب جديد يوميًا وإيميلات
// التأكيد بتاخد معظم الحصة). الدالة بتشتغل وبتسجّل كام حساب مؤهل وسبب التوقف من غير إرسال ومن غير ما تعلّم
// signupReminderSent — فالحسابات دي هتفضل مؤهلة لما السقف يرجع لرقم أكبر من 0.
const SIGNUP_REMINDERS_MAX_PER_RUN = 0;

exports.signupCompletionReminders = onSchedule(
  { schedule: "0 10 * * *", timeZone: "Africa/Cairo", secrets: [RESEND_API_KEY] },
  async () => {
    const db = getFirestore();

    let usersSnap, seekersSnap, employersSnap;
    try {
      [usersSnap, seekersSnap, employersSnap] = await Promise.all([
        db.collection("users").get(),
        db.collection("job_seekers").get(),
        db.collection("employers").get(),
      ]);
    } catch (err) {
      logger.error("signupCompletionReminders: فشل جلب users/job_seekers/employers", err);
      return;
    }

    const seekerIds = new Set(seekersSnap.docs.map((d) => d.id));
    const employerIds = new Set(employersSnap.docs.map((d) => d.id));

    const now = Date.now();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

    // مستند users وuid بتاعه هو نفسه اللي بيتخزن بيه مستند job_seekers/employers، فمطابقة
    // الـid مباشرة كفاية لمعرفة هل الحساب أكمل التسجيل الفعلي ولا لسه
    const candidates = usersSnap.docs.filter((docSnap) => {
      const data = docSnap.data();
      if (data.signupReminderSent === true) return false;
      if (!data.createdAt) return false;
      if (now - data.createdAt.toMillis() < THREE_DAYS_MS) return false;
      if (!data.email || !data.userType) return false;
      if (seekerIds.has(docSnap.id) || employerIds.has(docSnap.id)) return false;
      return true;
    });

    if (candidates.length === 0) {
      logger.info("signupCompletionReminders: مفيش حسابات محتاجة تذكير النهاردة");
      return;
    }

    let sentCount = 0;
    let skippedFakeEmail = 0;
    let cappedEligible = 0;
    let quotaStopped = false;
    for (const docSnap of candidates) {
      const data = docSnap.data();
      const userType = data.userType === "employer" ? "employer" : "job_seeker";
      const ctaLink = userType === "employer" ? "https://www.elshoghl.com/employer" : "https://www.elshoghl.com/seeker";

      if (!isDeliverableEmail(data.email)) {
        skippedFakeEmail++;
        continue;
      }

      // السقف: منبعتش ومنعلّمش — بنعدّ بس كام مؤهل فضل
      if (sentCount >= SIGNUP_REMINDERS_MAX_PER_RUN) {
        cappedEligible++;
        continue;
      }

      try {
        const delivered = await sendViaResend({
          to: data.email,
          subject: userType === "employer" ? "أكمل بيانات شركتك لنشر أول وظيفة" : "محتاج مساعدة تكمّل بروفايلك؟",
          html: buildSignupReminderEmailHtml({ userType, ctaLink }),
          text: buildSignupReminderEmailText({ userType, ctaLink }),
          logPrefix: "signupCompletionReminders",
        });
        // الحصة خلصت: منعلّمش التذكير إنه اتبعت عشان يتبعت في يوم تاني، ومنكمّلش للباقيين
        if (delivered === null) {
          quotaStopped = true;
          break;
        }
        await docSnap.ref.update({
          signupReminderSent: true,
          signupReminderSentAt: FieldValue.serverTimestamp(),
        });
        sentCount += 1;
      } catch (err) {
        logger.error(`signupCompletionReminders: حصلت مشكلة مع اليوزر ${docSnap.id}`, err);
      }
    }

    logger.info(
      `signupCompletionReminders: اتبعت ${sentCount} إيميل تذكير من أصل ${candidates.length} حساب مؤهل، اتخطّى ${skippedFakeEmail} (إيميل وهمي)${cappedEligible ? `، ${cappedEligible} مؤهل باقي ما اتبعتلوش (سبب التوقف: cap ${SIGNUP_REMINDERS_MAX_PER_RUN})` : ""}${quotaStopped ? "، واتوقف بسبب حصة الإيميلات" : ""}`
    );
  }
);

// حالة مختلفة عن signupCompletionReminders فوق: صاحب عمل كمّل بيانات شركته بالفعل (عنده
// مستند employers/{uid})، بس عدى 3 أيام من إنشاء الحساب ولسه معندوش ولا إعلان وظيفة واحد
// في job_posts. فلاج الإرسال لمرة واحدة هنا محطوط على مستند employers نفسه (firstJobReminderSent)
// مش users، لأن الحالة دي مرتبطة بحالة الشركة (نشرت وظيفة ولا لأ) مش بحالة تسجيل الدخول.
// أقصى عدد إيميلات في التشغيل الواحد. 0 مؤقتًا لنفس سبب SIGNUP_REMINDERS_MAX_PER_RUN (حصة Resend): الدالة
// بتسجّل كام صاحب عمل مؤهل وسبب التوقف من غير إرسال ومن غير ما تعلّم firstJobReminderSent.
const FIRST_JOB_REMINDERS_MAX_PER_RUN = 0;
// تنبيه انتهاء الوظايف (employerJobExpiryReminders، مرة في اليوم): أقصى عدد إيميلات في التشغيل، من نفس الحصة المشتركة
const JOB_EXPIRY_REMINDERS_MAX_PER_RUN = 5;

exports.firstJobPostReminders = onSchedule(
  { schedule: "0 11 * * *", timeZone: "Africa/Cairo", secrets: [RESEND_API_KEY] },
  async () => {
    const db = getFirestore();

    let usersSnap, employersSnap, postsSnap;
    try {
      [usersSnap, employersSnap, postsSnap] = await Promise.all([
        db.collection("users").get(),
        db.collection("employers").get(),
        db.collection("job_posts").get(),
      ]);
    } catch (err) {
      logger.error("firstJobPostReminders: فشل جلب users/employers/job_posts", err);
      return;
    }

    // الإيميل نفسه متخزنش في مستند employers — بيتخزن في users/{uid} وقت التسجيل، فبنعملها map
    const emailByUid = new Map(usersSnap.docs.map((d) => [d.id, d.data().email]));
    const employerIdsWithPosts = new Set(postsSnap.docs.map((d) => d.data().employerId));

    const now = Date.now();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

    const candidates = employersSnap.docs.filter((docSnap) => {
      const data = docSnap.data();
      if (data.firstJobReminderSent === true) return false;
      if (!data.createdAt) return false;
      if (now - data.createdAt.toMillis() < THREE_DAYS_MS) return false;
      if (employerIdsWithPosts.has(docSnap.id)) return false;
      if (!emailByUid.get(docSnap.id)) return false;
      return true;
    });

    if (candidates.length === 0) {
      logger.info("firstJobPostReminders: مفيش أصحاب أعمال محتاجين تذكير النهاردة");
      return;
    }

    const ctaLink = "https://www.elshoghl.com/employer?tab=postjob";

    let sentCount = 0;
    let skippedFakeEmail = 0;
    let cappedEligible = 0;
    let quotaStopped = false;
    for (const docSnap of candidates) {
      const email = emailByUid.get(docSnap.id);
      if (!isDeliverableEmail(email)) {
        skippedFakeEmail++;
        continue;
      }
      // السقف: منبعتش ومنعلّمش — بنعدّ بس كام مؤهل فضل
      if (sentCount >= FIRST_JOB_REMINDERS_MAX_PER_RUN) {
        cappedEligible++;
        continue;
      }
      try {
        const delivered = await sendViaResend({
          to: email,
          subject: "انشر وظيفتك الأولى على موقع الشغل",
          html: buildFirstJobReminderEmailHtml({ ctaLink }),
          text: buildFirstJobReminderEmailText({ ctaLink }),
          logPrefix: "firstJobPostReminders",
        });
        // الحصة خلصت: منعلّمش التذكير إنه اتبعت عشان يتبعت في يوم تاني، ومنكمّلش للباقيين
        if (delivered === null) {
          quotaStopped = true;
          break;
        }
        await docSnap.ref.update({
          firstJobReminderSent: true,
          firstJobReminderSentAt: FieldValue.serverTimestamp(),
        });
        sentCount += 1;
      } catch (err) {
        logger.error(`firstJobPostReminders: حصلت مشكلة مع صاحب العمل ${docSnap.id}`, err);
      }
    }

    logger.info(
      `firstJobPostReminders: اتبعت ${sentCount} إيميل تذكير من أصل ${candidates.length} صاحب عمل مؤهل، اتخطّى ${skippedFakeEmail} (إيميل وهمي)${cappedEligible ? `، ${cappedEligible} مؤهل باقي ما اتبعتلوش (سبب التوقف: cap ${FIRST_JOB_REMINDERS_MAX_PER_RUN})` : ""}${quotaStopped ? "، واتوقف بسبب حصة الإيميلات" : ""}`
    );
  }
);

// تنبيه صاحب العمل بالوظايف اللي بتنتهي خلال 48 ساعة: إشعار + push لكل وظيفة، وإيميل واحد لكل صاحب عمل. المنطق كله في
// jobExpiryReminders.js. 07:30 قبل ملخص المرشحين (08:00) عشان ياخد مكانه من حصة الإيميلات اليومية المشتركة.
const runEmployerJobExpiryReminders = createEmployerJobExpiryReminders({
  getDb: () => getFirestore(),
  sendEmail: sendViaResend,
  sendPush: sendPushToUser,
  isDeliverableEmail,
  buildEmailHeader,
  escapeHtml,
  maxEmails: JOB_EXPIRY_REMINDERS_MAX_PER_RUN,
  logger,
});
exports.employerJobExpiryReminders = onSchedule(
  { schedule: "30 7 * * *", timeZone: "Africa/Cairo", secrets: [RESEND_API_KEY], timeoutSeconds: 300 },
  async () => {
    await runEmployerJobExpiryReminders();
  }
);

// الباحث اللي مفعّل "إخفاء أسماء الشركات" (hideCompanyNames في PrivacyTab.tsx): أسماء الشركات (العربي والإنجليزي)
// بتتشال من الخبرات قبل ما توصل لصاحب العمل. المسمى والتواريخ والمهام زي ما هي.
function withoutCompanyNames(profile) {
  if (profile.hideCompanyNames !== true || !Array.isArray(profile.workExperience)) return profile;
  return {
    ...profile,
    workExperience: profile.workExperience.map((row) => {
      if (!row || typeof row !== "object") return row;
      const { company: _company, companyEn: _companyEn, ...rest } = row;
      return rest;
    }),
  };
}

// نسخة صاحب العمل من البروفايل: من غير أسماء الشركات لو مخفية، ومن غير الراتب المتوقع إلا لو الباحث سمح بعرضه
// صراحةً (showSalaryToEmployers === true؛ الحقل الناقص = مخفي، زي SeekerDetailModal.tsx).
function employerProfileView(profile) {
  const view = withoutCompanyNames(profile);
  if (view.showSalaryToEmployers === true) return view;
  const { expectedSalary: _expectedSalary, ...rest } = view;
  return rest;
}

// زرار "عرض سيرة ذاتية تلقائية" في ApplicantCard.tsx كان بيحاول يقرا job_seekers/{seekerId}
// مباشرة من الكلاينت، وده فاشل بـpermission-denied لأي متقدم عادي (consentToShare == false
// أو مش موجود) — قاعدة job_seekers الحالية بتسمح بالقراءة للباحث نفسه، أو consentToShare
// == true، أو الأدمن بس. الحل مش فتح قاعدة job_seekers (هيكسر الخصوصية)، لكن الدالة دي:
// بتتحقق من العلاقة الفعلية (صاحب العمل ده اتقدّم عليه الباحث ده) على السيرفر بالـAdmin
// SDK، وترجع بيانات البروفايل بس لو العلاقة دي موجودة فعلًا (أو المستخدم أدمن). قاعدة
// Firestore لـjob_seekers نفسها متلمستش خالص.
exports.getApplicantProfileForAutoCV = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
  }

  const seekerId = typeof request.data?.seekerId === "string" ? request.data.seekerId.trim() : "";
  if (!seekerId) {
    throw new HttpsError("invalid-argument", "seekerId ناقص");
  }

  const db = getFirestore();
  const isAdmin = ADMIN_EMAILS.includes(request.auth.token.email || "");

  if (!isAdmin) {
    try {
      // مفيش orderBy هنا، بس equality filters على حقلين — مفيش داعي لأي composite index
      // إضافي (Firestore بيغطي الحالة دي تلقائيًا).
      const appsSnap = await db
        .collection("applications")
        .where("employerId", "==", request.auth.uid)
        .where("seekerId", "==", seekerId)
        .limit(1)
        .get();
      if (appsSnap.empty) {
        throw new HttpsError("permission-denied", "مفيش تقديم من الباحث ده على وظايفك");
      }
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("getApplicantProfileForAutoCV: فشل التحقق من علاقة التقديم", err);
      throw new HttpsError("internal", "حصلت مشكلة في التحقق، حاول تاني");
    }
  }

  try {
    const seekerSnap = await db.collection("job_seekers").doc(seekerId).get();
    if (!seekerSnap.exists) {
      throw new HttpsError("not-found", "بيانات الباحث مش موجودة");
    }
    // بيانات البروفايل كاملة — نفس اللي CVPreview.tsx وcalculateProfileCompletion كانوا
    // بيستخدموها أصلًا لما القراءة كانت مباشرة من الكلاينت، من غير انتقاء حقول معينة. الهاتف
    // والإيميل والـCV من المستند الفرعي private/contact لو موجودة (readSeekerContact).
    const data = seekerSnap.data();
    const privateData = await readSeekerPrivateData(db, seekerId);
    const profile = { ...data, ...seekerContactFields(privateData, data) };
    if (!isAdmin) return employerProfileView(profile);
    // الراتب المخفي ممكن يكون في private/contact بس. قيمة العام (حتى null) ليها الأولوية لو الحقل موجود فيه.
    if (!("expectedSalary" in data) && "expectedSalary" in privateData) profile.expectedSalary = privateData.expectedSalary;
    return profile;
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error("getApplicantProfileForAutoCV: فشل جلب بيانات الباحث", err);
    throw new HttpsError("internal", "حصلت مشكلة في جلب البيانات، حاول تاني");
  }
});

// ═══ بيانات تواصل الباحث (المرحلة 2 من فصلها عن مستند job_seekers العام) ═══
// الهاتف والإيميل والـCV بيتنقلوا لمستند فرعي job_seekers/{uid}/private/contact (قاعدته للباحث
// نفسه والأدمن بس). لحد ما الحقول القديمة تتمسح من العام، أي حقل موجود في الفرعي (حتى لو فاضي =
// الباحث مسحه عمدًا) هو المصدر، والحقل المش موجود فيه خالص بيرجع لقيمة العام — نفس
// mergeSeekerContact في web-next/src/lib/seekerContact.ts. من المرحلة 5أ الواجهة مبقتش بتكتب
// الحقول دي في العام، فالقيمة الفاضية في الفرعي لازم متترجعش لقيمة قديمة في العام.
const SEEKER_CONTACT_FIELDS = ["phone", "email", "cvFileURL"];

// لازم يفضل نفس الرقم اللي في MONTHLY_CONTACT_REVEAL_LIMIT (SeekerDetailModal.tsx) وPREMIUM_PLAN_LIMITS
// (web-next/src/lib/planLimits.ts)
const MONTHLY_CONTACT_REVEAL_LIMIT = 30;

async function readSeekerPrivateData(db, seekerId) {
  const privateSnap = await db.collection("job_seekers").doc(seekerId).collection("private").doc("contact").get();
  return privateSnap.exists ? privateSnap.data() : {};
}

// بيرجع الحقول التلاتة بس (مش باقي المستند)
function seekerContactFields(privateData, publicData) {
  const contact = {};
  for (const field of SEEKER_CONTACT_FIELDS) {
    const value = typeof privateData[field] === "string" ? privateData[field] : publicData?.[field];
    contact[field] = typeof value === "string" && value.trim() !== "" ? value : null;
  }
  return contact;
}

async function readSeekerContact(db, seekerId, publicData) {
  return seekerContactFields(await readSeekerPrivateData(db, seekerId), publicData);
}

// فرق توقيت القاهرة عن UTC (بالمللي ثانية) عند لحظة معيّنة — بيتغيّر مع التوقيت الصيفي
function cairoOffsetMs(date) {
  const cairo = new Date(date.toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  const utc = new Date(date.toLocaleString("en-US", { timeZone: "UTC" }));
  return cairo.getTime() - utc.getTime();
}

// بداية الشهر الحالي بتوقيت القاهرة — الكلاينت كان بيحسبها بتوقيت جهاز صاحب العمل (مصر عمليًا).
// فرق التوقيت لازم يتحسب عند بداية الشهر نفسها مش دلوقتي: التوقيت الصيفي بيتغيّر آخر أبريل وآخر
// أكتوبر، فبعد التغيير فرق اللحظة الحالية بيبعد ساعة عن فرق أول الشهر. التغيير عمره ما بيقع يوم 1،
// فخطوة تصحيح واحدة كفاية.
function startOfCairoMonth(now = new Date()) {
  const cairoNow = new Date(now.getTime() + cairoOffsetMs(now));
  const monthStartAsUtc = Date.UTC(cairoNow.getUTCFullYear(), cairoNow.getUTCMonth(), 1);
  const firstGuess = monthStartAsUtc - cairoOffsetMs(now);
  return new Date(monthStartAsUtc - cairoOffsetMs(new Date(firstGuess)));
}

// تاريخ انتهاء الباقة بالمللي ثانية: null = مفيش تاريخ (القيمة مش موجودة أو فاضية) يعني من غير
// انتهاء، وNaN = قيمة موجودة بس ملهاش معنى (مش Timestamp ولا Date ولا رقم صالح) فبتتعامل كمنتهية.
function planExpiryMillis(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return NaN;
}

// كشف بيانات تواصل باحث من البحث عن الكوادر (SeekerDetailModal) — بدل ما الكلاينت يقرا الحقول من
// مستند job_seekers العام ويخفيها في العرض بس. نفس شروط الكلاينت الحالية، بس على السيرفر:
// - الأدمن: من غير أي فحص ومن غير تسجيل في contact_reveals (زي الكلاينت بالظبط)
// - غيره: باقة مدفوعة (ولو planExpiresAt متسجّل يبقى لسه مجاش) ومش محظور — بيتفحص قبل أي قراءة
//   للباحث، وإيميله متأكد لو حسابه عليه requiresEmailVerification (نفس checkEmailVerificationGate)
// - الباحث لازم consentToShare === true (نفس قاعدة job_seekers ونفس فلتر TalentSearchTab). باحث مش
//   موجود وباحث مش موافق بيرجعوا نفس الخطأ، عشان محدش يعرف من الدالة مين موجود ومين مخفي.
// - الحد الشهري بنفس منطق العد: كشف نفس الباحث تاني في نفس الشهر مبيتحسبش ومبيتمنعش حتى لو
//   الحد خلص، والمستند بنفس المعرّف {employerId}_{seekerId} (set بيكتب فوق createdAt القديم لو
//   الكشف السابق كان في شهر فات، فبيتحسب في الشهر الجديد — زي setDoc في الكلاينت).
// - العد والكتابة جوه transaction بتقرا وتكتب contact_reveal_locks/{employerId}: أي طلبين متزامنين
//   لنفس صاحب العمل بيتعارضوا على المستند ده، فواحد منهم بيتعاد من الأول ويشوف عدّ الأول، ومينفعش
//   الاتنين يعدّوا الحد. المجموعة دي مالهاش قاعدة، فالكلاينت مبيقدرش يقراها أو يكتبها.
// بترجع { status: "allowed", phone, email, cvFileURL } أو { status: "limit-reached", limit } أو
// { status: "email-unverified", email } (إيميل صاحب العمل نفسه، مش الباحث).
exports.revealSeekerContact = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
  }
  const seekerId = typeof request.data?.seekerId === "string" ? request.data.seekerId.trim() : "";
  if (!seekerId) {
    throw new HttpsError("invalid-argument", "seekerId ناقص");
  }

  const db = getFirestore();
  const uid = request.auth.uid;
  const isAdmin = ADMIN_EMAILS.includes(request.auth.token.email || "");

  if (!isAdmin) {
    let employerSnap;
    let userSnap;
    try {
      [employerSnap, userSnap] = await db.getAll(db.collection("employers").doc(uid), db.collection("users").doc(uid));
    } catch (err) {
      logger.error("revealSeekerContact: فشل جلب حساب صاحب العمل", err);
      throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
    }
    const employer = employerSnap.exists ? employerSnap.data() : null;
    // planExpiryMillis: NaN (قيمة ملهاش معنى) بيفشل المقارنة، فالباقة بتتعامل كمنتهية
    const expiresAtMs = planExpiryMillis(employer?.planExpiresAt);
    const planActive = employer?.plan === "premium" && (expiresAtMs === null || expiresAtMs > Date.now());
    if (!planActive || employer?.banned === true) {
      throw new HttpsError("permission-denied", "التواصل المباشر مع المرشحين متاح للباقة المدفوعة فقط");
    }

    if (userSnap.exists && userSnap.get("requiresEmailVerification") === true) {
      // emailVerified من Auth مباشرة مش من التوكن، عشان لو أكد من تاب تاني والتوكن لسه قديم
      let authUser;
      try {
        authUser = await getAuth().getUser(uid);
      } catch (err) {
        logger.error("revealSeekerContact: فشل جلب حالة تأكيد الإيميل", err);
        throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
      }
      if (!authUser.emailVerified) {
        return { status: "email-unverified", email: authUser.email || "" };
      }
    }
  }

  let seekerSnap;
  try {
    seekerSnap = await db.collection("job_seekers").doc(seekerId).get();
  } catch (err) {
    logger.error("revealSeekerContact: فشل جلب بيانات الباحث", err);
    throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
  }
  if (!seekerSnap.exists || (!isAdmin && seekerSnap.get("consentToShare") !== true)) {
    throw new HttpsError("not-found", "الملف ده مش متاح");
  }

  if (!isAdmin) {
    let limitReached = false;
    try {
      const lockRef = db.collection("contact_reveal_locks").doc(uid);
      const revealRef = db.collection("contact_reveals").doc(`${uid}_${seekerId}`);
      const revealsQuery = db.collection("contact_reveals").where("employerId", "==", uid);
      limitReached = await db.runTransaction(async (tx) => {
        await tx.get(lockRef);
        const revealsSnap = await tx.get(revealsQuery);
        const monthStart = startOfCairoMonth().getTime();
        const revealsThisMonth = revealsSnap.docs.filter((d) => {
          const t = d.get("createdAt");
          return t && t.toMillis() >= monthStart;
        });
        if (revealsThisMonth.some((d) => d.get("seekerId") === seekerId)) return false;
        if (revealsThisMonth.length >= MONTHLY_CONTACT_REVEAL_LIMIT) return true;
        tx.set(revealRef, { employerId: uid, seekerId, createdAt: FieldValue.serverTimestamp() });
        tx.set(lockRef, { updatedAt: FieldValue.serverTimestamp() });
        return false;
      });
    } catch (err) {
      logger.error("revealSeekerContact: فشل التحقق من حد الكشف الشهري", err);
      throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
    }
    if (limitReached) {
      return { status: "limit-reached", limit: MONTHLY_CONTACT_REVEAL_LIMIT };
    }
  }

  try {
    const contact = await readSeekerContact(db, seekerId, seekerSnap.data());
    return { status: "allowed", phone: contact.phone, email: contact.email, cvFileURL: contact.cvFileURL };
  } catch (err) {
    logger.error("revealSeekerContact: فشل جلب بيانات التواصل", err);
    throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
  }
});

// بيتأكد إن رقم التليفون ده مش مرتبط بحساب باحث أو صاحب عمل موجود بالفعل تحت UID تاني —
// بيتنادى من /register قبل ما نبعت كود الـOTP، عشان نمنع حساب مزدوج لو حد اتسجل قبل كده
// بجوجل أو الإيميل وبعدين حاول يسجل تاني بنفس رقم تليفونه (كل طريقة دخول في فايربيز بتعمل
// UID منفصل، فمفيش طريقة نكتشف التضارب ده غير بمطابقة رقم التليفون المخزّن في بروفايل
// الباحث/صاحب العمل). لازم Admin SDK هنا لأن بيانات التواصل (employers/{uid}/private/contact
// وjob_seekers/{uid}/private/contact) محمية بقواعد Firestore بتسمح لصاحب الحساب والأدمن بس.
//
// بيتنادى من غير مصادقة (المستخدم لسه ما دخلش بالتليفون خالص وقت الفحص ده)، فبيرجع
// boolean بس من غير أي تفاصيل عن الحساب الموجود، تقليلًا لأي تسريب معلومات.
//
// المعنى: "الرقم ده تبع حساب اتعمل بطريقة تانية (جوجل/إيميل)". بيتنادى قبل إرسال الكود في التسجيل
// الجديد بالتليفون وفي الدخول بالكود (RegisterForm.tsx). لو فيه مستخدم في Auth رقم دخوله هو الرقم ده،
// الرد false: إرسال الكود هيدخّله حسابه هو نفسه، مش هيعمل حساب جديد. غير كده بندوّر في أرقام
// التواصل في البروفايلات (private/contact)، ولو فيه تطابق الرد true.
//
// ملحوظة: أرقام التواصل في private/contact اتكتبت يدويًا في حقل نص عادي من غير توحيد صيغة، فبنطابق
// أكتر الصيغ شيوعًا لنفس الرقم (0 / +20 / 20 / 0020، ومسافات وشرطات في أماكنها المعتادة، وأرقام
// عربية) في استعلام in واحد (حد Firestore 30 قيمة). أي صيغة تانية مش هتتلاقى.
function phoneContactVariants(e164) {
  const n = e164.slice(3); // 10 أرقام من غير الصفر: 1012345678
  const local = "0" + n;
  const arabic = (s) => s.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
  const g = (s, sizes, sep) => {
    const parts = [];
    let i = 0;
    for (const size of sizes) { parts.push(s.slice(i, i + size)); i += size; }
    return parts.join(sep);
  };
  return [...new Set([
    local, e164, "20" + n, "0020" + n, arabic(local),
    g(local, [3, 4, 4], " "), g(local, [4, 3, 4], " "), g(local, [3, 4, 4], "-"), g(local, [4, 3, 4], "-"),
    "+20 " + n, "+20 " + g(n, [3, 3, 4], " "), "+20 " + g(n, [2, 4, 4], " "), "+20-" + g(n, [3, 3, 4], "-"),
    "0020 " + n,
  ])];
}

exports.checkPhoneAlreadyRegistered = onCall(async (request) => {
  const rawPhone = typeof request.data?.phone === "string" ? request.data.phone : "";
  // نفس توحيد قايمة الحسابات المشتبه فيها (dupPhoneKey): أرقام عربية، حروف مخفية، مسافات وشرط، 0/+20/20
  const e164 = dupPhoneKey(rawPhone);
  if (!/^\+201[0125]\d{8}$/.test(e164)) {
    throw new HttpsError("invalid-argument", "رقم تليفون غير صحيح");
  }

  const db = getFirestore();
  try {
    try {
      await getAuth().getUserByPhoneNumber(e164);
      return { alreadyRegistered: false };
    } catch (err) {
      if (err?.code !== "auth/user-not-found") throw err;
    }
    // استعلام واحد بيغطي الباحثين وأصحاب العمل مع بعض (job_seekers/{uid}/private/contact
    // وemployers/{uid}/private/contact). حقل phone اتمسح من مستند job_seekers العام (المرحلة 5ب)،
    // فمبقاش فيه استعلام عليه. محتاج فهرس single-field بنطاق COLLECTION_GROUP لـprivate.phone.
    const privateContactSnap = await db.collectionGroup("private").where("phone", "in", phoneContactVariants(e164)).limit(1).get();
    return { alreadyRegistered: !privateContactSnap.empty };
  } catch (err) {
    logger.error("checkPhoneAlreadyRegistered: فشل فحص تضارب رقم التليفون", err);
    throw new HttpsError("internal", "حصلت مشكلة في التحقق، حاول تاني");
  }
});

// ═══ إدارة أصحاب الأعمال (تاب "أصحاب الأعمال" في لوحة الأدمن، web-next/src/app/admin) ═══
// أربع دوال callable بتتنفذ بصلاحيات Admin SDK، ومحمية للأدمن بس (ADMIN_EMAILS). التعطيل
// في Auth والحذف النهائي لازم يتعملوا من هنا (الكلاينت مالوش صلاحية عليهم)، وإيقاف/تفعيل
// الوظايف وتغيير الباقة هنا برضه عشان يتنفذوا ذريًا وبنفس الآثار الجانبية مرة واحدة من غير
// ما قواعد Firestore تحتاج تسمح للأدمن بكتابة حقول employers مباشرة. كل دالة آمنة للإعادة
// (idempotent): لو فشلت في النص، إعادة الضغط بتكمّل من حيث وقفت.

const ADMIN_BATCH_SIZE = 400;

function assertAdminCaller(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
  }
  const email = request.auth.token.email || "";
  // email_verified مطلوب كمان (مش بس تطابق الإيميل): الدوال دي بتعطّل وتحذف حسابات، فمينفعش
  // حد يسجّل بإيميل الأدمن من غير ما يأكده ويستخدمها.
  if (!ADMIN_EMAILS.includes(email) || request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "الإجراء ده للأدمن بس (بإيميل متأكد)");
  }
}

async function loadEmployerForAdminAction(db, rawEmployerId) {
  const employerId = typeof rawEmployerId === "string" ? rawEmployerId.trim() : "";
  if (!employerId) {
    throw new HttpsError("invalid-argument", "employerId ناقص");
  }
  const snap = await db.collection("employers").doc(employerId).get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "صاحب العمل مش موجود");
  }
  let authUserExists = true;
  let authEmail = "";
  try {
    const authUser = await getAuth().getUser(employerId);
    authEmail = authUser.email || "";
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    authUserExists = false;
  }
  // حماية من الغلط: مفيش إجراء من دول بيتنفذ على حساب أدمن (حتى لو عنده حساب صاحب عمل للاختبار).
  if (ADMIN_EMAILS.includes(authEmail)) {
    throw new HttpsError("permission-denied", "مينفعش تنفّذ الإجراء ده على حساب أدمن");
  }
  return { employerId, ref: snap.ref, data: snap.data(), authUserExists };
}

async function guardedAdminAction(name, fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error(`${name}: فشل التنفيذ`, err);
    throw new HttpsError("internal", "حصلت مشكلة أثناء التنفيذ — جرّب تاني (الإعادة آمنة)");
  }
}

async function updateInChunks(db, updates) {
  for (let i = 0; i < updates.length; i += ADMIN_BATCH_SIZE) {
    const batch = db.batch();
    updates.slice(i, i + ADMIN_BATCH_SIZE).forEach(([ref, data]) => batch.update(ref, data));
    await batch.commit();
  }
}

async function deleteQueryDocs(db, query) {
  const snap = await query.get();
  if (snap.empty) return 0;
  const writer = db.bulkWriter();
  snap.docs.forEach((d) => writer.delete(d.ref));
  await writer.close();
  return snap.size;
}

function isJobExpired(job, nowMs) {
  return !!job.expiresAt && job.expiresAt.toMillis() <= nowMs;
}

// حظر/فك حظر حساب صاحب عمل: المنطق في employerBan.js (اتنقل من هنا من غير تغيير في السلوك، عشان حظر الشركة في
// companyAdmin.js يستخدم نفس الحظر بالظبط). الـhandler بنفس الخطوات: assertAdminCaller ← banned ← guardedAdminAction
// ← loadEmployerForAdminAction ← الحظر. الوظايف اللي اتقفلت بسبب الحظر بتتعلّم deactivatedByBan:true، عشان فك الحظر يرجّع
// دي بالظبط (مش وظايف كان صاحب العمل واقفها بنفسه قبل الحظر، ولا اللي انتهت صلاحيتها).
const employerBan = createEmployerBan({
  getDb: () => getFirestore(),
  getAuth: () => getAuth(),
  serverTimestamp: () => FieldValue.serverTimestamp(),
  deleteField: () => FieldValue.delete(),
});
exports.adminSetEmployerBanned = onCall(
  { timeoutSeconds: 300 },
  createAdminSetEmployerBanned({
    assertAdminCaller,
    guardedAdminAction,
    loadEmployerForAdminAction,
    getDb: () => getFirestore(),
    HttpsError,
    core: employerBan.setEmployerBannedCore,
  })
);

// إيقاف/تفعيل كل وظايف صاحب العمل. الإيقاف بيمسح التمييز زي toggleJobActive(false) في
// jobPostActions.ts بالظبط؛ التفعيل بيتخطى الوظايف المنتهية (expiresAt عدّى) ومبيشتغلش على
// حساب محظور (لازم يتفك الحظر الأول).
exports.adminSetEmployerJobsActive = onCall({ timeoutSeconds: 120 }, async (request) => {
  assertAdminCaller(request);
  const active = request.data?.active;
  if (typeof active !== "boolean") {
    throw new HttpsError("invalid-argument", "active لازم يكون true أو false");
  }

  return guardedAdminAction("adminSetEmployerJobsActive", async () => {
    const db = getFirestore();
    const { employerId, data } = await loadEmployerForAdminAction(db, request.data?.employerId);
    if (active && data.banned === true) {
      throw new HttpsError("failed-precondition", "الحساب محظور — فك الحظر الأول قبل تفعيل الوظايف");
    }
    const jobsSnap = await db.collection("job_posts").where("employerId", "==", employerId).get();

    if (!active) {
      const updates = jobsSnap.docs
        .filter((d) => d.data().isActive === true)
        .map((d) => [d.ref, { isActive: false, featured: false, featuredByAdmin: false }]);
      await updateInChunks(db, updates);
      return { active: false, changed: updates.length, skippedExpired: 0 };
    }

    const nowMs = Date.now();
    let skippedExpired = 0;
    const updates = [];
    for (const d of jobsSnap.docs) {
      const job = d.data();
      if (job.isActive === true) continue;
      if (isJobExpired(job, nowMs)) {
        skippedExpired += 1;
        continue;
      }
      updates.push([d.ref, { isActive: true }]);
    }
    await updateInChunks(db, updates);
    return { active: true, changed: updates.length, skippedExpired };
  });
});

// ترقية/إلغاء الباقة. الترقية بتحط plan:"premium" + planExpiresAt (لو كان مدفوع وصلاحيته لسه
// سارية بنزوّد المدة على تاريخ الانتهاء الحالي مش من النهاردة) + بتصفّر expiryReminderSent عشان
// premiumExpiryReminders تتابع الباقة الجديدة. الإلغاء بيرجّع plan:"free" ويشيل planExpiresAt
// وبيلغي تمييز وظايفه النشطة (إلا اللي featuredByAdmin) — نفس تأثير الانتهاء التلقائي في
// premiumExpiryReminders.
exports.adminSetEmployerPlan = onCall({ timeoutSeconds: 120 }, async (request) => {
  assertAdminCaller(request);
  const plan = request.data?.plan;
  if (plan !== "premium" && plan !== "free") {
    throw new HttpsError("invalid-argument", "plan لازم يكون premium أو free");
  }

  return guardedAdminAction("adminSetEmployerPlan", async () => {
    const db = getFirestore();
    const { employerId, ref, data } = await loadEmployerForAdminAction(db, request.data?.employerId);

    if (plan === "premium") {
      const months = request.data?.months === undefined ? 3 : request.data.months;
      if (!Number.isInteger(months) || months < 1 || months > 36) {
        throw new HttpsError("invalid-argument", "المدة لازم تكون من 1 لـ36 شهر");
      }
      // باقة مدفوعة من غير تاريخ انتهاء (مفتوحة): مفيش تاريخ نمدّ عليه، فبنرفض قبل أي كتابة بدل ما
      // تتحول بالغلط لباقة بتنتهي بعد months من النهارده — نفس تعامل adminGrantReferralReward.
      if (data.plan === "premium" && !data.planExpiresAt) {
        throw new HttpsError("failed-precondition", "باقة هذا الحساب غير محددة المدة، لا يمكن إضافة مدة عليها");
      }
      const nowMs = Date.now();
      let base = new Date(nowMs);
      if (data.plan === "premium" && data.planExpiresAt && data.planExpiresAt.toMillis() > nowMs) {
        base = data.planExpiresAt.toDate();
      }
      const expiresAt = new Date(base.getTime());
      expiresAt.setMonth(expiresAt.getMonth() + months);
      await ref.update({ plan: "premium", planExpiresAt: Timestamp.fromDate(expiresAt), expiryReminderSent: false });
      return { plan: "premium", planExpiresAtMillis: expiresAt.getTime() };
    }

    await ref.update({ plan: "free", planExpiresAt: FieldValue.delete(), expiryReminderSent: FieldValue.delete() });
    const featuredSnap = await db
      .collection("job_posts")
      .where("employerId", "==", employerId)
      .where("isActive", "==", true)
      .where("featured", "==", true)
      .get();
    const updates = featuredSnap.docs
      .filter((d) => d.data().featuredByAdmin !== true)
      .map((d) => [d.ref, { featured: false }]);
    await updateInChunks(db, updates);
    return { plan: "free", planExpiresAtMillis: null };
  });
});

// إشعار push بمقال/نموذج من لوحة الأدمن (قسم "إرسال إشعار"). المنطق كله في articlePush.js. maxInstances: 1
// مع الـtransaction بتاعة push_broadcasts عشان إرسال واحد بس كل 24 ساعة.
exports.adminSendArticlePush = onCall({ timeoutSeconds: 540, maxInstances: 1 }, async (request) => {
  assertAdminCaller(request);
  return guardedAdminAction("adminSendArticlePush", () =>
    runArticlePush({ db: getFirestore(), messaging: getMessaging(), logger, auth: request.auth, data: request.data })
  );
});

// حذف نهائي (غير قابل للتراجع) — لازم confirmCompanyName يطابق اسم الشركة بالظبط (نفس شرط
// الواجهة، بيتأكد منه هنا كمان). بيمسح: حساب Auth، employers/{uid} (ومعاه private/contact)،
// users/{uid} (ومعاه fcmTokens)، وظايفه (ومعاها private/contact وjob_views وjob_contact_views)، وكل
// applications/invitations/contact_reveals/job_reports بـemployerId بتاعه، وإشعاراته، ولوجو
// الشركة في Storage. مش بيمسح saved_jobs اللي حافظاها باحثين لوظايفه (الكود الحالي بيتعامل
// مع وظيفة محذوفة وبينضّفها لوحده). ترتيب مقصود: قطع الجلسات الأول، وemployers/{uid} آخر
// حاجة عشان لو أي خطوة فشلت يفضل المستند موجود وإعادة المحاولة تكمّل.
exports.adminDeleteEmployer = onCall({ timeoutSeconds: 540 }, async (request) => {
  assertAdminCaller(request);

  return guardedAdminAction("adminDeleteEmployer", async () => {
    const db = getFirestore();
    const { employerId, ref, data, authUserExists } = await loadEmployerForAdminAction(db, request.data?.employerId);

    const expectedName = (data.companyName || "").trim() || employerId;
    const typedName = typeof request.data?.confirmCompanyName === "string" ? request.data.confirmCompanyName.trim() : "";
    if (typedName !== expectedName) {
      throw new HttpsError("failed-precondition", "اسم الشركة المكتوب مش مطابق");
    }

    if (authUserExists) {
      await getAuth().updateUser(employerId, { disabled: true });
      await getAuth().revokeRefreshTokens(employerId);
    }

    const counts = {};
    const jobsSnap = await db.collection("job_posts").where("employerId", "==", employerId).get();
    counts.jobs = jobsSnap.size;
    for (const d of jobsSnap.docs) {
      await db.recursiveDelete(db.collection("job_contact_views").doc(d.id));
      await db.collection("job_views").doc(d.id).delete();
      // recursiveDelete بدل delete: بيمسح الوظيفة ومعاها subcollections بتاعتها (private/contact)
      await db.recursiveDelete(d.ref);
    }
    counts.applications = await deleteQueryDocs(db, db.collection("applications").where("employerId", "==", employerId));
    counts.invitations = await deleteQueryDocs(db, db.collection("invitations").where("employerId", "==", employerId));
    counts.contactReveals = await deleteQueryDocs(db, db.collection("contact_reveals").where("employerId", "==", employerId));
    counts.jobReports = await deleteQueryDocs(db, db.collection("job_reports").where("employerId", "==", employerId));
    counts.notifications = await deleteQueryDocs(db, db.collection("notifications").where("userId", "==", employerId));

    await db.recursiveDelete(db.collection("users").doc(employerId));

    try {
      await getStorage().bucket().deleteFiles({ prefix: `logos/${employerId}/` });
    } catch (err) {
      logger.warn(`adminDeleteEmployer: فشل مسح لوجو ${employerId} من Storage (غير حرج)`, err);
    }

    if (authUserExists) {
      try {
        await getAuth().deleteUser(employerId);
      } catch (err) {
        if (err.code !== "auth/user-not-found") throw err;
      }
    }

    // ربط الشركة (employer_company/{uid}، وmembers وbannedByCompany في companies/{key}) — شوف companyAdmin.js
    const companyCleanup = await removeEmployerFromCompany(db, employerId);
    counts.companyLinks = companyCleanup.linkRemoved ? 1 : 0;
    counts.companiesUpdated = companyCleanup.companiesUpdated;
    // company_links/{uid} وcompany_link_reviews/{uid} (روابط الموقع والسوشيال) — شوف companyLinks.js
    await deleteCompanyLinks(db, employerId);

    await db.recursiveDelete(ref);
    logger.info(`adminDeleteEmployer: اتمسح صاحب العمل ${employerId} (${expectedName})`, counts);
    return { deleted: true, counts };
  });
});

// ═══ إحالات أصحاب الأعمال (رابط ?ref=<uid>) ═══
// الإحالة بتتسجل في referrals/{referredUid} = { referrerId, referredAt, suspicious } بالـAdmin SDK بس
// (مفيش قاعدة Firestore للمجموعة دي، فالكلاينت مبيقدرش يقراها أو يكتبها). "مؤهلة" = الحساب المُحال
// مش محظور، وإيميله متأكد أو مسجّل بالتليفون (provider تليفون في Auth)، ونشر وظيفة واحدة على الأقل —
// بتتحسب وقت الطلب مش بتتخزن. كل 5 إحالات مؤهلة ومش مستخدمة = 3 أشهر من الباقة المدفوعة، بموافقة
// يدوية من الأدمن بس (adminGrantReferralReward)، والقرار (منح أو رفض) بيتسجل في referral_rewards
// والإحالات اللي فيه متتحسبش تاني.
const REFERRAL_REWARD_SIZE = 5;
const REFERRAL_REWARD_MONTHS = 3;
const REFERRAL_CLAIM_WINDOW_MS = 24 * 60 * 60 * 1000;
const REFERRAL_MAX_PER_REFERRER = 500;
const REFERRAL_UID_PATTERN = /^[A-Za-z0-9]{20,40}$/;

const normalizePhoneDigits = (value) => (typeof value === "string" ? value.replace(/\D/g, "").replace(/^20/, "0") : "");

// حالة Auth لمجموعة uids (getUsers بيقبل 100 في النداء): verified = إيميل متأكد أو provider تليفون
async function loadReferralAuthInfo(uids) {
  const info = new Map();
  for (let i = 0; i < uids.length; i += 100) {
    const result = await getAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const user of result.users) {
      const hasPhoneProvider = (user.providerData || []).some((p) => p.providerId === "phone");
      info.set(user.uid, { verified: user.emailVerified === true || hasPhoneProvider, phoneNumber: user.phoneNumber || "" });
    }
  }
  return info;
}

// الإحالات المستخدمة قبل كده (منح أو رفض) لصاحب إحالة واحد
function usedReferralIds(rewardDocs) {
  const used = new Set();
  for (const d of rewardDocs) for (const id of d.get("referredIds") || []) used.add(id);
  return used;
}

// تقييم الإحالات: لكل حساب مُحال (بترتيب referredAt) هل هو مؤهل. tx اختياري (القراءة جوه transaction).
async function evaluateReferrals(db, tx, referralDocs, authInfo, { stopAfterQualified } = {}) {
  const read = (refOrQuery) => (tx ? tx.get(refOrQuery) : refOrQuery.get());
  const sorted = [...referralDocs].sort(
    (a, b) => (a.get("referredAt")?.toMillis?.() || 0) - (b.get("referredAt")?.toMillis?.() || 0)
  );
  const results = [];
  let qualifiedCount = 0;
  for (const d of sorted) {
    if (stopAfterQualified && qualifiedCount >= stopAfterQualified) break;
    const referredId = d.id;
    const employerSnap = await read(db.collection("employers").doc(referredId));
    const jobsSnap = await read(db.collection("job_posts").where("employerId", "==", referredId).limit(1));
    const exists = employerSnap.exists;
    const banned = exists && employerSnap.get("banned") === true;
    const verified = authInfo.get(referredId)?.verified === true;
    const hasJob = !jobsSnap.empty;
    const qualified = exists && !banned && verified && hasJob;
    if (qualified) qualifiedCount++;
    results.push({ referredId, referral: d, employerSnap, exists, banned, verified, hasJob, qualified });
  }
  return results;
}

// بيتنادى من EmployerOnboardingForm بعد إنشاء الشركة لأول مرة، لو فيه ref محفوظ. الرد حالة بس
// (recorded / already-claimed / rejected + سبب) عشان الكلاينت يمسح الـref المحفوظ في كل الحالات.
exports.claimEmployerReferral = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
  }
  const uid = request.auth.uid;
  const referrerId = typeof request.data?.ref === "string" ? request.data.ref.trim() : "";
  if (!REFERRAL_UID_PATTERN.test(referrerId)) return { status: "rejected", reason: "invalid-ref" };
  if (referrerId === uid) return { status: "rejected", reason: "self-referral" };

  const db = getFirestore();
  try {
    const [referredSnap, referrerSnap, referredContactSnap, referrerContactSnap] = await db.getAll(
      db.collection("employers").doc(uid),
      db.collection("employers").doc(referrerId),
      db.collection("employers").doc(uid).collection("private").doc("contact"),
      db.collection("employers").doc(referrerId).collection("private").doc("contact")
    );
    if (!referredSnap.exists) return { status: "rejected", reason: "no-company" };
    const createdAtMs = referredSnap.get("createdAt")?.toMillis?.();
    if (!createdAtMs || Date.now() - createdAtMs > REFERRAL_CLAIM_WINDOW_MS) {
      return { status: "rejected", reason: "too-late" };
    }
    if (!referrerSnap.exists || referrerSnap.get("banned") === true) {
      return { status: "rejected", reason: "referrer-unavailable" };
    }

    // علامة للأدمن بس (مش رفض): نفس رقم التليفون في بيانات تواصل الشركتين
    // (employers/{uid}/private/contact.phone)، أو نفس رقم الدخول بالتليفون في Auth
    const suspicious = [];
    const referredContactPhone = normalizePhoneDigits(referredContactSnap.exists ? referredContactSnap.get("phone") : "");
    const referrerContactPhone = normalizePhoneDigits(referrerContactSnap.exists ? referrerContactSnap.get("phone") : "");
    if (referredContactPhone && referredContactPhone === referrerContactPhone) suspicious.push("same_contact_phone");
    const authInfo = await loadReferralAuthInfo([uid, referrerId]);
    const referredAuthPhone = normalizePhoneDigits(authInfo.get(uid)?.phoneNumber);
    const referrerAuthPhone = normalizePhoneDigits(authInfo.get(referrerId)?.phoneNumber);
    if (referredAuthPhone && referredAuthPhone === referrerAuthPhone) suspicious.push("same_auth_phone");

    try {
      // create: أول إحالة صالحة بس هي اللي بتتسجل، ونداءين في نفس الوقت التاني بيفشل
      await db.collection("referrals").doc(uid).create({
        referrerId,
        referredAt: FieldValue.serverTimestamp(),
        suspicious,
      });
    } catch (err) {
      if (err.code === 6) return { status: "already-claimed" };
      throw err;
    }
    return { status: "recorded" };
  } catch (err) {
    logger.error("claimEmployerReferral: فشل تسجيل الإحالة", err);
    throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
  }
});

// عدّاد CompanyTab: أعداد بس، من غير أي اسم أو id للشركات المُحالة
exports.getMyReferralStats = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "لازم تسجل دخول الأول");
  }
  const uid = request.auth.uid;
  const db = getFirestore();
  try {
    const [referralsSnap, rewardsSnap] = await Promise.all([
      db.collection("referrals").where("referrerId", "==", uid).limit(REFERRAL_MAX_PER_REFERRER).get(),
      db.collection("referral_rewards").where("referrerId", "==", uid).get(),
    ]);
    const used = usedReferralIds(rewardsSnap.docs);
    const authInfo = await loadReferralAuthInfo(referralsSnap.docs.map((d) => d.id));
    const evaluated = await evaluateReferrals(db, null, referralsSnap.docs, authInfo);
    const qualifiedTotal = evaluated.filter((r) => r.qualified).length;
    const qualifiedAvailable = evaluated.filter((r) => r.qualified && !used.has(r.referredId)).length;
    return {
      referred: evaluated.length,
      qualifiedTotal,
      qualifiedAvailable,
      pending: evaluated.length - qualifiedTotal,
      rewardsGranted: rewardsSnap.docs.filter((d) => d.get("status") === "granted").length,
      rewardSize: REFERRAL_REWARD_SIZE,
      rewardMonths: REFERRAL_REWARD_MONTHS,
    };
  } catch (err) {
    logger.error("getMyReferralStats: فشل حساب الإحالات", err);
    throw new HttpsError("internal", "حصلت مشكلة، حاول تاني");
  }
});

// لوحة الأدمن: أصحاب الإحالة اللي عندهم 5 إحالات مؤهلة ومش مستخدمة أو أكتر، ومعاهم تفاصيل كل
// حساب مُحال (للمراجعة اليدوية ضد الحسابات الوهمية)
exports.adminListReferralCandidates = onCall({ timeoutSeconds: 300 }, async (request) => {
  assertAdminCaller(request);
  return guardedAdminAction("adminListReferralCandidates", async () => {
    const db = getFirestore();
    const [referralsSnap, rewardsSnap] = await Promise.all([
      db.collection("referrals").get(),
      db.collection("referral_rewards").get(),
    ]);
    const byReferrer = new Map();
    for (const d of referralsSnap.docs) {
      const referrerId = d.get("referrerId");
      if (!byReferrer.has(referrerId)) byReferrer.set(referrerId, []);
      byReferrer.get(referrerId).push(d);
    }
    const rewardsByReferrer = new Map();
    for (const d of rewardsSnap.docs) {
      const referrerId = d.get("referrerId");
      if (!rewardsByReferrer.has(referrerId)) rewardsByReferrer.set(referrerId, []);
      rewardsByReferrer.get(referrerId).push(d);
    }
    const authInfo = await loadReferralAuthInfo(referralsSnap.docs.map((d) => d.id));

    const candidates = [];
    for (const [referrerId, docs] of byReferrer) {
      const used = usedReferralIds(rewardsByReferrer.get(referrerId) || []);
      // لو الإحالات غير المستخدمة أقل من 5 أصلًا، مفيش داعي لأي قراءة (الوظايف وحالة الحسابات)
      const unusedCount = docs.filter((d) => !used.has(d.id)).length;
      if (unusedCount < REFERRAL_REWARD_SIZE) continue;
      const evaluated = await evaluateReferrals(db, null, docs, authInfo);
      const available = evaluated.filter((r) => r.qualified && !used.has(r.referredId));
      if (available.length < REFERRAL_REWARD_SIZE) continue;
      const referrerSnap = await db.collection("employers").doc(referrerId).get();
      const referred = [];
      for (const r of evaluated) {
        const jobCount = r.exists
          ? (await db.collection("job_posts").where("employerId", "==", r.referredId).count().get()).data().count
          : 0;
        referred.push({
          employerId: r.referredId,
          companyName: r.exists ? r.employerSnap.get("companyName") || "" : "",
          createdAtMillis: r.exists ? r.employerSnap.get("createdAt")?.toMillis?.() || null : null,
          referredAtMillis: r.referral.get("referredAt")?.toMillis?.() || null,
          verified: r.verified,
          jobCount,
          banned: r.banned,
          exists: r.exists,
          suspicious: r.referral.get("suspicious") || [],
          qualified: r.qualified,
          used: used.has(r.referredId),
        });
      }
      candidates.push({
        referrerId,
        companyName: referrerSnap.exists ? referrerSnap.get("companyName") || "" : "",
        plan: referrerSnap.exists ? referrerSnap.get("plan") || "free" : "",
        planExpiresAtMillis: referrerSnap.exists ? referrerSnap.get("planExpiresAt")?.toMillis?.() || null : null,
        banned: referrerSnap.exists && referrerSnap.get("banned") === true,
        qualifiedAvailable: available.length,
        rewardsGranted: (rewardsByReferrer.get(referrerId) || []).filter((d) => d.get("status") === "granted").length,
        referred,
      });
    }
    return { candidates, rewardSize: REFERRAL_REWARD_SIZE, rewardMonths: REFERRAL_REWARD_MONTHS };
  });
});

// ═══ حسابات أصحاب أعمال مشتبه إنها لنفس الشركة (لوحة الأدمن، تاب أصحاب الأعمال) ═══
// قراءة بس، مفيش أي كتابة. بيجمّع الحسابات اللي بتشترك في: رقم الدخول بالتليفون (Auth، متأكد بالـSMS)،
// أو رقم التواصل في employers/{uid}/private/contact، أو دومين إيميل شركة (مش دومين عام)، أو اسم الشركة
// بعد التطبيع ("الاسم فقط" — مؤشر أضعف). الرد ما بيرجّعش أي تليفون ولا إيميل: نوع التطابق والأسماء والأعداد بس.
const DUP_PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com", "hotmail.com", "hotmail.co.uk",
  "outlook.com", "outlook.sa", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com",
  "protonmail.com", "proton.me", "mail.com", "gmx.com", "yandex.com", "zoho.com", "elshoghl.internal",
]);
const DUP_HIDDEN_CHARS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// كلمات عامة في أسماء الشركات بتتشال قبل المقارنة (بعد توحيد الحروف: ة→ه، أ/إ/آ→ا، ى→ي)
const DUP_NAME_STOPWORDS = new Set([
  "شركه", "مؤسسه", "موسسه", "مصنع", "مصانع", "للتجاره", "التجاريه", "تجاريه", "للتجاره والتوزيع", "مجموعه",
  "ش", "م", "ذ", "co", "company", "corp", "ltd", "llc", "inc", "group",
]);

// نفس منطق normalizeEgyptianPhone في web-next/src/lib/phoneAuth.ts (أرقام عربية، حروف مخفية، مسافات وشرط)،
// وبعدها لو مش رقم مصري معروف: الأرقام بس (8 أرقام على الأقل) عشان الأرقام الأجنبية والأرضية تتقارن برضه.
function dupPhoneKey(raw) {
  if (typeof raw !== "string") return "";
  const digits = raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(DUP_HIDDEN_CHARS, "")
    .replace(/[\s-]/g, "");
  if (/^01[0125]\d{8}$/.test(digits)) return "+20" + digits.slice(1);
  if (/^\+201[0125]\d{8}$/.test(digits)) return digits;
  if (/^201[0125]\d{8}$/.test(digits)) return "+" + digits;
  const only = digits.replace(/\D/g, "");
  return only.length >= 8 ? only : "";
}

function dupEmailDomain(email) {
  if (typeof email !== "string") return "";
  const domain = email.replace(DUP_HIDDEN_CHARS, "").trim().toLowerCase().split("@")[1] || "";
  return domain && !DUP_PUBLIC_EMAIL_DOMAINS.has(domain) ? domain : "";
}

function dupNameKey(name) {
  if (typeof name !== "string") return "";
  const words = name
    .replace(DUP_HIDDEN_CHARS, "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !DUP_NAME_STOPWORDS.has(w));
  if (words.length && words[0].length > 3 && words[0].startsWith("ال")) words[0] = words[0].slice(2);
  const key = words.join(" ");
  return key.length >= 3 ? key : "";
}

const DUP_MATCH_LABELS = {
  auth_phone: "نفس رقم الدخول بالتليفون",
  contact_phone: "نفس رقم التواصل",
  email_domain: "نفس دومين البريد الإلكتروني",
  company_name: "الاسم فقط",
};

exports.adminListDuplicateEmployers = onCall({ timeoutSeconds: 300 }, async (request) => {
  assertAdminCaller(request);
  return guardedAdminAction("adminListDuplicateEmployers", async () => {
    const db = getFirestore();
    const employersSnap = await db.collection("employers").select("companyName", "plan").get();
    const ids = employersSnap.docs.map((d) => d.id);
    const info = new Map(employersSnap.docs.map((d) => [d.id, { companyName: d.get("companyName") || "", plan: d.get("plan") === "premium" ? "premium" : "free" }]));

    // رقم التواصل الخاص (getAll على دفعات) ورقم الدخول والإيميل من Auth (getUsers بيقبل 100 في النداء)
    const contactPhone = new Map();
    for (let i = 0; i < ids.length; i += 300) {
      const snaps = await db.getAll(...ids.slice(i, i + 300).map((id) => db.collection("employers").doc(id).collection("private").doc("contact")));
      snaps.forEach((s) => { if (s.exists) contactPhone.set(s.ref.parent.parent.id, s.get("phone")); });
    }
    const authPhone = new Map(), emailDomain = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      const result = await getAuth().getUsers(ids.slice(i, i + 100).map((uid) => ({ uid })));
      for (const u of result.users) { authPhone.set(u.uid, u.phoneNumber || ""); emailDomain.set(u.uid, u.email || ""); }
    }

    // union-find: كل مفتاح مشترك بين حسابين أو أكتر بيربطهم، وأنواع التطابق بتتجمع على المجموعة
    const parent = new Map(ids.map((id) => [id, id]));
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const buckets = new Map(); // "type|key" → [uid]
    const add = (type, key, uid) => { if (!key) return; const k = `${type}|${key}`; if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(uid); };
    for (const id of ids) {
      add("auth_phone", dupPhoneKey(authPhone.get(id)), id);
      add("contact_phone", dupPhoneKey(contactPhone.get(id)), id);
      add("email_domain", dupEmailDomain(emailDomain.get(id)), id);
      add("company_name", dupNameKey(info.get(id).companyName), id);
    }
    const edges = [];
    for (const [k, members] of buckets) {
      if (members.length < 2) continue;
      const type = k.split("|")[0];
      for (const m of members.slice(1)) parent.set(find(m), find(members[0]));
      edges.push({ type, members });
    }
    const groupsMap = new Map();
    for (const { type, members } of edges) {
      const root = find(members[0]);
      if (!groupsMap.has(root)) groupsMap.set(root, { members: new Set(), types: new Set() });
      const g = groupsMap.get(root);
      members.forEach((m) => g.members.add(m));
      g.types.add(type);
    }

    // أعداد الوظايف للحسابات اللي في مجموعات بس (count من غير قراءة مستندات)
    const monthStart = Timestamp.fromDate(startOfCairoMonth());
    // الشركة الحالية لكل حساب في المجموعات (employer_company/{uid}.companyKey، ومفيش مستند = الـuid نفسه)
    const groupedIds = [...new Set([...groupsMap.values()].flatMap((g) => [...g.members]))];
    const companyLinks = new Map();
    for (let i = 0; i < groupedIds.length; i += 300) {
      const snaps = await db.getAll(...groupedIds.slice(i, i + 300).map((id) => db.collection("employer_company").doc(id)));
      snaps.forEach((s) => { if (s.exists && typeof s.get("companyKey") === "string" && s.get("companyKey")) companyLinks.set(s.id, s.get("companyKey")); });
    }
    const groups = [];
    for (const g of groupsMap.values()) {
      const accounts = [];
      for (const id of g.members) {
        const jobs = db.collection("job_posts").where("employerId", "==", id);
        const [month, total] = await Promise.all([jobs.where("createdAt", ">=", monthStart).count().get(), jobs.count().get()]);
        const link = companyLinks.get(id);
        accounts.push({ employerId: id, companyKey: link || id, companyName: info.get(id).companyName, plan: info.get(id).plan, jobsThisMonth: month.data().count, totalJobs: total.data().count });
      }
      accounts.sort((a, b) => b.jobsThisMonth - a.jobsThisMonth || b.totalJobs - a.totalJobs);
      const types = [...g.types];
      groups.push({
        matches: types.map((t) => DUP_MATCH_LABELS[t]),
        nameOnly: types.length === 1 && types[0] === "company_name",
        accountCount: accounts.length,
        jobsThisMonth: accounts.reduce((s, a) => s + a.jobsThisMonth, 0),
        totalJobs: accounts.reduce((s, a) => s + a.totalJobs, 0),
        accounts,
      });
    }
    groups.sort((a, b) => b.jobsThisMonth - a.jobsThisMonth || b.totalJobs - a.totalJobs || b.accountCount - a.accountCount);
    return { groups, employersScanned: ids.length, monthStartMillis: monthStart.toMillis() };
  });
});

// لوحة الأدمن (تاب أصحاب الأعمال): عدد الإحالات لكل صاحب إحالة، وعدد اللي عليها مؤشرات شك منهم. أعداد بس:
// من غير أي قراءة Auth، ومن غير أي بيانات عن الحسابات المُحالة (ids/تليفونات/إيميلات). بتقرا لحد
// REFERRAL_COUNTS_READ_LIMIT إحالة (حقلين بس بـselect)، ولو المجموعة أكبر بترجّع truncated: true.
const REFERRAL_COUNTS_READ_LIMIT = 2000;

exports.adminListReferralCounts = onCall(async (request) => {
  assertAdminCaller(request);
  return guardedAdminAction("adminListReferralCounts", async () => {
    const snap = await getFirestore()
      .collection("referrals")
      .select("referrerId", "suspicious")
      .limit(REFERRAL_COUNTS_READ_LIMIT + 1)
      .get();
    const truncated = snap.size > REFERRAL_COUNTS_READ_LIMIT;
    const docs = truncated ? snap.docs.slice(0, REFERRAL_COUNTS_READ_LIMIT) : snap.docs;
    const byReferrer = new Map();
    for (const d of docs) {
      const referrerId = d.get("referrerId");
      if (typeof referrerId !== "string" || !referrerId) continue;
      const entry = byReferrer.get(referrerId) || { referrerId, total: 0, suspicious: 0 };
      entry.total += 1;
      const suspicious = d.get("suspicious");
      if (Array.isArray(suspicious) && suspicious.length > 0) entry.suspicious += 1;
      byReferrer.set(referrerId, entry);
    }
    const counts = [...byReferrer.values()].sort((a, b) => b.total - a.total || b.suspicious - a.suspicious);
    return { counts, truncated, readLimit: REFERRAL_COUNTS_READ_LIMIT };
  });
});

// منح أو رفض مكافأة إحالة: الدالة بتختار بنفسها أول 5 إحالات مؤهلة ومش مستخدمة (مش بتقبل ids من
// الكلاينت)، جوه transaction. المعرّف {referrerId}_{رقم القرار} + create بيمنع أي قرارين متزامنين
// على نفس الإحالات. المنح بيمد الباقة 3 أشهر بنفس منطق adminSetEmployerPlan (من آخر تاريخ انتهاء
// لو الباقة لسه سارية).
exports.adminGrantReferralReward = onCall({ timeoutSeconds: 120 }, async (request) => {
  assertAdminCaller(request);
  const action = request.data?.action === "reject" ? "reject" : request.data?.action === "grant" ? "grant" : "";
  if (!action) {
    throw new HttpsError("invalid-argument", "action لازم يكون grant أو reject");
  }
  const reason = typeof request.data?.reason === "string" ? request.data.reason.trim().slice(0, 500) : "";

  return guardedAdminAction("adminGrantReferralReward", async () => {
    const db = getFirestore();
    const { employerId: referrerId, ref: referrerRef } = await loadEmployerForAdminAction(db, request.data?.referrerId);

    // حالة Auth (تأكيد الإيميل/التليفون) قبل الـtransaction — Auth مش جزء من Firestore
    const preSnap = await db.collection("referrals").where("referrerId", "==", referrerId).limit(REFERRAL_MAX_PER_REFERRER).get();
    const authInfo = await loadReferralAuthInfo(preSnap.docs.map((d) => d.id));

    return db.runTransaction(async (tx) => {
      const referrerSnap = await tx.get(referrerRef);
      const referralsSnap = await tx.get(
        db.collection("referrals").where("referrerId", "==", referrerId).limit(REFERRAL_MAX_PER_REFERRER)
      );
      const rewardsSnap = await tx.get(db.collection("referral_rewards").where("referrerId", "==", referrerId));
      const used = usedReferralIds(rewardsSnap.docs);
      const unusedDocs = referralsSnap.docs.filter((d) => !used.has(d.id));
      const evaluated = await evaluateReferrals(db, tx, unusedDocs, authInfo, { stopAfterQualified: REFERRAL_REWARD_SIZE });
      const chosen = evaluated.filter((r) => r.qualified).slice(0, REFERRAL_REWARD_SIZE).map((r) => r.referredId);
      if (chosen.length < REFERRAL_REWARD_SIZE) {
        throw new HttpsError("failed-precondition", `مفيش ${REFERRAL_REWARD_SIZE} إحالات مؤهلة ومش مستخدمة دلوقتي`);
      }

      const rewardRef = db.collection("referral_rewards").doc(`${referrerId}_${rewardsSnap.size + 1}`);
      const existing = await tx.get(rewardRef);
      if (existing.exists) {
        throw new HttpsError("aborted", "فيه قرار تاني اتسجل لنفس صاحب الإحالة في نفس اللحظة — حدّث الصفحة");
      }

      let planExpiresAtMillis = null;
      if (action === "grant") {
        const data = referrerSnap.data() || {};
        // باقة مدفوعة من غير تاريخ انتهاء (مفتوحة): المكافأة مينفعش تحطلها تاريخ انتهاء بالغلط
        if (data.plan === "premium" && !data.planExpiresAt) {
          throw new HttpsError("failed-precondition", "باقة هذا الحساب غير محددة المدة، لا يمكن إضافة مدة عليها");
        }
        const nowMs = Date.now();
        let base = new Date(nowMs);
        if (data.plan === "premium" && data.planExpiresAt && data.planExpiresAt.toMillis() > nowMs) {
          base = data.planExpiresAt.toDate();
        }
        const expiresAt = new Date(base.getTime());
        expiresAt.setMonth(expiresAt.getMonth() + REFERRAL_REWARD_MONTHS);
        planExpiresAtMillis = expiresAt.getTime();
        tx.update(referrerRef, { plan: "premium", planExpiresAt: Timestamp.fromDate(expiresAt), expiryReminderSent: false });
      }

      tx.create(rewardRef, {
        referrerId,
        referredIds: chosen,
        status: action === "grant" ? "granted" : "rejected",
        reason,
        months: action === "grant" ? REFERRAL_REWARD_MONTHS : 0,
        decidedAt: FieldValue.serverTimestamp(),
        decidedBy: request.auth.token.email || request.auth.uid,
      });
      return { status: action === "grant" ? "granted" : "rejected", rewardId: rewardRef.id, planExpiresAtMillis };
    });
  });
});

// نشر وظيفة جديدة من السيرفر بحد شهري على مستوى الشركة (المرحلة 2). المنطق كله في submitJobPost.js، والوضع الافتراضي
// "ظل": بيسجّل submitJobPost_would_block في اللوج من غير ما يرفض — الرفض بيتفعّل بـSUBMIT_JOB_ENFORCE=true في functions/.env.
// نفس خيارات callables أصحاب العمل التانية (من غير خيارات زيادة). الوظيفة بتتكتب بنفس شكل PostJobTab.tsx، فـ
// onNewJobPostMatchSeekers وonNewJobPostNotifyAdmins بيشتغلوا عليها عادي.
const submitJobPostHandler = createSubmitJobPost({
  getDb: () => getFirestore(),
  startOfCairoMonth,
  adminEmails: ADMIN_EMAILS,
  logger,
  pingIndexNow: postIndexNow,
});
exports.submitJobPost = onCall(async (request) => submitJobPostHandler(request));

// تجديد وظيفة منتهية أو باقي على انتهائها 3 أيام أو أقل. بيتحسب وظيفة في نفس العداد الشهري، والحد هنا مطبّق فعليًا
// (مش وضع ظل). المنطق كله في renewJobPost.js.
const renewJobPostHandler = createRenewJobPost({
  getDb: () => getFirestore(),
  startOfCairoMonth,
  adminEmails: ADMIN_EMAILS,
  logger,
});
exports.renewJobPost = onCall(async (request) => renewJobPostHandler(request));

// أدوات الأدمن للشركات (المرحلة 2، الخطوة 3): ربط/فك ربط حسابات كشركة واحدة، الوكالة، الحد الشهري المخصص، والعرض.
// المنطق كله في companyAdmin.js؛ نفس فحص الأدمن (assertAdminCaller) ونفس guardedAdminAction ونفس timeout الـcallables
// الإدارية التانية. حساب أدمن (نفس فحص loadEmployerForAdminAction: إيميل Auth في ADMIN_EMAILS) مبيتربطش بشركة.
async function isAdminAuthUid(uid) {
  try {
    const user = await getAuth().getUser(uid);
    return ADMIN_EMAILS.includes(user.email || "");
  } catch (err) {
    if (err.code === "auth/user-not-found") return false;
    throw err;
  }
}
const companyAdmin = createCompanyAdmin({
  getDb: () => getFirestore(),
  startOfCairoMonth,
  assertAdminCaller,
  guardedAdminAction,
  isAdminUid: isAdminAuthUid,
  banEmployer: (uid, banned) => employerBan.setEmployerBannedCore(uid, banned),
});
exports.adminGetCompany = onCall({ timeoutSeconds: 300 }, (request) => companyAdmin.adminGetCompany(request));
exports.adminListCompanies = onCall({ timeoutSeconds: 300 }, (request) => companyAdmin.adminListCompanies(request));
exports.adminLinkEmployers = onCall({ timeoutSeconds: 300 }, (request) => companyAdmin.adminLinkEmployers(request));
exports.adminUnlinkEmployer = onCall({ timeoutSeconds: 300 }, (request) => companyAdmin.adminUnlinkEmployer(request));
exports.adminSetCompanyAgency = onCall({ timeoutSeconds: 300 }, (request) => companyAdmin.adminSetCompanyAgency(request));
exports.adminSetCompanyLimit = onCall({ timeoutSeconds: 300 }, (request) => companyAdmin.adminSetCompanyLimit(request));
// حظر/فك حظر شركة كاملة (كل حساباتها بنفس حظر الحساب الواحد، على دفعات) — نفس timeout حذف صاحب العمل
exports.adminSetCompanyBanned = onCall({ timeoutSeconds: 540 }, (request) => companyAdmin.adminSetCompanyBanned(request));

// ═══ حذف حساب باحث ═══
// كل المنطق في seekerDeletion.js. زرار الباحث نفسه (المرحلة 2) هيستخدم نفس deleteSeeker بـsource "self" وuid من request.auth.
const seekerDeletion = createSeekerDeletion({
  getDb: () => getFirestore(),
  getAuth: () => getAuth(),
  getBucket: () => getStorage().bucket(),
  logger,
  adminEmails: ADMIN_EMAILS,
  assertAdminCaller,
  phoneKey: dupPhoneKey,
  phoneVariants: phoneContactVariants,
});
exports.adminFindSeeker = onCall((request) => seekerDeletion.adminFindSeeker(request));
exports.adminDeleteSeeker = onCall({ timeoutSeconds: 540 }, (request) => seekerDeletion.adminDeleteSeeker(request));
exports.seekerDeletionFollowUp = onSchedule(
  { schedule: "30 4 * * *", timeZone: "Africa/Cairo", timeoutSeconds: 540 },
  async () => {
    await seekerDeletion.followUp();
  }
);

// أداة مؤقتة: نقل الراتب المتوقع المخفي لـprivate/contact (المنطق في privateSalary.js). بتتمسح بعد ما النقل يخلص.
const privateSalary = createPrivateSalaryMigration({ getDb: () => getFirestore(), logger, assertAdminCaller });
exports.adminMigratePrivateSalary = onCall({ timeoutSeconds: 540 }, (request) => privateSalary.adminMigratePrivateSalary(request));

// ═══ روابط الشركة (الموقع الإلكتروني وفيسبوك ولينكدإن وإنستجرام) ═══
// المنطق كله في companyLinks.js. فحص Web Risk بحساب الخدمة الافتراضي للدالة نفسها، من غير أي مفتاح أو secret. الـcredential
// بيتعمل عند أول فحص بس.
let webRiskCredential = null;
const companyLinks = createCompanyLinks({
  getDb: () => getFirestore(),
  isUnsafe: createWebRiskCheck({
    getAccessToken: async () => {
      webRiskCredential ||= applicationDefault();
      return (await webRiskCredential.getAccessToken()).access_token;
    },
    logger,
  }),
  assertAdminCaller,
  guardedAdminAction,
  logger,
});
exports.submitCompanyLinks = onCall((request) => companyLinks.submitCompanyLinks(request));
exports.adminReviewCompanyWebsite = onCall((request) => companyLinks.adminReviewCompanyWebsite(request));
exports.adminClearCompanyLinks = onCall((request) => companyLinks.adminClearCompanyLinks(request));
