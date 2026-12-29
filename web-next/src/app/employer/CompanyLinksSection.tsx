"use client";

import { useCallback, useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { COMPANY_LINK_FIELDS, EMPTY_COMPANY_LINKS, normalizeCompanyLink, type CompanyLinkField, type CompanyLinks, type WebsiteStatus } from "@/lib/companyLinks";
import { companyLinksError, submitCompanyLinks } from "@/lib/companyLinksActions";

// قسم "روابط الشركة" تحت بيانات الشركة في CompanyTab، بزرار حفظ لوحده. الحفظ من السيرفر بس (submitCompanyLinks).
// السوشيال من company_links/{uid} والموقع وحالته من company_link_reviews/{uid} (العام فيه الموقع المعتمد بس).
const WEBSITE_NOTES: Partial<Record<NonNullable<WebsiteStatus>, { text: string; color: string; background: string }>> = {
  pending: {
    text: "رابط الموقع الإلكتروني قيد المراجعة، وسيظهر في صفحة الشركة بعد الموافقة عليه.",
    color: "#8A570D",
    background: "rgba(232,163,61,0.15)",
  },
  rejected: {
    text: "لم تتم الموافقة على رابط الموقع الإلكتروني. يمكنك تعديله وإرساله للمراجعة مرة أخرى.",
    color: "#B03A14",
    background: "#FBEAE3",
  },
};

async function readLinks(uid: string): Promise<{ links: CompanyLinks; websiteStatus: WebsiteStatus }> {
  const [pub, review] = await Promise.all([getDoc(doc(db, "company_links", uid)), getDoc(doc(db, "company_link_reviews", uid))]);
  const p = pub.data() || {};
  const r = review.data() || {};
  return {
    links: { websiteURL: r.websiteURL || "", facebookURL: p.facebookURL || "", linkedinURL: p.linkedinURL || "", instagramURL: p.instagramURL || "" },
    websiteStatus: r.websiteStatus || null,
  };
}

export default function CompanyLinksSection({ employerId }: { employerId: string }) {
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [links, setLinks] = useState<CompanyLinks>(EMPTY_COMPANY_LINKS);
  const [websiteStatus, setWebsiteStatus] = useState<WebsiteStatus>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CompanyLinkField, string>>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(
    () =>
      readLinks(employerId).then(
        (current) => {
          setLinks(current.links);
          setWebsiteStatus(current.websiteStatus);
          setLoadState("ready");
        },
        (err) => {
          console.error("[CompanyLinksSection] load failed", err);
          setLoadState("error");
        }
      ),
    [employerId]
  );

  useEffect(() => {
    load();
  }, [load]);

  function change(field: CompanyLinkField, value: string) {
    setLinks((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setError("");
    setSaved(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next = { ...EMPTY_COMPANY_LINKS };
    const errors: Partial<Record<CompanyLinkField, string>> = {};
    for (const { field } of COMPANY_LINK_FIELDS) {
      const result = normalizeCompanyLink(field, links[field]);
      if (result.error !== undefined) errors[field] = result.error;
      else next[field] = result.url;
    }
    setFieldErrors(errors);
    setError("");
    setSaved(false);
    if (Object.keys(errors).length > 0) {
      setError("يرجى مراجعة الروابط الموضّحة أعلاه. لم يتم حفظ التغييرات.");
      return;
    }
    setSaving(true);
    try {
      const result = await submitCompanyLinks(next);
      setLinks(result.links);
      setWebsiteStatus(result.websiteStatus);
      setSaved(true);
    } catch (err) {
      console.error("[CompanyLinksSection] save failed", err);
      const failure = companyLinksError(err);
      setFieldErrors(failure.fieldErrors);
      setError(Object.keys(failure.fieldErrors).length > 0 ? "يرجى مراجعة الروابط الموضّحة أعلاه. لم يتم حفظ التغييرات." : failure.message);
    }
    setSaving(false);
  }

  const note = websiteStatus ? WEBSITE_NOTES[websiteStatus] : undefined;

  return (
    <section style={{ border: "1px solid #14213D22", borderRadius: 10, padding: 20, marginBottom: 30 }}>
      <h3 style={{ fontSize: 16, margin: "0 0 6px" }}>روابط الشركة (اختياري)</h3>
      <p style={{ color: "#4A5568", fontSize: 13.5, lineHeight: 1.7, margin: "0 0 14px" }}>
        تظهر هذه الروابط للباحثين عن عمل في الصفحة العامة للشركة. اترك الحقل فارغًا إذا لم يتوفر رابط.
      </p>

      {loadState === "loading" && <p style={{ color: "#4A5568", fontSize: 13.5, margin: 0 }}>جارٍ التحميل...</p>}

      {/* من غير فورم لو التحميل فشل: حفظ حقول فاضية كان هيمسح الروابط المحفوظة */}
      {loadState === "error" && (
        <div style={{ color: "#B03A14", fontSize: 13.5 }}>
          <p style={{ margin: "0 0 10px" }}>تعذّر تحميل روابط الشركة.</p>
          <button
            type="button"
            onClick={() => {
              setLoadState("loading");
              load();
            }}
            style={{ padding: "8px 16px", background: "#fff", color: "#14213D", border: "1px solid #14213D33", borderRadius: 8, cursor: "pointer" }}
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {loadState === "ready" && (
        <form onSubmit={handleSubmit} noValidate>
          {COMPANY_LINK_FIELDS.map(({ field, label, placeholder }) => {
            const fieldError = fieldErrors[field];
            const id = `company-link-${field}`;
            return (
              <div key={field} style={{ marginBottom: 14 }}>
                <label htmlFor={id} style={{ display: "block", marginBottom: 4, fontSize: 13.5, fontWeight: 600, color: "#14213D" }}>
                  {label}
                </label>
                <input
                  id={id}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  dir="ltr"
                  value={links[field]}
                  placeholder={placeholder}
                  disabled={saving}
                  onChange={(e) => change(field, e.target.value)}
                  aria-invalid={!!fieldError}
                  aria-describedby={fieldError ? `${id}-error` : undefined}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: 9,
                    border: `1px solid ${fieldError ? "#B03A14" : "#ccc"}`,
                    borderRadius: 6,
                    fontSize: 16,
                    textAlign: "left",
                  }}
                />
                {fieldError && (
                  <div id={`${id}-error`} role="alert" style={{ color: "#B03A14", fontSize: 13, marginTop: 4 }}>
                    {fieldError}
                  </div>
                )}
                {field === "websiteURL" && !fieldError && note && (
                  <div style={{ color: note.color, background: note.background, borderRadius: 8, padding: "8px 12px", fontSize: 13, lineHeight: 1.7, marginTop: 6 }}>
                    {note.text}
                  </div>
                )}
              </div>
            );
          })}

          {error && <div role="alert" style={{ color: "#B03A14", fontSize: 13.5, marginBottom: 12 }}>{error}</div>}
          {saved && <div role="status" style={{ color: "#2F6F4E", fontSize: 13.5, marginBottom: 12 }}>تم حفظ الروابط.</div>}

          <button
            type="submit"
            disabled={saving}
            style={{ padding: "10px 20px", background: "#14213D", color: "#fff", border: "none", borderRadius: 8, cursor: saving ? "wait" : "pointer", opacity: saving ? 0.7 : 1 }}
          >
            {saving ? "جارٍ التحقق من الروابط وحفظها..." : "حفظ الروابط"}
          </button>
        </form>
      )}
    </section>
  );
}
