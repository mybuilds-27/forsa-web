"use client";

import { useState } from "react";
import { adminActionErrorMessage } from "@/lib/adminEmployers";
import { adminSendArticlePush, PUSH_BODY_MAX, PUSH_TITLE_MAX, type PushAudience, type PushMode } from "@/lib/adminPush";

// قسم "إرسال إشعار" في لوحة الإدارة: push لمقال أو نموذج أو وصف وظيفي عن طريق adminSendArticlePush.
// القايمة من content بتتحمّل بزرار "عرض" (import وقت الضغط) عشان نصوص المقالات متتقلش اللوحة.
// "إرسال للكل" بيشتغل بس بعد "احسب العدد" بنفس البيانات: أي تعديل بيلغي العدد ولازم يتحسب تاني.
type Item = { link: string; title: string; audience: PushAudience };
type ItemGroup = { label: string; items: Item[] };
type Message = { text: string; error: boolean };

const DEFAULT_TITLE = "مقال جديد على الشغل";
const AUDIENCE_LABELS: Record<PushAudience, string> = {
  seekers: "الباحثين عن عمل",
  employers: "أصحاب العمل",
  all: "الكل",
};

async function loadGroups(): Promise<ItemGroup[]> {
  const [{ articles }, { hrTemplates }, { jobDescriptions }] = await Promise.all([
    import("@/content/articles"),
    import("@/content/hr-templates"),
    import("@/content/job-descriptions"),
  ]);
  return [
    {
      label: "المقالات",
      items: articles.map((a) => ({
        link: `/articles/${a.slug}`,
        title: a.title,
        audience: a.category === "employers" ? "employers" : "seekers",
      })),
    },
    { label: "نماذج HR", items: hrTemplates.map((t) => ({ link: `/hr-templates/${t.slug}`, title: t.title, audience: "employers" })) },
    { label: "نماذج الوصف الوظيفي", items: jobDescriptions.map((d) => ({ link: `/job-descriptions/${d.slug}`, title: d.title, audience: "employers" })) },
  ];
}

