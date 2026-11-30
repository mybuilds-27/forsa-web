// منطق إرسال إشعار مقال من لوحة الأدمن (adminSendArticlePush في index.js). في ملف لوحده ومن غير
// initializeApp، وكل اعتماد خارجي (db وmessaging وlogger والوقت) بيتبعت من بره، عشان يتختبر بالـmock.
const { HttpsError } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");

const SITE_URL = "https://www.elshoghl.com";
const TITLE_MAX = 60;
const BODY_MAX = 120;
const TOKEN_BATCH_SIZE = 500; // حد sendEachForMulticast
const USER_READ_CHUNK = 100; // قراءات fcmTokens المتوازية في المرة الواحدة
const SEND_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const LINK_PATTERN = /^\/(articles|hr-templates|job-descriptions|tools)\/[A-Za-z0-9][A-Za-z0-9_/-]*$/;
const AUDIENCE_USER_TYPES = {
  seekers: ["job_seeker"],
  employers: ["employer"],
  all: ["job_seeker", "employer"],
};
const MODES = ["test", "count", "send"];

// أكواد FCM اللي معناها إن الـtoken نفسه مات. invalid-argument مش منهم: ممكن ييجي من رسالة فيها
// غلطة، ومسحه كان ممكن يشيل tokens سليمة لكل المستلمين.
const DEAD_TOKEN_CODES = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);

function isDeadTokenError(code) {
  return DEAD_TOKEN_CODES.has(code);
}

function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseInput(data) {
  const title = cleanText(data?.title);
  const body = cleanText(data?.body);
  const link = typeof data?.link === "string" ? data.link : "";
  const { audience, mode } = data || {};
  if (!title || title.length > TITLE_MAX) {
    throw new HttpsError("invalid-argument", `عنوان الإشعار مطلوب وبحد أقصى ${TITLE_MAX} حرف`);
  }
  if (!body || body.length > BODY_MAX) {
    throw new HttpsError("invalid-argument", `نص الإشعار مطلوب وبحد أقصى ${BODY_MAX} حرف`);
  }
  if (!LINK_PATTERN.test(link)) {
    throw new HttpsError("invalid-argument", "الرابط لازم يبدأ بـ /articles/ أو /hr-templates/ أو /job-descriptions/ أو /tools/");
  }
  if (typeof audience !== "string" || !Object.hasOwn(AUDIENCE_USER_TYPES, audience)) {
    throw new HttpsError("invalid-argument", "الجمهور لازم يكون seekers أو employers أو all");
  }
  if (!MODES.includes(mode)) {
    throw new HttpsError("invalid-argument", "mode لازم يكون test أو count أو send");
  }
  return { title, body, link, audience, mode };
}

// tokens كل يوزر من users/{uid}/fcmTokens. نفس الـtoken ممكن يكون عند أكتر من يوزر (جهاز مشترك)، فبيتبعتله
// مرة واحدة، ولو مات بيتمسح من عندهم كلهم. devices: token → refs.
async function collectDevices(userRefs) {
  const devices = new Map();
  let users = 0;
  for (const refs of chunk(userRefs, USER_READ_CHUNK)) {
    const snaps = await Promise.all(refs.map((ref) => ref.collection("fcmTokens").get()));
    for (const snap of snaps) {
      if (snap.empty) continue;
      users += 1;
      for (const d of snap.docs) devices.set(d.id, [...(devices.get(d.id) || []), d.ref]);
    }
  }
  return { users, devices };
}

async function collectRecipients(db, audience) {
  const snap = await db
    .collection("users")
    .where("pushEnabled", "==", true)
    .where("userType", "in", AUDIENCE_USER_TYPES[audience])
    .get();
  return collectDevices(snap.docs.map((d) => d.ref));
}

