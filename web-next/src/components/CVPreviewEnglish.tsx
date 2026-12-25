import type { EnglishCv, EnglishCvEntry } from "@/lib/englishCv";
import { tagStyle } from "@/lib/jobCardStyles";

// النسخة الإنجليزي من CVPreview.tsx (نفس الشكل والخطوط، من الشمال لليمين) — للباحث نفسه بس (CvPrintCard.tsx). المدينة
// مش بتظهر هنا، والأقسام الفاضية بتختفي. dir="auto" على النصوص الحرة عشان النص العربي اللي مالوش ترجمة يتعرض سليم.
export default function CVPreviewEnglish({ cv, photoURL }: { cv: EnglishCv; photoURL?: string }) {
  return (
    <div
      dir="ltr"
      lang="en"
      style={{ fontFamily: "Tajawal, sans-serif", direction: "ltr", textAlign: "left", padding: 30, maxWidth: 700, margin: "0 auto", color: "#14213D", overflowWrap: "anywhere" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16, borderBottom: "3px solid #14213D", paddingBottom: 16, marginBottom: 20 }}>
        {photoURL && (
          // صورة من Firebase Storage بتتطبع مع الـCV، زي CVPreview.tsx
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoURL} alt={cv.fullName || "Photo"} onError={(e) => { e.currentTarget.style.display = "none"; }} style={{ width: 80, height: 80, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }} />
        )}
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}><bdi>{cv.fullName}</bdi></h1>
          <p style={{ margin: "6px 0 0", fontSize: 16, color: "#C97F1F", fontWeight: 700 }}><bdi>{cv.jobTitle}</bdi></p>
          {cv.yearsOfExperience && <p style={{ margin: "8px 0 0", fontSize: 13, color: "#4A5568" }}>{cv.yearsOfExperience}</p>}
        </div>
      </div>

      {(cv.phone || cv.email || cv.governorate) && (
        <>
          <SectionTitle title="Contact" />
          <p style={{ margin: 0, fontSize: 13, color: "#4A5568", display: "flex", flexWrap: "wrap", gap: "4px 18px" }}>
            {cv.phone && <span>📞 <bdi dir="ltr">{cv.phone}</bdi></span>}
            {cv.email && <span>✉️ <bdi dir="ltr">{cv.email}</bdi></span>}
            {cv.governorate && <span>📍 <bdi>{cv.governorate}</bdi></span>}
          </p>
        </>
      )}

      {cv.summary && (
        <>
          <SectionTitle title="Profile" />
          <p dir="auto" style={{ fontSize: 13.5, color: "#333", whiteSpace: "pre-line" }}>{cv.summary}</p>
        </>
      )}

      {cv.experience.length > 0 && (
        <>
          <SectionTitle title="Experience" />
          {cv.experience.map((e, i) => (
            <div key={i} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0 12px", fontWeight: 700 }}>
                <span>
                  <bdi>{e.title}</bdi>
                  {e.title && e.company && " — "}
                  <bdi>{e.company}</bdi>
                </span>
                <span style={{ fontSize: 12, color: "#4A5568" }}>{e.dates}</span>
              </div>
              {e.responsibilities && <p dir="auto" style={{ margin: "4px 0 0", fontSize: 13, color: "#333", whiteSpace: "pre-line" }}>{e.responsibilities}</p>}
            </div>
          ))}
        </>
      )}

      {(cv.education || cv.college) && (
        <>
          <SectionTitle title="Education" />
          <p style={{ fontSize: 13.5, color: "#333" }}>
            {cv.education && <bdi>{cv.education}</bdi>}
            {cv.education && cv.college && " · "}
            {cv.college && <bdi>{cv.college}</bdi>}
          </p>
        </>
      )}

      <Entries title="Skills" entries={cv.skills} />
      <Entries title="Languages" entries={cv.languages} />

      <div style={{ marginTop: 30, paddingTop: 14, borderTop: "1px solid #DED2B5", textAlign: "center", fontSize: 11.5, color: "#4A5568" }}>
        Created on elshoghl.com
      </div>
    </div>
  );
}

function Entries({ title, entries }: { title: string; entries: EnglishCvEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <>
      <SectionTitle title={title} />
      <div>
        {entries.map((entry, i) => (
          <span key={i} style={{ ...tagStyle, display: "inline-block", margin: 2 }}>
            <bdi>{entry.name}</bdi>
            {entry.level && <span style={{ color: "#4A5568" }}> · {entry.level}</span>}
          </span>
        ))}
      </div>
    </>
  );
}

function SectionTitle({ title }: { title: string }) {
  return (
    <h3 style={{ fontSize: 15, borderLeft: "4px solid #C97F1F", paddingLeft: 10, marginTop: 20, marginBottom: 8 }}>
      {title}
    </h3>
  );
}
