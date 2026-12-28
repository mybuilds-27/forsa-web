import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import { notFound } from "next/navigation";
import { db } from "@/lib/firebase";
import ApplyButtonProvider from "./ApplyButton";
import { ContactRevealProvider } from "./ContactReveal";
import JobCtaSlot from "./JobCtaSlot";
import { isContactJob } from "@/lib/jobContact";
import JobMatchBadge from "./JobMatchBadge";
import ShareButton from "@/components/ShareButton";
import ReportJobButton from "./ReportJobButton";
import JobViewTracker from "@/components/JobViewTracker";
import RelatedJobs from "./RelatedJobs";
import { EXPERIENCE_LEVELS, findGovernorateBySlug, getAreasForGovernorate, slugify, jobEducationRequirementText, jobEducationRequirementsJsonLd } from "@/lib/constants";
import { featuredPillStyle, JOB_TYPE_LABELS, salaryDisplay, sanitizeJobDescription, tagStyle, experienceRangeText, isJobDescriptionIndexable } from "@/lib/jobCardStyles";
import { getActivePublicJobs, getActiveJobsSeoData, MIN_JOBS_FOR_INDEX_BROAD } from "@/lib/publicJobsQuery";
import { NOINDEX_FOLLOW, pageSeo } from "@/lib/seoMetadata";
import { isPublicCompanyJob } from "@/lib/companyVisibility";
import BrowseSidebar from "@/components/BrowseSidebar";
import PublicJobsList from "@/components/PublicJobsList";
import { getArticle } from "@/content/articles";
import { GOVERNORATE_INTROS } from "@/lib/listingIntros";

// مقدمة صفحة المحافظة (lib/listingIntros.ts): نص عادي بنفس خط الصفحة، من غير خلفية أو صندوق
const listingIntroStyle: React.CSSProperties = { color: "#37414F", fontSize: 15.5, lineHeight: 1.9, maxWidth: 760, margin: "-8px 0 24px" };

// "قبل ما تقدّم": نفس المقالات لكل وظيفة (اختيار ثابت، من غير أي قراءة) — اللي ميبقاش موجود بيتشال.
// التالت (مقال الانترفيو) بيتبدل بمقال تخصص الوظيفة لو موجود في INTERVIEW_ARTICLE_BY_SPECIALIZATION.
const BEFORE_APPLY_ARTICLE_SLUGS = ["avoid-fake-job-scams", "how-to-write-a-cv", "common-interview-questions"];

// مقال الانترفيو الخاص بتخصص الوظيفة (بدل common-interview-questions). لو التخصص مش هنا أو المقال
// مش موجود (getArticle)، بيفضل common-interview-questions.
const INTERVIEW_ARTICLE_BY_SPECIALIZATION: Record<string, string> = {
  "مبيعات": "sales-customer-service-interview-questions",
  "خدمة عملاء": "sales-customer-service-interview-questions",
  "محاسبة": "accountant-interview-questions",
  "تدقيق ومراجعة حسابات": "accountant-interview-questions",
  "إنتاج": "factory-worker-interview-questions",
  "موارد بشرية": "hr-interview-questions",
};

// نفس مشكلة الـstatic prerender اللي لقيناها في companies/page.tsx وjobs/page.tsx —
// من غيرها، صفحة المحافظة لوحدها (فرع findGovernorateBySlug تحت) ممكن تفضل بالبيانات
// القديمة لحد أول deploy جديد. force-dynamic بيضمن قراءة فريش من Firestore في كل طلب.
export const dynamic = "force-dynamic";

async function getJob(id: string): Promise<any> {
  try {
    const snap = await getDoc(doc(db, "job_posts", id));
    if (!snap.exists()) return null;
    const data = snap.data();
    const isExpired = !!data.expiresAt && data.expiresAt.toMillis() < Date.now();
    // الوظيفة المنتهية (expiresAt عدّى) بتفضل ظاهرة بشريط "منتهية" بدل 404. الموقوفة قبل الانتهاء
    // (isActive=false وexpiresAt لسه جاي) والمقفولة بسبب الحظر (deactivatedByBan) بتفضل "مش موجودة".
    // قاعدة Firestore للـget لازم تسمح بالحالة دي كمان، وإلا القراءة بترجع permission-denied وتتعامل كـnull.
    if (data.isActive !== true && (!isExpired || data.deactivatedByBan === true)) return null;
    return { id: snap.id, ...data, isExpired };
  } catch {
    // قواعد Firestore بترجع permission-denied مش "غير موجود" لما الدوكيومنت مش موجود أصلاً،
    // فأي id غلط (زي محاولة زيارة /jobs/{slug} بمحافظة مش موجودة) لازم يتعامل معاه كـ"مش موجود".
    return null;
  }
}