// دفعة ورا دفعة. فشل دفعة كاملة بيتحسب فشل لكل أجهزتها ومبيوقفش الباقي.
async function sendToDevices({ db, messaging, logger, devices, title, body, link }) {
  let success = 0;
  let failure = 0;
  const deadRefs = [];
  for (const tokens of chunk([...devices.keys()], TOKEN_BATCH_SIZE)) {
    try {
      const response = await messaging.sendEachForMulticast({
        tokens,
        notification: { title, body },
        webpush: {
          fcmOptions: { link: `${SITE_URL}${link}` },
          notification: { icon: "/icon-192.png" },
        },
      });
      success += response.successCount;
      failure += response.failureCount;
      response.responses.forEach((r, i) => {
        if (r.success) return;
        const code = r.error?.code;
        if (isDeadTokenError(code)) deadRefs.push(...devices.get(tokens[i]));
        else logger.warn(`adminSendArticlePush: فشل إرسال لجهاز (${code || "unknown"}) — الـtoken متمسحش`);
      });
    } catch (err) {
      failure += tokens.length;
      logger.error(`adminSendArticlePush: فشلت دفعة كاملة (${tokens.length} جهاز)`, err);
    }
  }
  for (const refs of chunk(deadRefs, TOKEN_BATCH_SIZE)) {
    try {
      const batch = db.batch();
      refs.forEach((ref) => batch.delete(ref));
      await batch.commit();
    } catch (err) {
      logger.error("adminSendArticlePush: فشل مسح tokens ميتة", err);
    }
  }
  return { success, failure };
}

// بيحجز الإرسال في push_broadcasts قبل ما يبعت (transaction، فنداءين مع بعض واحد بس منهم يعدّي). لو الدالة
// وقعت في نص الإرسال السجل بيفضل "sending" وبيمنع الإعادة 24 ساعة — أأمن من إشعار يوصل مرتين.
async function reserveBroadcast(db, nowMs, record) {
  const ref = db.collection("push_broadcasts").doc();
  await db.runTransaction(async (tx) => {
    const recent = await tx.get(
      db.collection("push_broadcasts").where("createdAt", ">", Timestamp.fromMillis(nowMs - SEND_COOLDOWN_MS)).limit(1)
    );
    if (!recent.empty) {
      const nextMs = recent.docs[0].data().createdAt.toMillis() + SEND_COOLDOWN_MS;
      const hours = Math.max(1, Math.ceil((nextMs - nowMs) / (60 * 60 * 1000)));
      throw new HttpsError("failed-precondition", `اتبعت إشعار للكل في آخر 24 ساعة. تقدر تبعت تاني بعد ${hours} ساعة تقريبًا.`);
    }
    tx.create(ref, { ...record, createdAt: Timestamp.fromMillis(nowMs), status: "sending" });
  });
  return ref;
}

async function runArticlePush({ db, messaging, logger, auth, data, nowMs = Date.now() }) {
  const { title, body, link, audience, mode } = parseInput(data);

  if (mode === "test") {
    const { devices } = await collectDevices([db.collection("users").doc(auth.uid)]);
    if (devices.size === 0) {
      throw new HttpsError("failed-precondition", "مفيش جهاز مفعّل عليه التنبيهات على حسابك — فعّلها من الموقع الأول");
    }
    const result = await sendToDevices({ db, messaging, logger, devices, title, body, link });
    return { mode, devices: devices.size, ...result };
  }

  const { users, devices } = await collectRecipients(db, audience);
  if (mode === "count") return { mode, users, devices: devices.size };

  if (devices.size === 0) {
    throw new HttpsError("failed-precondition", "مفيش أجهزة مفعّل عليها التنبيهات في الجمهور ده");
  }
  const ref = await reserveBroadcast(db, nowMs, {
    adminUid: auth.uid,
    adminEmail: auth.token.email,
    title,
    body,
    link,
    audience,
    users,
    devices: devices.size,
  });
  const result = await sendToDevices({ db, messaging, logger, devices, title, body, link });
  // الإرسال خلص فعلًا: فشل تسجيل النتيجة مينفعش يظهر للأدمن كإنه الإرسال فشل
  try {
    await ref.update({ ...result, status: "done" });
  } catch (err) {
    logger.error("adminSendArticlePush: الإرسال تم لكن تسجيل النتيجة فشل", err);
  }
  return { mode, users, devices: devices.size, ...result };
}

module.exports = { runArticlePush, isDeadTokenError };
