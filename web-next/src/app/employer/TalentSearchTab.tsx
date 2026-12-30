"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { collection, doc, getDoc, getDocs, limit, query, startAfter, where, QueryDocumentSnapshot, Timestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { withoutSeekerContact } from "@/lib/seekerContact";
import {
  GOVERNORATES,
  SPECIALIZATION_OPTIONS,
  EXPERIENCE_LEVELS,
  LANGUAGE_LEVELS,
  MILITARY_STATUS_LABELS,
} from "@/lib/constants";
import { educationDisplay, knownYearsOfExperience, normalizeEntries, NOT_SPECIFIED } from "@/lib/profileFields";
import { activePillStyle, pausedPillStyle } from "@/lib/jobCardStyles";
import SeekerPhoto from "@/components/SeekerPhoto";
import SeekerDetailModal from "./SeekerDetailModal";
import { friendlyErrorMessage } from "@/lib/errorMessages";

const PAGE_SIZE = 12;

// نفس القيم الموجودة في select "المؤهل الدراسي" في JobPreferencesTab.tsx — مفيش export
// مشترك لها حاليًا (مطابقة نفس نمط تكرار types صغيرة زي ScreeningQuestion في أكتر من ملف
// بدل تجريد سابق لأوانه)، فبنعرّفها هنا بس عشان نحوّل الكود المخزّن لنص مقروء في البطاقة.
const EDUCATION_LEVEL_LABELS: Record<string, string> = {
  none: "بدون مؤهل دراسي",
  literacy: "محو أمية",
  primary: "ابتدائية",
  preparatory: "إعدادية",
  secondary: "ثانوية عامة / دبلوم",
  bachelor: "بكالوريوس/ليسانس",
  master: "ماجستير",
  phd: "دكتوراه",
};

// مؤشر نشاط تقريبي بس (مش تاريخ دقيق) من updatedAt الموجودة بالفعل على job_seekers —
// null للفترة المتوسطة (بين 14 يوم وشهرين) عشان نتجنب حكم مبالغ فيه، ولو updatedAt مفقودة
// أصلًا (بروفايلات قديمة من قبل ما الحقل ده يتضاف) بنرجع null بدل افتراض "غير نشط" غلط.
const RECENT_ACTIVITY_DAYS = 14;
const INACTIVE_AFTER_DAYS = 60;

function getActivityLabel(updatedAt: Timestamp | undefined): "recent" | "inactive" | null {
  if (!updatedAt?.toDate) return null;
  const daysSince = (Date.now() - updatedAt.toDate().getTime()) / (1000 * 60 * 60 * 24);
  if (daysSince <= RECENT_ACTIVITY_DAYS) return "recent";
  if (daysSince > INACTIVE_AFTER_DAYS) return "inactive";
  return null;
}

// تعبئة الفلاتر من الوظيفة اللي اتنشرت لسه (?justPosted): التخصص والمحافظة بس، وبس لو القيمة موجودة بالظبط في
// اختيارات الفلتر (نفس القوائم اللي في فورم نشر الوظيفة) — غير كده الفلتر يفضل "الكل".
export function prefillFromJob(job: { specialization?: unknown; governorate?: unknown }): { spec: string; gov: string } {
  const spec = typeof job.specialization === "string" ? job.specialization.trim() : "";
  const gov = typeof job.governorate === "string" ? job.governorate.trim() : "";
  return {
    spec: SPECIALIZATION_OPTIONS.includes(spec) ? spec : "",
    gov: GOVERNORATES.includes(gov) ? gov : "",
  };
}

type Props = {
  employerPlan: string;
  // اسم الشركة لرسالة زرار واتساب في SeekerDetailModal (بيتبعت من employer/page.tsx).
  companyName?: string;
};

