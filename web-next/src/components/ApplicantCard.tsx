"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { educationDisplay, normalizeEntries, NOT_SPECIFIED, SkillEntry } from "@/lib/profileFields";
import { MILITARY_STATUS_LABELS, SKILL_LEVELS, LANGUAGE_LEVELS, EDUCATION_LEVEL_LABELS } from "@/lib/constants";
import { calculateProfileCompletion } from "@/lib/profileCompletion";
import { applicantWhatsAppMessage, buildWhatsAppChatLink, buildWhatsAppLink, whatsappButtonStyle } from "@/lib/whatsappLink";
import CVPreview from "./CVPreview";
import SeekerPhoto from "./SeekerPhoto";
import { fetchApplicantLiveProfile, formatCityGovernorate, mergeApplicantDisplay } from "@/lib/applicantLiveProfile";
import {
  jobCardContainerStyle,
  tagStyle,
  ghostActionStyle,
  matchPillStyle,
  ApplicationStatus,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_ORDER,
  APPLICATION_STATUS_STYLES,
  applicationStatusOf,
} from "@/lib/jobCardStyles";
import { TagIcon, PinIcon, BriefcaseIcon, ShieldIcon, DocumentIcon } from "./icons";

// تحت النسبة دي، البروفايل شحيح جدًا (مش بس ناقص شوية) — لسه بنعرض السيرة الذاتية عادي
// (المتاح من البيانات، مهما قلّ)، بس بنضيف تنويه فوقها إن البيانات لسه غير مكتملة.
const LOW_COMPLETION_WARNING_THRESHOLD = 25;

type ScreeningQuestion = { id: string; text: string; type: "text" | "number"; required: boolean };

type Props = {
  applicant: { seekerSnapshot?: any; screeningAnswers?: Record<string, string>; jobPostId?: string; seekerId?: string; status?: string };
  screeningQuestions?: ScreeningQuestion[];
  // بيتفعّل بس من لوحة الأدمن (admin/page.tsx) — لوحة صاحب العمل (CompanyTab.tsx) مبتبعتهاش
  // خالص فمتشوفش تاريخ آخر تعديل لبروفايل الباحث. الفحص نفسه بيحصل بس لما ده true (شوف
  // useEffect تحت) عشان صاحب العمل ميحاولش يقرا job_seekers/{uid} مباشرة أصلًا.
  isAdmin?: boolean;
  // نسبة المطابقة بين المتقدم ده والوظيفة (applicantMatch.ts) — بتتحسب مرة واحدة في
  // CompanyTab.tsx (عنده بيانات الوظيفة والمتقدمين مع بعض) وبتتبعت جاهزة هنا. null يعني
  // مفيش معايير كفاية متاحة للمقارنة خالص — الشارة بتختفي تمامًا في الحالة دي.
  matchPercent?: number | null;
  // وضع "شاف صفحة الوظيفة" (ContactRevealViewers.tsx) — باحث فتح صفحة وظيفة تواصل مباشر من
  // غير ما يقدّم، فمفيش application ولا حالة ولا إجابات فرز ولا سيرة تلقائية (الفانكشن بتتطلب
  // تقديم فعلي). بيتخفى كمان التليفون/الإيميل/رابط السيرة — الكشف بيتم بس عبر onRevealContact
  // (SeekerDetailModal: الباقة المدفوعة + الحد الشهري + contact_reveals).
  viewerMode?: boolean;
  viewedAtLabel?: string;
  onRevealContact?: () => void;
  revealHint?: string;
  // زرار واتساب بيظهر بس في الوضع العادي (مش viewerMode) ولما الاتنين دول يتبعتوا — بيتبعتوا بس من
  // لوحة صاحب العمل (CompanyTab.tsx)، فلوحة الأدمن مبتظهرلهاش الزرار.
  whatsappCompanyName?: string;
  whatsappJobTitle?: string;
};

// نسخة مكبّرة من tagStyle/ghostActionStyle المشتركة، خاصة بكارت المتقدم بس — عشان متأثرش على كروت الوظائف في باقي الموقع
const bigTagStyle: React.CSSProperties = { ...tagStyle, fontSize: 14, padding: "4px 12px" };
const bigGhostActionStyle: React.CSSProperties = { ...ghostActionStyle, fontSize: 15, padding: "10px 16px" };
// شارة "شاف الصفحة" في وضع viewerMode — نفس شكل الشارات المحايدة التانية (pausedPillStyle).
const viewedPillStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700, background: "#F0EDE3", color: "#4A5568", padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" };

