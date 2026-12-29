"use client";

import { useCallback, useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, limit, query, where, type Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { adminActionErrorMessage } from "@/lib/adminEmployers";
import { adminReviewCompanyWebsite } from "@/lib/companyLinksActions";
import { dangerToolBtnStyle, toolBtnStyle } from "@/lib/jobCardStyles";

// روابط المواقع اللي أصحاب العمل بعتوها ولسه محتاجة موافقة (company_link_reviews بحالة pending). القرار من السيرفر
// (adminReviewCompanyWebsite)، وبيتنفذ على نفس الرابط المعروض هنا بس.
const PENDING_LIMIT = 100;
type PendingWebsite = { uid: string; websiteURL: string; companyName: string; submittedAt: Timestamp | null };

async function readPending(): Promise<PendingWebsite[]> {
  const snap = await getDocs(query(collection(db, "company_link_reviews"), where("websiteStatus", "==", "pending"), limit(PENDING_LIMIT)));
  const rows = await Promise.all(
    snap.docs.map(async (d) => {
      const employer = await getDoc(doc(db, "employers", d.id)).catch(() => null);
      const data = d.data();
      return { uid: d.id, websiteURL: String(data.websiteURL || ""), companyName: employer?.data()?.companyName || "شركة بدون اسم", submittedAt: data.submittedAt || null };
    })
  );
  // الأقدم أولًا
  return rows.sort((a, b) => (a.submittedAt?.toMillis() ?? 0) - (b.submittedAt?.toMillis() ?? 0));
}

export default function CompanyWebsiteReviewSection() {
  const [rows, setRows] = useState<PendingWebsite[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      readPending().then(
        (list) => {
          setRows(list);
          setLoadError(false);
        },
        (err) => {
          console.error("[CompanyWebsiteReviewSection] load failed", err);
          setLoadError(true);
        }
      ),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  async function review(row: PendingWebsite, decision: "approve" | "reject") {
    setBusyUid(row.uid);
    setError("");
    try {
      await adminReviewCompanyWebsite(row.uid, row.websiteURL, decision);
      setRows((prev) => prev?.filter((r) => r.uid !== row.uid) ?? prev);
    } catch (err) {
      console.error("[CompanyWebsiteReviewSection] review failed", err);
      setError(`${row.companyName}: ${adminActionErrorMessage(err)}`);
    }
    setBusyUid(null);
  }

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>روابط مواقع بانتظار المراجعة{rows && rows.length > 0 ? ` (${rows.length})` : ""}</h2>
        <button type="button" onClick={load} disabled={busyUid !== null} style={toolBtnStyle}>
          تحديث القائمة
        </button>
      </div>
      {loadError && (
        <div style={{ fontSize: 13, color: "#B03A14", background: "#FBEAE3", borderRadius: 8, padding: "10px 14px", marginBottom: 10 }}>
          تعذّر تحميل روابط المواقع. حاول مرة أخرى.
        </div>
      )}
      {error && (
        <div role="alert" style={{ fontSize: 13, color: "#B03A14", background: "#FBEAE3", borderRadius: 8, padding: "10px 14px", marginBottom: 10 }}>
          {error}
        </div>
      )}
      {rows === null && !loadError && <div style={{ fontSize: 13.5, color: "#4A5568" }}>جارٍ التحميل...</div>}
      {rows?.length === 0 && (
        <div style={{ fontSize: 13.5, color: "#2F6F4E", background: "rgba(47,111,78,0.1)", borderRadius: 8, padding: "10px 14px" }}>
          لا توجد روابط بانتظار المراجعة.
        </div>
      )}
      {rows && rows.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((row) => (
            <div key={row.uid} style={{ border: "1px solid #14213D22", borderRadius: 8, padding: 14 }}>
              <div style={{ fontWeight: 700, color: "#14213D", fontSize: 14.5 }}>{row.companyName}</div>
              <a
                href={row.websiteURL.startsWith("https://") ? row.websiteURL : undefined}
                target="_blank"
                rel="nofollow noopener noreferrer"
                dir="ltr"
                style={{ display: "block", textAlign: "right", overflowWrap: "anywhere", fontSize: 13.5, marginTop: 6 }}
              >
                {row.websiteURL}
              </a>
              {row.submittedAt && (
                <div style={{ fontSize: 11.5, color: "#4A5568", marginTop: 4 }}>{row.submittedAt.toDate().toLocaleDateString("ar-EG")}</div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button type="button" onClick={() => review(row, "approve")} disabled={busyUid !== null} style={toolBtnStyle}>
                  {busyUid === row.uid ? "جارٍ الحفظ..." : "موافقة"}
                </button>
                <button type="button" onClick={() => review(row, "reject")} disabled={busyUid !== null} style={dangerToolBtnStyle}>
                  رفض
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