// [id] بيمثل إما رقم وظيفة أو slug محافظة (زي القاهرة) — Next.js مش بيسمح بـ [id] و[governorate]
// كـsegment names مختلفة في نفس المكان من شجرة الروابط، فدمجنا الحالتين هنا.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const governorate = findGovernorateBySlug(decodeURIComponent(id));
  if (governorate) {
    const jobs = await getActivePublicJobs({ governorate });
    const title = `وظايف شغل في ${governorate} | الشغل`;
    const description =
      jobs.length > 0
        ? `${jobs.length} وظيفة شغل متاحة حاليًا في ${governorate} على موقع الشغل — تصفح وقدّم دلوقتي.`
        : `دوّر على وظايف شغل في ${governorate} على موقع الشغل.`;
    return pageSeo({ title, description, path: `/jobs/${slugify(governorate)}`, noindex: jobs.length < MIN_JOBS_FOR_INDEX_BROAD });
  }

  const job = await getJob(id);
  if (!job) {
    return { title: "وظيفة غير متاحة - الشغل" };
  }
  if (job.isExpired) {
    return {
      title: `${job.title} (منتهية) - الشغل`,
      description: `الوظيفة دي انتهت — شوف وظايف مشابهة في ${job.specialization || "نفس المجال"} على موقع الشغل.`,
      alternates: { canonical: `/jobs/${job.id}` },
      robots: NOINDEX_FOLLOW,
    };
  }
  // العنوان فيه اسم الشركة (لو معلن) والمدينة والمحافظة، عشان الوظايف اللي بنفس المسمى متطلعش بنفس العنوان
  const place = [job.city, job.governorate].filter(Boolean).join("، ");
  const shownCompany = job.showCompanyName && job.companyName ? job.companyName : "";
  const title = `${[job.title, shownCompany, place].filter(Boolean).join(" - ")} | الشغل`;
  const description = `${job.title} في ${job.city} - ${job.governorate}. ${sanitizeJobDescription(job.description || "").slice(0, 120)}`;
  const companyName = shownCompany || "شركة غير معلنة";
  const ogTitle = `${job.title} - ${companyName}`;
  const url = `https://www.elshoghl.com/jobs/${job.id}`;
  // OG_IMAGE هنا مبدئي (نفس لوجو الموقع العام) — المرحلة الجاية: صورة مولّدة لكل وظيفة
  // بعنوانها واسم الشركة عن طريق Next.js ImageResponse بدل الصورة الثابتة دي.
  const ogImage = { url: "/og-image.png", width: 1200, height: 630, alt: title };

  return {
    title,
    description,
    alternates: { canonical: `/jobs/${job.id}` },
    // وصف قصير (أقل من MIN_JOB_DESCRIPTION_WORDS_FOR_INDEX كلمة بعد التنضيف): الصفحة شغالة للزوار بس مش بتتفهرس
    ...(isJobDescriptionIndexable(job.description) ? {} : { robots: NOINDEX_FOLLOW }),
    openGraph: {
      title: ogTitle,
      description,
      url,
      siteName: "الشغل",
      images: [ogImage],
      locale: "ar_EG",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: [ogImage.url],
    },
  };
}

const EMPLOYMENT_TYPE_SCHEMA: Record<string, string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  freelance: "CONTRACTOR",
};