export default function TalentSearchTab({ employerPlan, companyName }: Props) {
  const searchParams = useSearchParams();
  // موجود بس لما صاحب العمل يجي على طول من نشر وظيفة جديدة (شوف employer/page.tsx) —
  // مش state دائم، فلو رجع للتبويب من غير ما يمر بنشر وظيفة تاني، مش هيلاقي البانر تاني.
  const justPostedJobId = searchParams.get("justPosted");
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [specFilter, setSpecFilter] = useState("");
  const [govFilter, setGovFilter] = useState("");
  const [jobTypeFilter, setJobTypeFilter] = useState("");
  const [jobLevelFilter, setJobLevelFilter] = useState("");
  const [minYears, setMinYears] = useState("");
  // سطر «تم ضبط البحث...» تحت الفلاتر (النص حسب اللي اتملى فعلًا): بيظهر بعد التعبئة التلقائية، وبيختفي مع أول
  // تغيير من المستخدم أو قفل البانر. null = مفيش سطر.
  const [prefillNote, setPrefillNote] = useState<string | null>(null);
  // التعبئة مرة واحدة لكل justPosted، ولو المستخدم غيّر أي فلتر قبل ما المستند يرجع منلمسش اختياره
  const prefillDoneFor = useRef<string | null>(null);
  const userTouchedFilters = useRef(false);

  const [results, setResults] = useState<any[]>([]);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [selectedSeeker, setSelectedSeeker] = useState<any | null>(null);

  // الحد الأدنى للخبرة لوحده متكفيش لتفعيل البحث — لازم فلتر تاني معاه
  const hasActiveFilter = !!(specFilter || govFilter || jobTypeFilter || jobLevelFilter);

  // البانر بيختفي أوتوماتيك أول ما يبدأ يفلتر (وبالتبعية أي دعوة، لأنها مش متاحة غير بعد
  // ظهور نتايج بحث فعلية أصلًا)، أو بزرار الإغلاق اليدوي. الفلاتر اللي اتملت تلقائيًا من الوظيفة مبتخفيهوش
  // (لحد ما المستخدم يغيّر فلتر).
  const showJustPostedBanner = !!justPostedJobId && !bannerDismissed && (!hasActiveFilter || prefillNote !== null);

  // قراءة واحدة لـjob_posts/{justPosted}: لو موجودة وبتاعة المستخدم الحالي، التخصص والمحافظة بيتملوا والبحث
  // بيشتغل لوحده من الـeffect اللي تحت (نفس مسار البحث اليدوي). أي حاجة تانية = ولا حاجة (زي الأول).
  useEffect(() => {
    const jobId = justPostedJobId;
    const uid = auth.currentUser?.uid;
    if (!jobId || !uid || prefillDoneFor.current === jobId) return;
    prefillDoneFor.current = jobId;
    getDoc(doc(db, "job_posts", jobId)).then(
      (snap) => {
        // نتيجة متأخرة لوظيفة قديمة (justPosted اتغيّر) أو المستخدم سبق واختار فلتر = منلمسش حاجة
        if (prefillDoneFor.current !== jobId || userTouchedFilters.current || !snap.exists()) return;
        const job = snap.data();
        if (job.employerId !== uid) return;
        const { spec, gov } = prefillFromJob(job);
        if (!spec && !gov) return;
        if (spec) setSpecFilter(spec);
        if (gov) setGovFilter(gov);
        setPrefillNote(
          spec && gov
            ? "تم ضبط البحث على تخصص ومحافظة الوظيفة، ويمكنك تغييرهما."
            : spec
              ? "تم ضبط البحث على تخصص الوظيفة، ويمكنك تغييره."
              : "تم ضبط البحث على محافظة الوظيفة، ويمكنك تغييرها."
        );
      },
      (err) => {
        // التعبئة اختيارية — الفشل بيسيب الصفحة زي ما هي
        console.warn("justPosted prefill skipped", err);
      }
    );
  }, [justPostedJobId]);

  // أي تغيير من المستخدم في الفلاتر بيوقف التعبئة ويشيل السطر
  function userChange(setter: (value: string) => void) {
    return (e: { target: { value: string } }) => {
      userTouchedFilters.current = true;
      setPrefillNote(null);
      setter(e.target.value);
    };
  }

  async function fetchSeekers(reset: boolean) {
    if (!hasActiveFilter) {
      setResults([]);
      setLastDoc(null);
      setHasMore(false);
      return;
    }

    if (reset) setLoading(true);
    else setLoadingMore(true);

    try {
      const constraints: any[] = [where("consentToShare", "==", true)];
      if (specFilter) constraints.push(where("specialization", "==", specFilter));
      if (govFilter) constraints.push(where("governorate", "==", govFilter));
      if (jobTypeFilter) constraints.push(where("jobType", "==", jobTypeFilter));
      if (jobLevelFilter) constraints.push(where("jobLevel", "==", jobLevelFilter));
      constraints.push(limit(PAGE_SIZE));
      if (!reset && lastDoc) constraints.push(startAfter(lastDoc));

      const snap = await getDocs(query(collection(db, "job_seekers"), ...constraints));
      // الهاتف والإيميل والـCV بيتشالوا من النتايج هنا — صاحب العمل بيشوفهم بس عن طريق
      // revealSeekerContact (SeekerDetailModal). Firestore من المتصفح مبيقدرش يستبعد حقول من
      // الاستعلام نفسه، فلحد ما تتمسح من المستند العام (5ب) لسه بتوصل في الرد، بس مبتتخزنش ولا بتتعرض.
      const newResults = snap.docs
        .map((d) => ({ id: d.id, ...withoutSeekerContact(d.data()) } as any))
        .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));

      setResults((prev) => (reset ? newResults : [...prev, ...newResults]));
      setLastDoc(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
      setHasMore(snap.docs.length === PAGE_SIZE);
      setError("");
    } catch (err) {
      console.error("Seeker search failed", err);
      setError(friendlyErrorMessage(err, "employer"));
    }

    if (reset) setLoading(false);
    else setLoadingMore(false);
  }

  useEffect(() => {
    fetchSeekers(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specFilter, govFilter, jobTypeFilter, jobLevelFilter]);

  async function handleLoadMore() {
    await fetchSeekers(false);
  }

  const minYearsNum = Number(minYears || 0);
  const displayedResults = results.filter(
    (s) => !minYearsNum || (s.yearsOfExperience || 0) >= minYearsNum
  );

  return (
    <div dir="rtl">
      <h2 style={{ fontSize: 20, marginBottom: 16 }}>البحث عن كوادر</h2>

      {showJustPostedBanner && (
        <div style={{ position: "relative", marginBottom: 20 }}>
          {/* تأكيد النشر أولًا وبوضوح، وبعده اقتراح البحث عن مرشحين (نفس النص القديم) */}
          <div
            role="status"
            style={{
              background: "#F0FFF4",
              border: "1px solid #9AE6B4",
              borderInlineStart: "4px solid #2F855A",
              borderRadius: 10,
              padding: "14px 16px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, paddingInlineEnd: 28 }}>
              <span
                aria-hidden="true"
                style={{
                  flexShrink: 0,
                  width: 24,
                  height: 24,
                  borderRadius: "50%",
                  background: "#2F855A",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 14,
                  fontWeight: 700,
                  lineHeight: 1,
                }}
              >
                ✓
              </span>
              <p style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#22543D" }}>تم نشر الوظيفة بنجاح</p>
            </div>
            <p style={{ margin: "8px 0 0", fontSize: 14, color: "#2D3748", lineHeight: 1.7 }}>
              أصبحت الوظيفة ظاهرة الآن للباحثين عن عمل على الموقع.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
              <Link
                href={`/jobs/${encodeURIComponent(justPostedJobId)}`}
                style={{ display: "inline-block", padding: "10px 20px", background: "#14213D", color: "#fff", borderRadius: 8, textDecoration: "none", fontWeight: 700, fontSize: 14 }}
              >
                عرض الوظيفة
              </Link>
              <Link
                href="/employer?tab=postjob"
                style={{ display: "inline-block", padding: "9px 19px", background: "#fff", color: "#14213D", border: "1px solid #14213D", borderRadius: 8, textDecoration: "none", fontWeight: 700, fontSize: 14 }}
              >
                نشر وظيفة أخرى
              </Link>
            </div>
          </div>
          <button
            onClick={() => {
              setBannerDismissed(true);
              setPrefillNote(null);
            }}
            aria-label="إغلاق"
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              width: 24,
              height: 24,
              borderRadius: "50%",
              border: "none",
              background: "transparent",
              color: "#4A5568",
              cursor: "pointer",
              fontSize: 15,
              lineHeight: 1,
            }}
          >
            ✕
          </button>
          <div style={{ padding: "12px 16px 0" }}>
            <p style={{ margin: 0, fontSize: 14, color: "#14213D", lineHeight: 1.7 }}>
              يمكنك الآن البحث عن مرشحين مناسبين وإرسال دعوة مباشرة لهم
              للتقديم على هذه الوظيفة.
            </p>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "#2F6F4E", fontWeight: 700 }}>
              {employerPlan === "premium" ? "تتضمن باقتك 30 دعوة مباشرة شهريًا" : "تتضمن باقتك 5 دعوات مباشرة شهريًا"}
            </p>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 20 }}>
        <div>
          <label style={labelStyle}>التخصص</label>
          <select value={specFilter} onChange={userChange(setSpecFilter)} style={inputStyle}>
            <option value="">كل التخصصات</option>
            {SPECIALIZATION_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>المحافظة</label>
          <select value={govFilter} onChange={userChange(setGovFilter)} style={inputStyle}>
            <option value="">الكل</option>
            {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>الحد الأدنى لسنوات الخبرة</label>
          <input type="number" min="0" value={minYears} onChange={userChange(setMinYears)} style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>مستوى الوظيفة المطلوب</label>
          <select value={jobLevelFilter} onChange={userChange(setJobLevelFilter)} style={inputStyle}>
            <option value="">الكل</option>
            {Object.entries(EXPERIENCE_LEVELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={labelStyle}>نوع الدوام المطلوب</label>
          <select value={jobTypeFilter} onChange={userChange(setJobTypeFilter)} style={inputStyle}>
            <option value="">الكل</option>
            <option value="full_time">دوام كامل</option>
            <option value="part_time">دوام جزئي</option>
            <option value="remote">عن بعد</option>
            <option value="freelance">فريلانس</option>
          </select>
        </div>
      </div>

      {prefillNote !== null && <p style={{ margin: "-8px 0 16px", fontSize: 13, color: "#4A5568" }}>{prefillNote}</p>}

      {!hasActiveFilter && (
        <div style={{ padding: 30, textAlign: "center", color: "#4A5568", border: "1px dashed #14213D22", borderRadius: 10 }}>
          اختر تخصصًا أو محافظة أو مستوى وظيفة أو نوع دوام لبدء البحث عن المرشحين المناسبين.
        </div>
      )}

      {hasActiveFilter && loading && <p>جارٍ التحميل...</p>}
      {hasActiveFilter && error && <div style={{ color: "#B03A14", padding: 12 }}>{error}</div>}

      {hasActiveFilter && !loading && !error && (
        <>
          <div style={{ fontSize: 13, color: "#4A5568", marginBottom: 10 }}>
            {displayedResults.length} نتيجة معروضة حاليًا
          </div>

          {displayedResults.length === 0 && (
            <div style={{ padding: 30, textAlign: "center", color: "#4A5568" }}>
              لا توجد نتائج مطابقة حاليًا. جرّب توسيع معايير البحث.
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {displayedResults.map((s) => {
              const activity = getActivityLabel(s.updatedAt);
              const education = educationDisplay(s.educationLevel ? EDUCATION_LEVEL_LABELS[s.educationLevel] || "" : "", s.fieldOfStudy);
              const years = knownYearsOfExperience(s);
              const languageEntries = normalizeEntries(s.languages);
              const keywordList: string[] = Array.isArray(s.keywords) ? s.keywords : [];
              const hasExtraTags = !!education || languageEntries.length > 0 || keywordList.length > 0;
              // نفس شرطي الخصوصية بالظبط المستخدمين في SeekerDetailModal.tsx — حالة التجنيد
              // بس لو رجّالة (السؤال أصلًا مش مطروح على الستات)، والراتب بس لو الباحث سامح
              // بعرضه لأصحاب الأعمال (showSalaryToEmployers)، مش أي راتب متسجّل في البروفايل.
              const militaryStatusLabel =
                s.gender === "male" && s.militaryStatus
                  ? MILITARY_STATUS_LABELS[s.militaryStatus] || s.militaryStatus
                  : undefined;
              const showExpectedSalary = s.showSalaryToEmployers && s.expectedSalary;
              return (
              <div
                key={s.id}
                onClick={() => setSelectedSeeker(s)}
                style={{
                  border: "1px solid #14213D22",
                  borderRadius: 10,
                  padding: 16,
                  cursor: "pointer",
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                }}
              >
                <SeekerPhoto src={s.photoURL} alt={s.fullName || "باحث عن عمل"} style={{ width: 48, height: 48, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h4 style={{ margin: 0, fontSize: 16 }}>{s.fullName || "بدون اسم"}</h4>
                    {activity === "recent" && <span style={activePillStyle}>نشط مؤخرًا</span>}
                    {activity === "inactive" && <span style={pausedPillStyle}>غير نشط منذ فترة</span>}
                  </div>
                  <div style={{ fontSize: 13, color: "#4A5568", marginTop: 2 }}>{s.jobTitle || ""}</div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    {s.specialization && <span style={tagStyle}>التخصص: {s.specialization}</span>}
                    {s.governorate && <span style={tagStyle}>المحافظة: {s.governorate}</span>}
                    <span style={tagStyle}>{years === null ? `سنوات الخبرة: ${NOT_SPECIFIED}` : `${years} سنوات خبرة`}</span>
                  </div>
                  {hasExtraTags && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                      {education && <span style={tagStyle}>{education.label}: {education.value}</span>}
                      {languageEntries.map((l) => (
                        <span key={l.name} style={tagStyle}>
                          اللغة: {l.name}
                          {l.level ? ` (${LANGUAGE_LEVELS[l.level] || l.level})` : ""}
                        </span>
                      ))}
                      {keywordList.map((k) => (
                        <span key={k} style={tagStyle}>{k}</span>
                      ))}
                    </div>
                  )}
                  {(militaryStatusLabel || showExpectedSalary) && (
                    <div style={{ fontSize: 12.5, color: "#4A5568", marginTop: 6 }}>
                      {militaryStatusLabel && <span>حالة التجنيد: {militaryStatusLabel}</span>}
                      {militaryStatusLabel && showExpectedSalary && <span> · </span>}
                      {showExpectedSalary && <span>الراتب المتوقع: {s.expectedSalary} جنيه</span>}
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>

          {hasMore && (
            <div style={{ textAlign: "center", marginTop: 16 }}>
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                style={{ padding: "8px 20px", border: "1px solid #14213D", borderRadius: 6, background: "transparent", cursor: "pointer" }}
              >
                {loadingMore ? "جارٍ التحميل..." : "عرض المزيد"}
              </button>
            </div>
          )}
        </>
      )}

      {selectedSeeker && (
        <SeekerDetailModal
          seeker={selectedSeeker}
          employerPlan={employerPlan}
          defaultInviteJobId={justPostedJobId || undefined}
          whatsappCompanyName={companyName ?? ""}
          onClose={() => setSelectedSeeker(null)}
        />
      )}
    </div>
  );
}

const tagStyle: React.CSSProperties = { fontSize: 12, background: "#F0EDE3", padding: "3px 10px", borderRadius: 999 };
const labelStyle: React.CSSProperties = { display: "block", fontSize: 13, marginBottom: 4 };
const inputStyle: React.CSSProperties = { width: "100%", padding: 8, border: "1px solid #ccc", borderRadius: 6 };
