"use client";

import { useState } from "react";
import { adminActionErrorMessage } from "@/lib/adminEmployers";
import { adminDeleteSeeker, adminFindSeeker, sameConfirmName, type SeekerSearchResult } from "@/lib/adminSeekerDeletion";
import { toolBtnStyle } from "@/lib/jobCardStyles";

// تاب «حذف حساب باحث»: بحث ببيانات الحساب بالظبط (من غير قايمة كاملة)، وكارت لكل نتيجة فيه الحذف النهائي بتأكيد كتابة الاسم.
// كل المنطق والحماية في functions/seekerDeletion.js.
export default function SeekerDeletionAdminTab() {
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SeekerSearchResult[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!search.trim() || searching) return;
    setSearching(true);
    setError("");
    setDone("");
    setResults([]);
    try {
      setResults(await adminFindSeeker(search.trim()));
    } catch (err) {
      setError(adminActionErrorMessage(err));
    }
    setSearching(false);
  }

  function handleDeleted(uid: string, applications: number) {
    setResults((list) => list.filter((r) => r.uid !== uid));
    setDone(`تم حذف الحساب وبياناته نهائيًا (عدد طلبات التقديم المحذوفة: ${applications}).`);
  }

  return (
    <div>
      <h2 style={{ fontSize: 16, marginBottom: 4 }}>حذف حساب باحث</h2>
      <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 12px", lineHeight: 1.8 }}>
        ابحث بالبريد الإلكتروني أو رقم الهاتف أو معرّف الحساب، كاملًا كما هو مسجّل. قبل الحذف، تأكد أن الطلب وصل من صاحب الحساب نفسه.
      </p>
      <form onSubmit={handleSearch} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="البريد الإلكتروني أو رقم الهاتف أو معرّف الحساب"
          aria-label="البحث عن حساب باحث"
          autoComplete="off"
          style={{ ...inputStyle, flex: "1 1 240px" }}
        />
        <button type="submit" disabled={searching || !search.trim()} style={toolBtnStyle}>
          {searching ? "جارٍ البحث..." : "بحث"}
        </button>
      </form>
      {error && <div role="alert" style={{ fontSize: 13, color: "#B03A14", marginBottom: 10 }}>{error}</div>}
      {done && <div role="status" style={{ fontSize: 13, color: "#2F6F4E", marginBottom: 10 }}>{done}</div>}
      <div style={{ display: "grid", gap: 12 }}>
        {results.map((seeker) => (
          <SeekerCard key={seeker.uid} seeker={seeker} onDeleted={handleDeleted} />
        ))}
      </div>
    </div>
  );
}

function SeekerCard({ seeker, onDeleted }: { seeker: SeekerSearchResult; onDeleted: (uid: string, applications: number) => void }) {
  const [typedName, setTypedName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  // نفس شرط السيرفر: الاسم، أو معرّف الحساب لو من غير اسم
  const expectedName = seeker.name || seeker.uid;
  const canDelete = !deleting && sameConfirmName(typedName, expectedName);

  async function handleDelete() {
    if (!canDelete) return;
    if (!window.confirm(`حذف حساب "${expectedName}" وكل بياناته وملفاته نهائيًا؟ لا يمكن التراجع عن الحذف.`)) return;
    setDeleting(true);
    setError("");
    try {
      const res = await adminDeleteSeeker(seeker.uid, typedName);
      onDeleted(seeker.uid, res.counts.applications ?? 0);
    } catch (err) {
      setError(adminActionErrorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <div style={{ border: "1px solid #14213D22", borderRadius: 10, padding: 14, background: "#fff" }}>
      <div style={{ fontSize: 16, fontWeight: 800, color: "#14213D" }}>{seeker.name || "(بدون اسم)"}</div>
      <div style={{ fontSize: 13, color: "#4A5568", marginTop: 4, lineHeight: 1.8 }}>
        تاريخ التسجيل: {formatDate(seeker.createdAtMillis)}
        <br />
        عدد طلبات التقديم: {seeker.applications}
        <br />
        معرّف الحساب: <span dir="ltr" style={{ overflowWrap: "anywhere" }}>{seeker.uid}</span>
      </div>
      <div style={{ marginTop: 12, borderTop: "1px solid #14213D1A", paddingTop: 12 }}>
        <p style={{ fontSize: 13, color: "#B03A14", fontWeight: 700, margin: "0 0 4px" }}>لا يمكن التراجع عن الحذف</p>
        <p style={{ fontSize: 12.5, color: "#4A5568", margin: "0 0 10px", lineHeight: 1.8 }}>
          يُحذف الحساب والملف الشخصي والسيرة الذاتية والصورة وكل طلبات التقديم، وتختفي الطلبات من قوائم أصحاب العمل.
        </p>
        <label style={{ display: "block", fontSize: 13, color: "#14213D", marginBottom: 6 }}>
          للتأكيد، اكتب: <strong style={{ overflowWrap: "anywhere" }}>{expectedName}</strong>
          <input
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            disabled={deleting}
            autoComplete="off"
            style={{ ...inputStyle, display: "block", width: "100%", marginTop: 6 }}
          />
        </label>
        <button
          type="button"
          onClick={handleDelete}
          disabled={!canDelete}
          style={{
            padding: "9px 18px",
            borderRadius: 8,
            border: "none",
            background: "#B03A14",
            color: "#fff",
            fontWeight: 700,
            fontSize: 14,
            cursor: canDelete ? "pointer" : "not-allowed",
            opacity: canDelete ? 1 : 0.45,
          }}
        >
          {deleting ? "جارٍ الحذف، لا تغلق الصفحة..." : "حذف الحساب نهائيًا"}
        </button>
        {error && <div role="alert" style={{ fontSize: 13, color: "#B03A14", marginTop: 8, lineHeight: 1.8 }}>{error}</div>}
      </div>
    </div>
  );
}

function formatDate(ms: number | null): string {
  if (ms === null) return "غير معروف";
  return new Date(ms).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", year: "numeric" });
}

const inputStyle: React.CSSProperties = {
  padding: "10px 12px",
  border: "1px solid #14213D33",
  borderRadius: 8,
  fontSize: 14,
  background: "#fff",
  boxSizing: "border-box",
};