// بيانات JobPosting المنظمة (schema.org) عشان الوظيفة تبقى مؤهلة للظهور في Google for Jobs.
// datePosted وvalidThrough بياخدوا نفس createdAt/expiresAt المخزنين فعليًا وقت النشر، فمفيش
// حساب مضاعف هنا. لو مفيش createdAt (سجل قديم جدًا ماكانش بيتسجل فيه التاريخ) بنرجع null
// ومنعرضش الـscript خالص بدل ما نبعت بيانات ناقصة لجوجل.
function buildJobPostingJsonLd(job: any) {
  if (!job.createdAt?.toDate) return null;

  const hasSalary = job.showSalary !== false && !job.salaryNegotiable && (job.salaryFrom || job.salaryTo);
  const employmentType = EMPLOYMENT_TYPE_SCHEMA[job.jobType];
  // addressLocality عمره ما يتبعت فاضي (Search Console بيعترض عليه): المدينة لو موجودة، وإلا
  // المحافظة، وإلا الحقل بيتشال. المدينة ممكن تبقى فاضية لوظايف قديمة، أو "أخرى" من غير ما تتكتب،
  // أو محافظة مالهاش قايمة مدن، أو وظيفة عن بعد.
  const city = typeof job.city === "string" ? job.city.trim() : "";
  const governorate = typeof job.governorate === "string" ? job.governorate.trim() : "";
  const addressLocality = city || governorate;
  // المؤهل بيتبعت بس لو ليه مقابل مسموح عند جوجل (وظايف قديمة من غير الحقل أو "غير محدد": مش بيتبعت)
  const educationRequirements = jobEducationRequirementsJsonLd(job.educationRequirement);

  return {
    "@context": "https://schema.org/",
    "@type": "JobPosting",
    title: job.title,
    description: sanitizeJobDescription(job.description || "") || job.title,
    identifier: { "@type": "PropertyValue", name: "الشغل", value: job.id },
    datePosted: job.createdAt.toDate().toISOString(),
    ...(job.expiresAt?.toDate ? { validThrough: job.expiresAt.toDate().toISOString() } : {}),
    ...(employmentType ? { employmentType } : {}),
    hiringOrganization: {
      "@type": "Organization",
      name: job.showCompanyName && job.companyName ? job.companyName : "شركة غير معلنة",
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        ...(addressLocality ? { addressLocality } : {}),
        ...(governorate ? { addressRegion: governorate } : {}),
        addressCountry: "EG",
      },
    },
    ...(job.jobType === "remote"
      ? {
          jobLocationType: "TELECOMMUTE",
          applicantLocationRequirements: { "@type": "Country", name: "Egypt" },
        }
      : {}),
    ...(hasSalary
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: "EGP",
            value: {
              "@type": "QuantitativeValue",
              minValue: job.salaryFrom || job.salaryTo,
              maxValue: job.salaryTo || job.salaryFrom,
              unitText: "MONTH",
            },
          },
        }
      : {}),
    ...(educationRequirements ? { educationRequirements } : {}),
  };
}

// وصف الوظيفة ممكن يتكتب بالعربي أو الإنجليزي بالكامل — التوسيط الافتراضي بيبقى صعب القراءة
// في الحالتين، فبنحدد اتجاه المحاذاة حسب وجود حروف عربية فعليًا في النص بدل ما نفترض لغة ثابتة.
function isArabicText(text: string): boolean {
  return /[؀-ۿ]/.test(text);
}

// أصحاب العمل كتير بيكتبوا وصف الوظيفة كنقط مفصولة بـ"•" يدوي جوه نص واحد متصل. لو النقطة
// دي موجودة فعلًا، بنقسم النص لعناصر قايمة حقيقية (list-style من CSS بدل الرمز اليدوي) —
// ده بيحل مشكلة اتجاه الرمز (bidi) تلقائيًا لأن نقطة الـCSS مالهاش اتجاه نصي يتأثر بيه،
// عكس "•" لما يتكتب كحرف عادي جوه نص وارث dir="rtl". لو مفيش "•" في النص، الوصف بيتعرض
// كفقرة عادية زي ما كان. أي نص قبل أول "•" (مقدمة عادية قبل ما البولت الأول يبدأ) مبيتحسبش
// كنقطة أولى وهمية (.slice(1))، وبيتعرض كفقرة فوق القايمة عن طريق bulletIntro تحت.
function splitBulletItems(description: string): string[] | null {
  if (!description.includes("•")) return null;
  const items = description
    .split("•")
    .slice(1)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : null;
}