export default function ArticlePushAdminSection() {
  const [groups, setGroups] = useState<ItemGroup[] | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "error">("idle");
  const [link, setLink] = useState("");
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<PushAudience>("seekers");
  const [count, setCount] = useState<{ users: number; devices: number } | null>(null);
  const [busy, setBusy] = useState<PushMode | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  async function handleLoad() {
    setLoadState("loading");
    try {
      setGroups(await loadGroups());
      setLoadState("idle");
    } catch (err) {
      console.error("[ArticlePushAdminSection] فشل تحميل القايمة", err);
      setLoadState("error");
    }
  }

  // أي تعديل بيلغي العدد المحسوب والنتيجة القديمة
  function changed() {
    setCount(null);
    setMessage(null);
  }

  function handlePick(nextLink: string) {
    changed();
    setLink(nextLink);
    const item = groups?.flatMap((g) => g.items).find((i) => i.link === nextLink);
    setBody(item ? item.title.slice(0, PUSH_BODY_MAX) : "");
    if (item) setAudience(item.audience);
  }

  async function run(mode: PushMode) {
    if (mode === "send") {
      if (!count) return;
      const ok = window.confirm(
        `هيتبعت الإشعار لـ ${count.users} مستخدم (${count.devices} جهاز) — ${AUDIENCE_LABELS[audience]}.\n\n${title}\n${body}\n${link}\n\nمتأكد؟ الإرسال مينفعش يتلغى، ومسموح مرة واحدة كل 24 ساعة.`
      );
      if (!ok) return;
    }
    setBusy(mode);
    setMessage(null);
    try {
      const res = await adminSendArticlePush({ title: title.trim(), body: body.trim(), link, audience, mode });
      if (res.mode === "count") {
        setCount({ users: res.users, devices: res.devices });
        setMessage({ text: `هيوصل لـ ${res.users} مستخدم على ${res.devices} جهاز.`, error: false });
      } else {
        if (res.mode === "send") setCount(null);
        const label = res.mode === "test" ? "الإرسال التجريبي" : "الإرسال للكل";
        setMessage({ text: `${label}: ${res.devices} جهاز، نجح ${res.success}، فشل ${res.failure}.`, error: res.success === 0 });
      }
    } catch (err) {
      console.error("[ArticlePushAdminSection] فشل", mode, err);
      // نداء send ممكن يكون وصل للسيرفر رغم الخطأ، فلازم حساب جديد قبل أي محاولة تانية
      setCount(null);
      setMessage({ text: adminActionErrorMessage(err), error: true });
    } finally {
      setBusy(null);
    }
  }

  const ready = !!link && !!title.trim() && !!body.trim() && !busy;

  return (
    <div data-testid="article-push" style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>إرسال إشعار</h2>
      <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 12px" }}>
        إشعار بمقال أو نموذج لكل اللي مفعّلين التنبيهات (إرسال للكل مرة واحدة كل 24 ساعة)
      </p>
      {!groups &&
        (loadState === "loading" ? (
          <div style={{ fontSize: 12, color: "#4A5568", marginTop: 6 }}>جاري التحميل...</div>
        ) : (
          <button type="button" onClick={handleLoad} style={showBtnStyle}>
            {loadState === "error" ? "تعذر التحميل — إعادة المحاولة" : "عرض"}
          </button>
        ))}
      {groups && (
        <div style={boxStyle}>
          <label style={labelStyle}>
            المحتوى
            <select value={link} disabled={!!busy} onChange={(e) => handlePick(e.target.value)} style={inputStyle}>
              <option value="">اختار مقال أو نموذج</option>
              {groups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.items.map((i) => (
                    <option key={i.link} value={i.link}>{i.title}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div dir="ltr" style={{ fontSize: 12, color: "#4A5568", textAlign: "right", overflowWrap: "anywhere" }}>{link || "—"}</div>
          <label style={labelStyle}>
            العنوان ({title.length}/{PUSH_TITLE_MAX})
            <input
              type="text"
              value={title}
              maxLength={PUSH_TITLE_MAX}
              disabled={!!busy}
              onChange={(e) => {
                changed();
                setTitle(e.target.value);
              }}
              style={inputStyle}
            />
          </label>
          <label style={labelStyle}>
            النص ({body.length}/{PUSH_BODY_MAX})
            <textarea
              value={body}
              maxLength={PUSH_BODY_MAX}
              rows={2}
              disabled={!!busy}
              onChange={(e) => {
                changed();
                setBody(e.target.value);
              }}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </label>
          <label style={labelStyle}>
            الجمهور
            <select
              value={audience}
              disabled={!!busy}
              onChange={(e) => {
                changed();
                setAudience(e.target.value as PushAudience);
              }}
              style={inputStyle}
            >
              {(Object.keys(AUDIENCE_LABELS) as PushAudience[]).map((a) => (
                <option key={a} value={a}>{AUDIENCE_LABELS[a]}</option>
              ))}
            </select>
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={!ready} onClick={() => run("test")} style={btnStyle(ready)}>
              {busy === "test" ? "جاري الإرسال..." : "إرسال تجريبي لي"}
            </button>
            <button type="button" disabled={!ready} onClick={() => run("count")} style={btnStyle(ready)}>
              {busy === "count" ? "جاري الحساب..." : "احسب العدد"}
            </button>
            <button
              type="button"
              disabled={!ready || !count || count.devices === 0}
              onClick={() => run("send")}
              style={{ ...btnStyle(ready && !!count && count.devices > 0), background: "#14213D", color: "#fff" }}
            >
              {busy === "send" ? "جاري الإرسال..." : "إرسال للكل"}
            </button>
          </div>
          {message && (
            <div role="status" style={{ fontSize: 13, lineHeight: 1.8, color: message.error ? "#B03A14" : "#14213D" }}>{message.text}</div>
          )}
        </div>
      )}
    </div>
  );
}

// نفس شكل زرار "عرض" (OnDemandButton في admin/page.tsx)
const showBtnStyle: React.CSSProperties = {
  marginTop: 6,
  padding: "4px 12px",
  fontSize: 12,
  border: "1px solid #14213D",
  background: "transparent",
  borderRadius: 6,
  cursor: "pointer",
};
const boxStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: "12px 14px",
  border: "1px solid #14213D22",
  borderRadius: 8,
  background: "#F8F6F0",
};
const labelStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, fontWeight: 700 };
const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  border: "1px solid #ccc",
  borderRadius: 6,
  fontSize: 14,
  fontFamily: "inherit",
  background: "#fff",
};
function btnStyle(enabled: boolean): React.CSSProperties {
  return {
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 700,
    fontFamily: "inherit",
    border: "1px solid #14213D",
    borderRadius: 6,
    background: "transparent",
    cursor: enabled ? "pointer" : "not-allowed",
    opacity: enabled ? 1 : 0.5,
  };
}