// undefined = لسه بيتحمّل، null = اتأكد إنه مش موجود (بروفايل قديم من قبل ما updatedAt يتضاف)
// أو حصل خطأ في الجلب — الحالتين بيتعرضوا "غير معروف" في الواجهة.
function formatLastProfileUpdate(value: Date | null | undefined): string {
  if (value === undefined) return "...";
  if (value === null) return "غير معروف";
  return value.toLocaleDateString("ar-EG");
}

export default function ApplicantCard({
  applicant: a,
  screeningQuestions,
  isAdmin,
  matchPercent,
  viewerMode,
  viewedAtLabel,
  onRevealContact,
  revealHint,
  whatsappCompanyName,
  whatsappJobTitle,
}: Props) {
  // لو البروفايل الحي اتجاب (نفس مصدر السيرة التلقائية)، الكارت بيعرض قيمه زي ما هي حتى الفاضية؛ لحد ما يوصل أو لو
  // الجلب فشل، الـsnapshot المتجمّد وقت التقديم كله زي الأول — شوف lib/applicantLiveProfile.ts.
  const [live, setLive] = useState<Record<string, unknown> | null>(null);
  const s = mergeApplicantDisplay(a.seekerSnapshot, live);
  const education = educationDisplay(EDUCATION_LEVEL_LABELS[s.educationLevel] || s.educationLevel || "", s.fieldOfStudy);
  // صاحب العمل: رابط برسالة جاهزة (اسم الشركة والوظيفة). الأدمن (لوحة الإدارة): رابط من غير رسالة.
  const whatsappLink = viewerMode
    ? null
    : whatsappJobTitle
      ? buildWhatsAppLink(s.phone, applicantWhatsAppMessage(whatsappCompanyName, whatsappJobTitle))
      : isAdmin
        ? buildWhatsAppChatLink(s.phone)
        : null;
  const skills = normalizeEntries(s.skills);
  const languages = normalizeEntries(s.languages);

  const [status, setStatus] = useState<ApplicationStatus>(applicationStatusOf(a));
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [showAutoCV, setShowAutoCV] = useState(false);
  const [lastProfileUpdate, setLastProfileUpdate] = useState<Date | null | undefined>(undefined);

  // وضع "شاف صفحة الوظيفة" (viewerMode) مفيهوش تقديم، فالـcallable هترفض لصاحب العمل — والبيانات هناك
  // أصلًا مبنية من البروفايل الحي (ContactRevealViewers.tsx).
  useEffect(() => {
    if (viewerMode || !a.seekerId) return;
    let cancelled = false;
    fetchApplicantLiveProfile(a.seekerId).then((data) => {
      if (!cancelled && data) setLive(data);
    });
    return () => {
      cancelled = true;
    };
  }, [viewerMode, a.seekerId]);

  // updatedAt بتتحدث فعليًا في job_seekers/{uid} من كل تابات البروفايل (PersonalInfoTab،
  // JobPreferencesTab، SkillsAndCVTab، إلخ — كلها بتحفظ serverTimestamp() عليها). seekerSnapshot
  // مجرد نسخة مجمّدة وقت التقديم نفسه، فمبتعكسش أي تعديل بعد كده — لازم قراءة حية من
  // job_seekers نفسها. قراءة مباشرة زي دي مسموحة للأدمن بالفعل (نفس النمط المستخدم في
  // adminExports.ts وstats لوحة الأدمن)، فمفيش داعي لـCloud Function هنا.
  useEffect(() => {
    if (!isAdmin || !a.seekerId) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "job_seekers", a.seekerId!));
        const updatedAt = snap.data()?.updatedAt;
        if (!cancelled) setLastProfileUpdate(updatedAt?.toDate ? updatedAt.toDate() : null);
      } catch (err) {
        console.error("[ApplicantCard] فشل جلب تاريخ آخر تعديل لبروفايل الباحث", err);
        if (!cancelled) setLastProfileUpdate(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, a.seekerId]);

  async function handleStatusChange(newStatus: ApplicationStatus) {
    if (!a.jobPostId || !a.seekerId) {
      setStatusError("تعذّر تحديث الحالة: بيانات التقديم غير مكتملة");
      return;
    }
    const previous = status;
    setStatus(newStatus);
    setSavingStatus(true);
    setStatusError("");
    try {
      await updateDoc(doc(db, "applications", `${a.jobPostId}_${a.seekerId}`), { status: newStatus });
    } catch (err) {
      console.error("[ApplicantCard] فشل تحديث حالة التقديم", err);
      setStatus(previous);
      setStatusError("تعذّر تحديث الحالة. حاول مرة أخرى.");
    }
    setSavingStatus(false);
  }

  return (
    <div style={{ ...jobCardContainerStyle, padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <SeekerPhoto
            src={s.photoURL}
            alt={s.fullName || "المرشح"}
            style={{ width: 48, height: 48, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }}
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h4 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#14213D" }}>{s.fullName || "بدون اسم"}</h4>
              {matchPercent != null && <span style={matchPillStyle(matchPercent)}>{matchPercent}% مطابقة</span>}
            </div>
            <div style={{ fontSize: 16, color: "#4A5568" }}>{s.jobTitle || `المسمى الوظيفي: ${NOT_SPECIFIED}`}</div>
          </div>
        </div>

        {viewerMode ? (
          <span style={viewedPillStyle}>اطّلع على الصفحة{viewedAtLabel ? ` — ${viewedAtLabel}` : ""}</span>
        ) : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ ...sectionLabelStyle, fontSize: 16, marginBottom: 0 }}>حالة المرشح:</span>
            <select
              value={status}
              disabled={savingStatus}
              onChange={(e) => handleStatusChange(e.target.value as ApplicationStatus)}
              style={{
                ...APPLICATION_STATUS_STYLES[status],
                fontSize: 14,
                padding: "6px 12px",
                border: "1px solid rgba(20,33,61,0.15)",
                cursor: savingStatus ? "wait" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {APPLICATION_STATUS_ORDER.map((key) => (
                <option key={key} value={key}>
                  {APPLICATION_STATUS_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          {savingStatus && <span style={{ fontSize: 11.5, color: "#4A5568" }}>جارٍ الحفظ...</span>}
          {statusError && <span style={{ fontSize: 11.5, color: "#B03A14" }}>{statusError}</span>}
        </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <span style={bigTagStyle}><TagIcon size={15} /> التخصص: {s.specialization || NOT_SPECIFIED}</span>
        <span style={bigTagStyle}><PinIcon size={15} /> المحافظة: {formatCityGovernorate(s.city, s.governorate)}</span>
        <span style={bigTagStyle}><BriefcaseIcon size={15} /> سنوات الخبرة: {s.yearsOfExperience === null ? NOT_SPECIFIED : `${s.yearsOfExperience} سنوات`}</span>
        <span style={bigTagStyle}>{education?.label ?? "المؤهل"}: {education?.value ?? NOT_SPECIFIED}</span>
        {s.militaryStatus && <span style={bigTagStyle}><ShieldIcon size={15} /> موقف التجنيد: {MILITARY_STATUS_LABELS[s.militaryStatus] || s.militaryStatus}</span>}
      </div>

      {isAdmin && (
        <div style={{ fontSize: 13, color: "#4A5568", marginTop: 8 }}>
          آخر تعديل للملف الشخصي: {formatLastProfileUpdate(lastProfileUpdate)}
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <div style={sectionLabelStyle}>المهارات</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {skills.length > 0
            ? skills.map((skill, i) => <EntryTag key={i} entry={skill} levelLabels={SKILL_LEVELS} />)
            : <span style={bigTagStyle}>{NOT_SPECIFIED}</span>}
        </div>
      </div>

      {languages.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={sectionLabelStyle}>اللغات</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {languages.map((lang, i) => (
              <EntryTag key={i} entry={lang} levelLabels={LANGUAGE_LEVELS} />
            ))}
          </div>
        </div>
      )}

      {viewerMode ? (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid #14213D14", display: "flex", flexDirection: "column", gap: 8 }}>
          {onRevealContact && (
            <button
              type="button"
              onClick={onRevealContact}
              style={{ ...bigGhostActionStyle, background: "#14213D", color: "#fff", border: "none", fontWeight: 700, cursor: "pointer" }}
            >
              كشف بيانات التواصل
            </button>
          )}
          {revealHint && <div style={{ fontSize: 12, color: "#4A5568" }}>{revealHint}</div>}
        </div>
      ) : (
      <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid #14213D14", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 16 }}>الهاتف: <strong>{s.phone || "—"}</strong></div>
        {whatsappLink && (
          <a href={whatsappLink} target="_blank" rel="noopener noreferrer" style={whatsappButtonStyle}>
            مراسلة عبر واتساب
          </a>
        )}
        {s.email && <div style={{ fontSize: 16 }}>البريد الإلكتروني: {s.email}</div>}
        {s.cvFileURL ? (
          <a
            href={s.cvFileURL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              ...bigGhostActionStyle,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textDecoration: "none",
              marginTop: 6,
            }}
          >
            <DocumentIcon size={17} /> عرض السيرة الذاتية
          </a>
        ) : (
          a.seekerId && (
            <button
              onClick={() => setShowAutoCV(true)}
              style={{
                ...bigGhostActionStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginTop: 6,
                cursor: "pointer",
              }}
            >
              <DocumentIcon size={17} /> عرض سيرة ذاتية مُولّدة من الملف الشخصي
            </button>
          )
        )}
      </div>
      )}

      {a.screeningAnswers && screeningQuestions && screeningQuestions.length > 0 && (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid #14213D14" }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 8, color: "#14213D" }}>إجابات أسئلة الفرز</div>
          {screeningQuestions.map((q) =>
            a.screeningAnswers![q.id] ? (
              <div key={q.id} style={{ fontSize: 15, marginTop: 6 }}>
                <strong>{q.text}:</strong> {a.screeningAnswers![q.id]}
              </div>
            ) : null
          )}
        </div>
      )}

      {showAutoCV && a.seekerId && <AutoCVModal seekerId={a.seekerId} isAdmin={isAdmin} onClose={() => setShowAutoCV(false)} />}
    </div>
  );
}

function AutoCVModal({ seekerId, isAdmin, onClose }: { seekerId: string; isAdmin?: boolean; onClose: () => void }) {
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [data, setData] = useState<any>(null);
  const [completion, setCompletion] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        // مش قراءة مباشرة من job_seekers (قاعدة الأمان بتمنعها لغير الباحث نفسه/الأدمن) —
        // Cloud Function بتتحقق من السيرفر إن صاحب العمل الحالي فعلاً عنده تقديم من الباحث
        // ده على وظايفه قبل ما ترجع أي بيانات.
        // نفس الكاش وحد النداءات اللي الكارت والـExcel بيستخدموه (lib/applicantLiveProfile.ts) — null = الجلب فشل
        const seekerData = (await fetchApplicantLiveProfile(seekerId)) as any;
        if (!seekerData) throw new Error("getApplicantProfileForAutoCV: مفيش بروفايل");
        // "empty" هي الحالة الوحيدة اللي بنمنع فيها العرض بالكامل — لما مفيش حتى اسم أو
        // تخصص (أقل حد ممكن نعرض بيه سيرة ذاتية ليها معنى). أي حاجة تحت كده لسه بتتعرض
        // عادي مع تنويه (شوف الـLOW_COMPLETION_WARNING_THRESHOLD وrender الـready تحت).
        if (!seekerData?.fullName && !seekerData?.specialization) {
          setState("empty");
          return;
        }
        setData(seekerData);
        setCompletion(calculateProfileCompletion(seekerData));
        setState("ready");
      } catch (err) {
        console.error("[ApplicantCard] فشل جلب بيانات الباحث لتوليد السيرة الذاتية التلقائية", err);
        setState("error");
      }
    })();
  }, [seekerId]);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(20,33,61,0.55)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          borderRadius: 12,
          padding: 24,
          maxWidth: 750,
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          position: "relative",
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: 14,
            left: 14,
            width: 32,
            height: 32,
            borderRadius: "50%",
            border: "1.5px solid #ccc",
            background: "#fff",
            cursor: "pointer",
          }}
        >
          ✕
        </button>

        {state === "loading" && <p style={{ textAlign: "center", padding: 40, color: "#4A5568" }}>جارٍ تجهيز السيرة الذاتية...</p>}
        {state === "error" && <p style={{ textAlign: "center", padding: 40, color: "#B03A14" }}>تعذّر تحميل بيانات المرشح. حاول مرة أخرى.</p>}
        {state === "empty" && (
          <p style={{ textAlign: "center", padding: 40, color: "#4A5568" }}>
            لم يُدخل المرشح اسمه أو تخصصه بعد، ولا توجد بيانات كافية لإنشاء سيرة ذاتية.
          </p>
        )}
        {state === "ready" && data && (
          <>
            {completion < LOW_COMPLETION_WARNING_THRESHOLD && (
              <div
                style={{
                  background: "#FDF3E1",
                  border: "1px solid #E8A33D66",
                  color: "#8A570D",
                  borderRadius: 8,
                  padding: "10px 14px",
                  fontSize: 13,
                  fontWeight: 700,
                  textAlign: "center",
                  marginBottom: 18,
                }}
              >
                بيانات المرشح غير مكتملة، وهذه السيرة مبنية على البيانات المتاحة فقط.
              </div>
            )}
            <CVPreview
              data={data}
              skills={normalizeEntries(data.skills)}
              languages={normalizeEntries(data.languages)}
              autoGenerated
              hideCompanyNames={!isAdmin && data.hideCompanyNames === true}
            />
          </>
        )}
      </div>
    </div>
  );
}

function EntryTag({ entry, levelLabels }: { entry: SkillEntry; levelLabels: Record<string, string> }) {
  return (
    <span style={bigTagStyle}>
      {entry.name}
      {entry.level && (
        <span style={{ color: "#4A5568", fontSize: 13 }}> · {levelLabels[entry.level] || entry.level}</span>
      )}
    </span>
  );
}

const sectionLabelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: "#4A5568", marginBottom: 6 };