// المقدمة اللي قبل أول "•" (بعد trim)، أو "" لو مفيش. بتتعرض كفقرة فوق القايمة بس لما الوصف بيتقسم لنقط.
function bulletIntro(description: string): string {
  const i = description.indexOf("•");
  return i > 0 ? description.slice(0, i).trim() : "";
}

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const governorate = findGovernorateBySlug(decodeURIComponent(id));
  if (governorate) {
    const [jobs, seoData] = await Promise.all([
      getActivePublicJobs({ governorate }),
      getActiveJobsSeoData(),
    ]);
    const specialtiesForGovernorate = seoData.combos
      .filter((c) => c.governorate === governorate)
      .sort((a, b) => b.count - a.count);
    // مفيش عدد وظائف لكل منطقة هنا (مكانش هيستاهل استعلام إضافي لكل منطقة) — بس أسماء
    // المناطق المعرّفة لنفس المحافظة دي (SEO_AREAS)، وبيرجع array فاضية للمحافظات اللي
    // معندهاش مناطق معرّفة لسه، فالقسم بيختفي تلقائيًا.
    const areasForGovernorate = getAreasForGovernorate(governorate);
    return (
      <div dir="rtl" style={{ width: "100%", maxWidth: 1120, margin: "0 auto", padding: "40px 20px" }}>
        <h1 style={{ fontSize: 26, marginBottom: 6 }}>وظائف في {governorate}</h1>
        <p style={{ color: "#4A5568", marginBottom: 24 }}>
          {jobs.length > 0 ? `${jobs.length} وظيفة متاحة حاليًا في ${governorate}` : `مفيش وظائف نشطة في ${governorate} دلوقتي`}
        </p>
        {GOVERNORATE_INTROS[governorate] && <p style={listingIntroStyle}>{GOVERNORATE_INTROS[governorate]}</p>}

        <div className="browse-layout">
          <div className="browse-main">
            {jobs.length === 0 && (
              <div style={{ padding: 30, textAlign: "center", color: "#4A5568" }}>
                مفيش وظائف متاحة في {governorate} دلوقتي — <Link href="/jobs" style={{ color: "#14213D" }}>تصفح كل الوظائف</Link>
              </div>
            )}

            <PublicJobsList jobs={jobs} />

            {specialtiesForGovernorate.length > 0 && (
              <div style={{ marginTop: 30, paddingTop: 20, borderTop: "1px solid #DED2B5" }}>
                <h2 style={{ fontSize: 16, marginBottom: 12 }}>وظائف {governorate} حسب التخصص</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {specialtiesForGovernorate.map((c) => (
                    <Link
                      key={c.specialization}
                      href={`/jobs/${slugify(c.governorate)}/${slugify(c.specialization)}`}
                      style={{
                        fontSize: 13,
                        background: "#F0EDE3",
                        padding: "6px 14px",
                        borderRadius: 999,
                        color: "#14213D",
                        textDecoration: "none",
                      }}
                    >
                      {c.specialization} ({c.count})
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {areasForGovernorate.length > 0 && (
              <div style={{ marginTop: 30, paddingTop: 20, borderTop: "1px solid #DED2B5" }}>
                <h2 style={{ fontSize: 16, marginBottom: 12 }}>وظائف {governorate} حسب المنطقة</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {areasForGovernorate.map((city) => (
                    <Link
                      key={city}
                      href={`/jobs/${slugify(governorate)}/area/${slugify(city)}`}
                      style={{
                        fontSize: 13,
                        background: "#F0EDE3",
                        padding: "6px 14px",
                        borderRadius: 999,
                        color: "#14213D",
                        textDecoration: "none",
                      }}
                    >
                      {city}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <BrowseSidebar combos={seoData.combos} />
        </div>
      </div>
    );
  }

  const job = await getJob(id);

  if (!job) {
    notFound();
  }

  if (job.isExpired) {
    return <ExpiredJobView job={job} />;
  }

  const seoData = await getActiveJobsSeoData();
  const jobPostingJsonLd = buildJobPostingJsonLd(job);
  // تنضيف رموز Markdown اللي بعض أصحاب العمل بيسيبوها زي ما هي لما بيلصقوا وصف من
  // ChatGPT (##, **نص**, سطور بـ*/-) — النص الأصلي في Firestore زي ما هو، ده بس للعرض.
  const description = sanitizeJobDescription(job.description || "");

  const descriptionIsArabic = isArabicText(description);
  const descriptionBulletItems = splitBulletItems(description);
  const descriptionIntro = descriptionBulletItems ? bulletIntro(description) : "";

  // نفس مشكلة الوصف بالظبط موجودة في "الشروط" و"مزايا إضافية" (نفس النسخ واللصق من
  // ChatGPT)، فبتتنضف بنفس sanitizeJobDescription. "الشروط" كمان ممكن تتكتب كنقط، فبتتحول
  // لقايمة زي الوصف لو فيها "•" بعد التنضيف.
  const requirements = sanitizeJobDescription(job.requirements || "");
  const requirementsIsArabic = isArabicText(requirements);
  const requirementsBulletItems = splitBulletItems(requirements);
  const requirementsIntro = requirementsBulletItems ? bulletIntro(requirements) : "";
  const additionalBenefits = sanitizeJobDescription(job.additionalBenefits || "");

  return (
    <div dir="rtl" style={{ width: "100%", maxWidth: 1020, margin: "0 auto", padding: "40px 20px" }}>
      <JobViewTracker jobId={job.id} />
      {jobPostingJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jobPostingJsonLd).replace(/</g, "\\u003c") }}
        />
      )}
      <div className="browse-layout">
        <div className="browse-main">
      <div style={{ fontSize: 12.5, color: "#2D3748", fontWeight: 600, marginBottom: 2 }}>المسمى الوظيفي</div>
      <h1 style={{ fontSize: 30, fontWeight: 800, marginBottom: 6 }}>{job.title}</h1>
      <div style={{ fontSize: 14.5, color: "#14213D", fontWeight: 600, marginBottom: 16 }}>
        {/* fontFamily صريح هنا (بدل الاعتماد على fallback المتصفح التلقائي بس) — بعض
            المتصفحات على ويندوز بتفشل تلاقي خط إيموجي مناسب لـTajawal تلقائيًا وترسم
            مربع (tofu) بدل الإيموجي، فبنحدد خطوط الإيموجي الشائعة صراحة كـfallback. */}
        <span style={{ fontFamily: '"Segoe UI Emoji","Noto Color Emoji","Apple Color Emoji",sans-serif' }}>🏢</span>{" "}
        {/* لينك لصفحة الشركة بنفس شرط فتحها بالظبط (isPublicCompanyJob): الوظيفة دي لوحدها بتخلّي الصفحة تفتح،
            فاللينك مبيوديش على 404. "شركة غير معلنة" والوظيفة المنتهية (ExpiredJobView) بيفضلوا نص عادي. */}
        {job.showCompanyName && job.companyName && typeof job.employerId === "string" && job.employerId && isPublicCompanyJob(job) ? (
          <Link href={`/companies/${job.employerId}`} style={companyLinkStyle}>
            {job.companyName}
          </Link>
        ) : job.showCompanyName && job.companyName ? (
          job.companyName
        ) : (
          "شركة غير معلنة"
        )}
      </div>

      {/* زرار التقديم (أو التواصل) بيظهر 3 مرات: الكبير هنا تحت العنوان، وفوق الوصف، وتاني بعد التفاصيل والشروط.
          JobCtaProvider فيه الحالة والمودالات مرة واحدة، وكل JobCtaSlot بيعرض نفس الحالة (شوف JobCtaSlot.tsx). */}
      <JobCtaProvider job={job}>
      <JobCtaSlot position="hero" />

      {job.featured && (
        <div style={{ marginBottom: 12 }}>
          <span style={featuredPillStyle}>⭐ مميز</span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
        <InfoChip icon="📍" label="الموقع" value={`${job.city} - ${job.governorate}`} />
        <InfoChip icon="🕒" label="نوع الدوام" value={JOB_TYPE_LABELS[job.jobType] || job.jobType} />
        {job.jobLevel && (
          <InfoChip icon="📊" label="المستوى" value={EXPERIENCE_LEVELS[job.jobLevel] || job.jobLevel} />
        )}
        {experienceRangeText(job) && (
          <InfoChip icon="🧭" label="الخبرة المطلوبة" value={experienceRangeText(job)!} />
        )}
        {job.specialization && <InfoChip icon="🏷️" label="التخصص" value={job.specialization} />}
      </div>

      {Array.isArray(job.keywords) && job.keywords.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>المهارات المطلوبة</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {job.keywords.map((keyword: string) => (
              <span key={keyword} style={tagStyle}>{keyword}</span>
            ))}
          </div>
        </div>
      )}

      {/* client component: أي حاجة في props بتتبعت في بيانات الـRSC جوه HTML الصفحة، فبنبعت حقول
          المطابقة بس، مش مستند الوظيفة كله (كان فيه companyName حتى لو showCompanyName مش true) */}
      <JobMatchBadge
        job={{
          specialization: job.specialization,
          jobLevel: job.jobLevel,
          minExperience: job.minExperience,
          maxExperience: job.maxExperience,
          keywords: job.keywords,
          governorate: job.governorate,
        }}
      />

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <JobCtaSlot position="top" />
        <ShareButton
          jobId={job.id}
          title={job.title}
          style={{ background: "transparent", border: "1px solid #14213D33", color: "#4A5568", fontSize: 11.5, padding: "3px 9px" }}
        />
      </div>

      <div style={{ marginBottom: 20 }}>
        <ReportJobButton jobId={job.id} employerId={job.employerId} jobTitle={job.title} />
      </div>

      {/* تنبيه ثابت ضد النصب (الوظايف النشطة بس، مش العرض المنتهي): نفس ألوان صندوق "قبل ما تقدّم"، صغير
          وهادي عشان ميزاحمش زرار التقديم. */}
      <p style={{ margin: "0 0 20px", padding: "10px 14px", background: "#F8F6F0", border: "1px solid #14213D1F", borderRadius: 10, fontSize: 13.5, color: "#4A5568", lineHeight: 1.8 }}>
        ⚠️ التقديم على الوظايف مجاني. لو أي حد طلب منك فلوس (رسوم ورق، كود، تدريب، كشف)، متدفعش وبلّغنا من &quot;فيه مشكلة في الوظيفة دي؟&quot;. اعرف أكتر:{" "}
        <Link href="/articles/avoid-fake-job-scams" style={{ color: "#14213D", fontWeight: 700 }}>إزاي تتجنب نصب الوظايف الوهمية</Link>
      </p>

      <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>وصف الوظيفة</h2>

      {/* مقدمة قبل أول "•": نفس ستايل فقرة الوصف العادية تحت بالظبط */}
      {descriptionIntro && (
        <p
          dir={descriptionIsArabic ? "rtl" : "ltr"}
          style={{
            lineHeight: 1.8,
            marginBottom: 20,
            whiteSpace: "pre-wrap",
            textAlign: descriptionIsArabic ? "right" : "left",
          }}
        >
          {descriptionIntro}
        </p>
      )}

      {descriptionBulletItems ? (
        <ul
          dir={descriptionIsArabic ? "rtl" : "ltr"}
          style={{
            lineHeight: 1.8,
            marginBottom: 20,
            textAlign: descriptionIsArabic ? "right" : "left",
            paddingInlineStart: 20,
            listStyleType: "disc",
          }}
        >
          {descriptionBulletItems.map((item, i) => (
            <li key={i} style={{ whiteSpace: "pre-wrap", marginBottom: 4 }}>
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p
          dir={descriptionIsArabic ? "rtl" : "ltr"}
          style={{
            lineHeight: 1.8,
            marginBottom: 20,
            whiteSpace: "pre-wrap",
            textAlign: descriptionIsArabic ? "right" : "left",
          }}
        >
          {description}
        </p>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 14, marginBottom: 20 }}>
        <DetailRow label="الراتب" value={salaryDisplay(job).text} />
        <DetailRow label="عدد الفرص المتاحة" value={job.vacancies ? `${job.vacancies} فرصة` : undefined} />
        <DetailRow
          label="السن المطلوب"
          value={
            job.ageFrom && job.ageTo
              ? `${job.ageFrom} - ${job.ageTo} سنة`
              : job.ageFrom
              ? `من ${job.ageFrom} سنة`
              : job.ageTo
              ? `لحد ${job.ageTo} سنة`
              : undefined
          }
        />
        <DetailRow label="المؤهل المطلوب" value={jobEducationRequirementText(job.educationRequirement, job.educationField) ?? undefined} />
        <DetailRow label="محتاج عربية" value={job.needsCar === "yes" ? "أيوة ✓" : job.needsCar === "no" ? "لأ" : undefined} />
        <DetailRow label="ساعات العمل يوميًا" value={job.hoursPerDay ? `${job.hoursPerDay} ساعات` : undefined} />
        <DetailRow label="التأمين الاجتماعي" value={job.socialInsurance === "yes" ? "متوفر ✓" : job.socialInsurance === "no" ? "غير متوفر" : undefined} />
        <DetailRow label="المواصلات" value={job.transportationAvailable === "yes" ? "متوفرة ✓" : job.transportationAvailable === "no" ? "غير متوفرة" : undefined} />
        <DetailRow label="أماكن التغطية" value={job.transportationAreas || undefined} />
        <DetailRow label="سكن المغتربين" value={job.housingForExpats === "yes" ? "متوفر ✓" : job.housingForExpats === "no" ? "غير متوفر" : undefined} />
      </div>

      {requirements && (
        requirementsBulletItems ? (
          <div style={{ marginBottom: 10 }}>
            <strong>الشروط:</strong>
            {/* مقدمة قبل أول "•": نفس ستايل فقرة مقدمة الوصف */}
            {requirementsIntro && (
              <p
                dir={requirementsIsArabic ? "rtl" : "ltr"}
                style={{
                  lineHeight: 1.8,
                  marginBottom: 20,
                  whiteSpace: "pre-wrap",
                  textAlign: requirementsIsArabic ? "right" : "left",
                }}
              >
                {requirementsIntro}
              </p>
            )}
            <ul
              dir={requirementsIsArabic ? "rtl" : "ltr"}
              style={{
                lineHeight: 1.8,
                marginTop: 4,
                textAlign: requirementsIsArabic ? "right" : "left",
                paddingInlineStart: 20,
                listStyleType: "disc",
              }}
            >
              {requirementsBulletItems.map((item, i) => (
                <li key={i} style={{ whiteSpace: "pre-wrap", marginBottom: 4 }}>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p style={{ marginBottom: 10, whiteSpace: "pre-wrap" }}><strong>الشروط:</strong> {requirements}</p>
        )
      )}
      {additionalBenefits && (
        <p style={{ marginBottom: 20, whiteSpace: "pre-wrap" }}><strong>مزايا إضافية:</strong> {additionalBenefits}</p>
      )}

      <JobCtaSlot position="bottom" />
      </JobCtaProvider>

      <BeforeApplyArticles specialization={job.specialization} />

      <RelatedJobs jobId={job.id} specialization={job.specialization} governorate={job.governorate} />
        </div>

        <BrowseSidebar combos={seoData.combos} />
      </div>
    </div>
  );
}

// لينك اسم الشركة: نفس خط وحجم ولون السطر، بخط تحتي خفيف بس — مش زرار، عشان مينافسش زرار التقديم.
const companyLinkStyle: React.CSSProperties = {
  color: "inherit",
  textDecoration: "underline",
  textDecorationColor: "rgba(20, 33, 61, 0.35)",
  textUnderlineOffset: 4,
};

// بيختار مكون الحالة حسب نوع الوظيفة. contactValue (ورقم الواتساب المحسوب منه) مبيتبعتوش كـprops: أي prop
// لـclient component بيتكتب في HTML الصفحة. ContactRevealProvider بيقرا القيمة من Firestore بعد ما يتأكد إن
// الزائر مسجل دخول. children (التفاصيل والوصف) بتفضل server-rendered زي ما هي.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- نفس نوع job في الصفحة كلها (getJob)
function JobCtaProvider({ job, children }: { job: any; children: React.ReactNode }) {
  if (isContactJob(job)) {
    return (
      <ContactRevealProvider jobId={job.id} contactMethod={job.contactMethod} showWhileLoading>
        {children}
      </ContactRevealProvider>
    );
  }
  return (
    <ApplyButtonProvider
      jobId={job.id}
      employerId={job.employerId}
      jobSpecialization={job.specialization}
      jobLevel={job.jobLevel}
      jobMinExperience={job.minExperience}
      jobMaxExperience={job.maxExperience}
      screeningQuestions={job.screeningQuestions || []}
    >
      {children}
    </ApplyButtonProvider>
  );
}

function BeforeApplyArticles({ specialization }: { specialization?: string }) {
  const interviewSlug = specialization ? INTERVIEW_ARTICLE_BY_SPECIALIZATION[specialization] : undefined;
  const slugs = BEFORE_APPLY_ARTICLE_SLUGS.map((slug) =>
    slug === "common-interview-questions" && interviewSlug && getArticle(interviewSlug) ? interviewSlug : slug
  );
  const links = slugs.map((slug) => getArticle(slug)).filter((a) => a !== undefined);
  if (links.length === 0) return null;
  return (
    <div style={{ marginBottom: 20, padding: "14px 16px", background: "#F8F6F0", border: "1px solid #14213D1F", borderRadius: 10 }}>
      <div style={{ fontWeight: 700, color: "#14213D", marginBottom: 8 }}>قبل ما تقدّم</div>
      {/* كل مقال صف لوحده قابل للضغط بالكامل، بخط فاصل بنفس لون إطار الصندوق (من غير خط تحت آخر صف).
          الـunderline على النص بس في الـhover (group-hover)، والنقطة والسهم flexShrink 0 فمايلفّوش لوحدهم */}
      <ul style={{ margin: 0, padding: 0, listStyle: "none", lineHeight: 1.6, fontSize: 14 }}>
        {links.map((a, i) => (
          <li key={a.slug} style={i < links.length - 1 ? { borderBottom: "1px solid #14213D1F" } : undefined}>
            <Link
              href={`/articles/${a.slug}`}
              className="group"
              style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "12px 0", color: "#14213D", fontWeight: 600, textDecoration: "none" }}
            >
              <span aria-hidden="true" style={{ flexShrink: 0, width: 8, height: 8, borderRadius: "50%", background: "#E8A33D" }} />
              <span className="group-hover:underline" style={{ flex: 1, minWidth: 0 }}>{a.title}</span>
              <span aria-hidden="true" style={{ flexShrink: 0, color: "#C97F1F", fontWeight: 700 }}>←</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// صفحة الوظيفة المنتهية: شريط واضح + البيانات الأساسية + وظايف مشابهة نشطة. عن قصد من غير: زرار
// تقديم، بيانات تواصل/واتساب، تتبّع مشاهدات، JobPosting JSON-LD، ولا سايدبار "تصفح حسب" (عشان
// مانزودش قراءات) — والـmetadata بتحط noindex,follow.
type ExpiredJob = {
  id: string;
  title: string;
  governorate: string;
  specialization: string;
  companyName?: string;
  showCompanyName?: boolean;
  description?: string;
};

function ExpiredJobView({ job }: { job: ExpiredJob }) {
  const description = sanitizeJobDescription(job.description || "");
  const descriptionIsArabic = isArabicText(description);
  const descriptionBulletItems = splitBulletItems(description);
  const descriptionIntro = descriptionBulletItems ? bulletIntro(description) : "";

  return (
    <div dir="rtl" style={{ width: "100%", maxWidth: 820, margin: "0 auto", padding: "40px 20px" }}>
      <div
        role="status"
        style={{
          background: "#FBEAE3",
          border: "1px solid #B03A1433",
          color: "#B03A14",
          borderRadius: 10,
          padding: "14px 18px",
          marginBottom: 24,
        }}
      >
        <div style={{ fontSize: 17, fontWeight: 800 }}>الوظيفة دي انتهت</div>
        <div style={{ fontSize: 13.5, marginTop: 4 }}>
          التقديم عليها اتقفل. تقدر تشوف وظايف مشابهة متاحة دلوقتي تحت، أو{" "}
          <Link href="/jobs" style={{ color: "#B03A14", fontWeight: 700 }}>تصفح كل الوظائف</Link>.
        </div>
      </div>

      <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 6 }}>{job.title}</h1>
      <div style={{ fontSize: 14.5, color: "#14213D", fontWeight: 600, marginBottom: 16 }}>
        <span style={{ fontFamily: '"Segoe UI Emoji","Noto Color Emoji","Apple Color Emoji",sans-serif' }}>🏢</span>{" "}
        {job.showCompanyName && job.companyName ? job.companyName : "شركة غير معلنة"}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 20 }}>
        <InfoChip icon="📍" label="المحافظة" value={job.governorate} />
        {job.specialization && <InfoChip icon="🏷️" label="التخصص" value={job.specialization} />}
      </div>

      {description && (
        <>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>وصف الوظيفة</h2>
          {/* مقدمة قبل أول "•": نفس ستايل فقرة مقدمة الوصف في صفحة الوظيفة النشطة */}
          {descriptionIntro && (
            <p
              dir={descriptionIsArabic ? "rtl" : "ltr"}
              style={{
                lineHeight: 1.8,
                marginBottom: 20,
                whiteSpace: "pre-wrap",
                textAlign: descriptionIsArabic ? "right" : "left",
              }}
            >
              {descriptionIntro}
            </p>
          )}
          {descriptionBulletItems ? (
            <ul
              dir={descriptionIsArabic ? "rtl" : "ltr"}
              style={{
                lineHeight: 1.8,
                marginBottom: 20,
                textAlign: descriptionIsArabic ? "right" : "left",
                paddingInlineStart: 20,
                listStyleType: "disc",
              }}
            >
              {descriptionBulletItems.map((item, i) => (
                <li key={i} style={{ whiteSpace: "pre-wrap", marginBottom: 4 }}>
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p
              dir={descriptionIsArabic ? "rtl" : "ltr"}
              style={{
                lineHeight: 1.8,
                marginBottom: 20,
                whiteSpace: "pre-wrap",
                textAlign: descriptionIsArabic ? "right" : "left",
              }}
            >
              {description}
            </p>
          )}
        </>
      )}

      <RelatedJobs jobId={job.id} specialization={job.specialization} governorate={job.governorate} />

      <div style={{ marginTop: 24 }}>
        <Link href="/jobs" style={{ color: "#14213D", fontWeight: 700 }}>← تصفح كل الوظائف</Link>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div>
      <span style={{ fontWeight: 700 }}>{label}: </span>
      <span>{value}</span>
    </div>
  );
}

// خانة معلومة واحدة جوه grid الـ2×2 فوق تفاصيل الوظيفة — أيقونة + تسمية رمادية صغيرة
// توضح إيه القيمة دي، بدل ما تكون نص عايم من غير سياق.
function InfoChip({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        border: "1px solid #14213D1F",
        borderRadius: 8,
        padding: "8px 10px",
        background: "#fff",
      }}
    >
      <span style={{ fontSize: 16, lineHeight: 1.4 }}>{icon}</span>
      <div>
        <div style={{ fontSize: 11, color: "#4A5568" }}>{label}</div>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: "#14213D" }}>{value}</div>
      </div>
    </div>
  );
}
