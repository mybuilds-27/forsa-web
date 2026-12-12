import Link from "next/link";
import BrowseBySpecialization from "@/components/BrowseBySpecialization";
import PublicJobsList from "@/components/PublicJobsList";
import { getActivePublicJobs, getActiveJobsSeoData, getFeaturedPublicJobs } from "@/lib/publicJobsQuery";
import { getCompanies } from "@/lib/companiesQuery";
import { GOVERNORATES, SEO_AREAS, SPECIALIZATION_OPTIONS, slugify } from "@/lib/constants";
import { JOB_TYPE_LABELS, tagStyle } from "@/lib/jobCardStyles";
import CompanyLogo from "@/components/CompanyLogo";
import ArticleCard, { articleGridStyle } from "@/components/ArticleCard";
import { getLatestArticles } from "@/content/articles";
import HrTemplateCard from "@/components/HrTemplateCard";
import { hrTemplates } from "@/content/hr-templates";
import { FREE_JOBS_ACC } from "@/lib/planLimits";

// روابط فقرة «عن الشغل»: نفس لون روابط صفحة /about
const homeAboutLinkStyle = { color: "#14213D" };

const COLORS = {
  ink: "#14213D",
  inkSoft: "#4A5568",
  paper: "#FAF6EC",
  stamp: "#B03A14",
  success: "#2F6F4E",
};

// العنوان والوصف وopenGraph (og:url = الرئيسية) من layout.tsx؛ هنا canonical بس
export const metadata = { alternates: { canonical: "/" } };

const LATEST_JOBS_COUNT = 6;
const FEATURED_JOBS_COUNT = 6;
const HOME_COMPANIES_COUNT = 12;
// عدد الشعارات في الصف الواحد في قسم "شركات بتوظف عندنا" — بيحدد أقصى عرض للحاوية (شوف تحت)
// عشان الشركات تتوزع صفوف متقاربة (6+6 بدل 8+4). 92 = عرض عمود الشعار، 16 = الـgap بين الأعمدة.
const HOME_COMPANIES_PER_ROW = 6;
const HOME_COMPANY_ITEM_WIDTH = 92;
const HOME_COMPANY_GAP = 16;

// الصفحة دي بتجيب أحدث الوظائف والـcombos لايف من Firestore، فلازم force-dynamic زي /jobs
// عشان منقعش في نفس مشكلة الـstatic prerender اللي كانت بتسيب الصفحة فاضلة بالبيانات القديمة
// لحد أول deploy جديد.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [jobs, seoData, companies, featuredJobs] = await Promise.all([
    getActivePublicJobs(),
    getActiveJobsSeoData(),
    getCompanies(),
    getFeaturedPublicJobs(FEATURED_JOBS_COUNT),
  ]);
  // getActivePublicJobs() بترجع الوظايف المميزة الأول دايمًا (حق مدفوع فعلي، ومطلوب يفضل
  // كده في /jobs وباقي الصفحات) — بس قسم "أحدث الوظائف" هنا لازم يبقى بالمعنى الحرفي
  // للأحدث، فبنعمل نسخة منفصلة مرتبة بالتاريخ بس قبل الاقتطاع، من غير ما نلمس الأراي الأصلي.
  // بنستبعد الوظايف المميزة تمامًا هنا (فلترة على البيانات المجلوبة بالفعل، من غير استعلام
  // إضافي ولا index جديد) عشان الوظيفة الواحدة متتكررش بين قسم "وظائف مميزة" وقسم "أحدث
  // الوظائف" في نفس الصفحة.
  const latestJobs = [...jobs]
    .filter((j) => !j.featured)
    .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0))
    .slice(0, LATEST_JOBS_COUNT);
  // getCompanies() بترجع الشركات مرتبة: بلوجو حقيقي مرفوع الأول، وبعدين تعادل بالأحدث
  // (آخر وظيفة نشطة نشرتها الشركة) — الشرط الأساسي (وظيفة نشطة واحدة على الأقل) زي ما هو.
  const topCompanies = companies.slice(0, HOME_COMPANIES_COUNT);
  // مقالات ثابتة في الكود (content/articles) — مفيش أي قراءة Firestore
  const guideArticles = getLatestArticles(3, "seekers");
  // نماذج الموارد البشرية (content/hr-templates) — ثابتة في الكود برضه، من غير Firestore
  const homeTemplates = hrTemplates.slice(0, 3);

  return (
    <div dir="rtl">
      {/* العرض والـpadding في .home-main (globals.css): 900px زي ما كان، و1180px من 1024px لشبكة العمودين */}
      <main className="home-main">
        {/* الشبكة بتبدأ من أول المحتوى: العمود الرئيسي فيه العنوان وكارتي الدور والبحث ثم الشركات والوظائف،
            وقسم التخصصات نسخة واحدة بس في الـDOM بعده (ده ترتيبه على الموبايل والتابلت). من 1024px الـgrid
            بيحطه عمود جانبي يمين من أعلى الصفحة (شوف .home-browse-grid في globals.css). */}
        <div className={seoData.combos.length > 0 ? "home-browse-grid" : undefined}>
          <div className="home-browse-content">
            <div style={{ textAlign: "center", marginBottom: 32 }}>
              <h1 style={{ fontSize: 30, color: COLORS.ink, marginBottom: 12, fontFamily: "var(--font-cairo)" }}>
                الشغل - موقع توظيف مصري
              </h1>
              <span
                style={{
                  display: "inline-block",
                  background: "rgba(47,111,78,0.12)",
                  color: COLORS.success,
                  fontWeight: 700,
                  fontSize: 13,
                  padding: "7px 16px",
                  borderRadius: 999,
                }}
              >
                مجاني للباحثين عن عمل، وباقة مجانية لأصحاب الأعمال
              </span>
            </div>

            <div className="role-options-row" style={{ display: "flex", gap: 16, maxWidth: 820, margin: "0 auto 48px" }}>
              <div
                style={{
                  flex: "1 1 0",
                  minWidth: 0,
                  border: `2px solid ${COLORS.success}`,
                  borderRadius: 14,
                  padding: 24,
                  background: "#fff",
                }}
              >
                <h3 style={{ fontSize: 18, color: COLORS.ink, marginBottom: 14 }}>دوّر على شغلك دلوقتي</h3>
                <ul style={{ listStyle: "none", padding: 0, margin: "0 0 20px", display: "flex", flexDirection: "column", gap: 8 }}>
                  <li style={{ fontSize: 14, color: COLORS.inkSoft }}>✅ تصفح آلاف الوظائف مجانًا</li>
                  <li style={{ fontSize: 14, color: COLORS.inkSoft }}>✅ قدّم بضغطة واحدة</li>
                  <li style={{ fontSize: 14, color: COLORS.inkSoft }}>✅ سيرة ذاتية تلقائية من بروفايلك</li>
                </ul>
                <Link
                  href="/register?role=job_seeker"
                  style={{
                    display: "block",
                    textAlign: "center",
                    padding: "13px 20px",
                    borderRadius: 8,
                    background: COLORS.success,
                    color: "#fff",
                    fontSize: 15,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  سجّل كباحث عن عمل ←
                </Link>
              </div>

              <div
                style={{
                  flex: "1 1 0",
                  minWidth: 0,
                  border: `2px solid ${COLORS.ink}`,
                  borderRadius: 14,
                  padding: 24,
                  background: "#fff",
                }}
              >
                <h3 style={{ fontSize: 18, color: COLORS.ink, marginBottom: 14 }}>وظّف الكوادر المناسبة لشركتك</h3>
                <ul style={{ listStyle: "none", padding: 0, margin: "0 0 20px", display: "flex", flexDirection: "column", gap: 8 }}>
                  <li style={{ fontSize: 14, color: COLORS.inkSoft }}>• انشر {FREE_JOBS_ACC} شهريًا دون رسوم</li>
                  <li style={{ fontSize: 14, color: COLORS.inkSoft }}>• ادعُ المرشحين المناسبين مباشرة</li>
                  <li style={{ fontSize: 14, color: COLORS.inkSoft }}>• تسجيل سريع دون مستندات</li>
                </ul>
                <Link
                  href="/register?role=employer"
                  style={{
                    display: "block",
                    textAlign: "center",
                    padding: "13px 20px",
                    borderRadius: 8,
                    background: COLORS.ink,
                    color: "#fff",
                    fontSize: 15,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  سجّل شركتك
                </Link>
              </div>
            </div>

            <form
              action="/jobs"
              method="GET"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                maxWidth: 720,
                margin: "0 auto 48px",
                padding: 16,
                background: "#fff",
                border: "1px solid #14213D22",
                borderRadius: 14,
              }}
            >
              <input
                type="text"
                name="q"
                placeholder="دوّر عن وظيفة (مثال: محاسب، مبيعات...)"
                style={{ flex: "2 1 220px", padding: 10, border: "1px solid #ccc", borderRadius: 8, fontSize: 14, fontFamily: "inherit" }}
              />
              <select
                name="governorate"
                defaultValue=""
                style={{ flex: "1 1 150px", padding: 10, border: "1px solid #ccc", borderRadius: 8, fontSize: 14, fontFamily: "inherit" }}
              >
                <option value="">كل المحافظات</option>
                {GOVERNORATES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <select
                name="specialization"
                defaultValue=""
                style={{ flex: "1 1 150px", padding: 10, border: "1px solid #ccc", borderRadius: 8, fontSize: 14, fontFamily: "inherit" }}
              >
                <option value="">كل التخصصات</option>
                {SPECIALIZATION_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select
                name="jobType"
                defaultValue=""
                style={{ flex: "1 1 150px", padding: 10, border: "1px solid #ccc", borderRadius: 8, fontSize: 14, fontFamily: "inherit" }}
              >
                <option value="">كل أنواع الدوام</option>
                {Object.entries(JOB_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <button
                type="submit"
                style={{
                  flex: "1 1 100px",
                  padding: 10,
                  border: "none",
                  borderRadius: 8,
                  background: COLORS.ink,
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                🔍 بحث
              </button>
            </form>

            <section style={{ marginBottom: 40 }}>
              <h2 style={{ fontSize: 19, color: COLORS.ink, marginBottom: 12 }}>عن الشغل</h2>
              <p style={{ fontSize: 14, color: COLORS.inkSoft, lineHeight: 1.8, marginBottom: 10 }}>
                الشغل (elshoghl.com) موقع توظيف مصري مجاني، بيوصّل الباحثين عن عمل بأصحاب الشغل في كل المحافظات. لو بتدور على شغل، تقدر تتصفح الوظايف حسب المحافظة أو التخصص، وتعمل سيرة ذاتية من بياناتك، وتقدّم على الوظيفة من غير ما تدفع ولا جنيه.
              </p>
              <p style={{ fontSize: 14, color: COLORS.inkSoft, lineHeight: 1.8, marginBottom: 10 }}>
                ولو إنت صاحب شغل أو مسؤول موارد بشرية، تقدر تنشر وظيفتك وتستقبل المتقدمين وتراجع بياناتهم من لوحة واحدة، وكمان تستخدم <Link href="/hr-templates" style={homeAboutLinkStyle}>نماذج الموارد البشرية الجاهزة</Link> و<Link href="/job-descriptions" style={homeAboutLinkStyle}>الأوصاف الوظيفية</Link> اللي بنجهزها وفق قانون العمل المصري.
              </p>
              <p style={{ fontSize: 14, color: COLORS.inkSoft, lineHeight: 1.8, marginBottom: 10 }}>
                التقديم على الوظايف مجاني دايمًا، و<Link href="/why-free" style={homeAboutLinkStyle}>ليه الموقع مجاني</Link> مشروحة بالتفصيل. وأي وظيفة فيها حاجة غلط تقدر تبلّغ عنها من زرار &quot;فيه مشكلة في الوظيفة دي؟&quot; في صفحتها، وبنراجع البلاغات ونوقف الحسابات المخالفة. ولو حد طلب منك فلوس مقابل شغل، اقرأ <Link href="/articles/avoid-fake-job-scams" style={homeAboutLinkStyle}>إزاي تتجنب نصب الوظايف</Link>.
              </p>
              <p style={{ fontSize: 14, color: COLORS.inkSoft, lineHeight: 1.8, marginBottom: 0 }}>
                وفي <Link href="/articles" style={homeAboutLinkStyle}>دليل الباحث عن عمل</Link> هتلاقي مقالات عن حقوقك في قانون العمل، والتأمينات، وكتابة السي في، والتحضير للانترفيو. واعرف أكتر <Link href="/about" style={homeAboutLinkStyle}>عن الموقع ومين بيديره</Link>.
              </p>
            </section>

            {topCompanies.length > 0 && (
              <div style={{ marginBottom: 40 }}>
                <h2 style={{ fontSize: 19, color: COLORS.ink, marginBottom: 4 }}>شركات بتوظف عندنا دلوقتي</h2>
                <p style={{ fontSize: 12.5, color: COLORS.inkSoft, marginBottom: 16 }}>
                  أحدث الشركات اللي بتوظف عندنا
                </p>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: HOME_COMPANY_GAP,
                    justifyContent: "center",
                    alignItems: "center",
                    maxWidth:
                      HOME_COMPANIES_PER_ROW * HOME_COMPANY_ITEM_WIDTH + (HOME_COMPANIES_PER_ROW - 1) * HOME_COMPANY_GAP,
                    margin: "0 auto",
                  }}
                >
                  {topCompanies.map((c) => (
                    <Link
                      key={c.employerId}
                      href={`/companies/${c.employerId}`}
                      title={c.companyName}
                      style={{ display: "flex", textDecoration: "none" }}
                    >
                      {c.logoURL ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: HOME_COMPANY_ITEM_WIDTH }}>
                          <CompanyLogo src={c.logoURL} alt={c.companyName} />
                          <span style={{ fontSize: 11.5, color: COLORS.inkSoft, textAlign: "center" }}>{c.companyName}</span>
                        </div>
                      ) : (
                        <span style={{ ...tagStyle, padding: "10px 18px", fontSize: 14, color: COLORS.ink }}>
                          {c.companyName}
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
                <div style={{ textAlign: "center", marginTop: 20 }}>
                  <Link
                    href="/companies"
                    style={{
                      display: "inline-block",
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: `1.5px solid ${COLORS.ink}`,
                      color: COLORS.ink,
                      fontSize: 14,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    تصفح كل الشركات ←
                  </Link>
                </div>
              </div>
            )}

            {featuredJobs.length > 0 && (
              <div style={{ marginBottom: 40 }}>
                <h2 style={{ fontSize: 19, color: COLORS.ink, marginBottom: 16 }}>⭐ وظائف مميزة</h2>
                <PublicJobsList jobs={featuredJobs} layout="grid" />
                <div style={{ textAlign: "center", marginTop: 20 }}>
                  <Link
                    href="/jobs"
                    style={{
                      display: "inline-block",
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: `1.5px solid ${COLORS.ink}`,
                      color: COLORS.ink,
                      fontSize: 14,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    تصفح كل الوظائف ←
                  </Link>
                </div>
              </div>
            )}

            {latestJobs.length > 0 && (
              <div style={{ marginBottom: 40 }}>
                <h2 style={{ fontSize: 19, color: COLORS.ink, marginBottom: 16 }}>أحدث الوظائف</h2>
                <PublicJobsList jobs={latestJobs} layout="grid" />
                <div style={{ textAlign: "center", marginTop: 20 }}>
                  <Link
                    href="/jobs"
                    style={{
                      display: "inline-block",
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: `1.5px solid ${COLORS.ink}`,
                      color: COLORS.ink,
                      fontSize: 14,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    تصفح كل الوظائف ←
                  </Link>
                </div>
              </div>
            )}

            {guideArticles.length > 0 && (
              <div style={{ marginBottom: 40 }}>
                <h2 style={{ fontSize: 19, color: COLORS.ink, marginBottom: 16 }}>دليل الباحث عن عمل</h2>
                <div style={articleGridStyle}>
                  {guideArticles.map((a) => (
                    <ArticleCard key={a.slug} article={a} />
                  ))}
                </div>
                <div style={{ textAlign: "center", marginTop: 20 }}>
                  <Link
                    href="/articles"
                    style={{
                      display: "inline-block",
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: `1.5px solid ${COLORS.ink}`,
                      color: COLORS.ink,
                      fontSize: 14,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    كل المقالات ←
                  </Link>
                </div>
              </div>
            )}

            {homeTemplates.length > 0 && (
              <div style={{ marginBottom: 40 }}>
                <h2 style={{ fontSize: 19, color: COLORS.ink, marginBottom: 16 }}>لأصحاب العمل: نماذج جاهزة للموارد البشرية</h2>
                <div style={articleGridStyle}>
                  {homeTemplates.map((t) => (
                    <HrTemplateCard key={t.slug} template={t} />
                  ))}
                </div>
                <div style={{ textAlign: "center", marginTop: 20 }}>
                  <Link
                    href="/hr-templates"
                    style={{
                      display: "inline-block",
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: `1.5px solid ${COLORS.ink}`,
                      color: COLORS.ink,
                      fontSize: 14,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    كل النماذج ←
                  </Link>
                  <Link
                    href="/job-descriptions"
                    style={{
                      display: "inline-block",
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: `1.5px solid ${COLORS.ink}`,
                      color: COLORS.ink,
                      fontSize: 14,
                      fontWeight: 700,
                      textDecoration: "none",
                      marginInlineStart: 10,
                    }}
                  >
                    نماذج وصف وظيفي جاهزة ←
                  </Link>
                </div>
              </div>
            )}
          </div>

          {seoData.combos.length > 0 && (
            <div className="home-browse-side" style={{ marginBottom: 40 }}>
              <h3 style={{ fontSize: 15, color: COLORS.ink, marginBottom: 4 }}>
                تصفح حسب المحافظة والتخصص:
              </h3>
              <p style={{ fontSize: 12.5, color: COLORS.inkSoft, marginBottom: 12 }}>
                كل الوظائف المتاحة حاليًا مقسّمة حسب المحافظة والتخصص.
              </p>
              <BrowseBySpecialization combos={seoData.combos} linkSpecializationPage />
            </div>
          )}
        </div>

        <div style={{ marginBottom: 40 }}>
          <h3 style={{ fontSize: 15, color: COLORS.ink, marginBottom: 4 }}>
            تصفح حسب المنطقة:
          </h3>
          <p style={{ fontSize: 12.5, color: COLORS.inkSoft, marginBottom: 12 }}>
            أشهر المناطق في أكبر محافظات مصر.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SEO_AREAS.map((a) => (
              <Link
                key={`${a.governorate}-${a.city}`}
                href={`/jobs/${slugify(a.governorate)}/area/${slugify(a.city)}`}
                style={{ ...tagStyle, textDecoration: "none", color: COLORS.ink, padding: "8px 14px", fontSize: 13.5 }}
              >
                {a.city} - {a.governorate}
              </Link>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 40 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: COLORS.ink, marginBottom: 14 }}>
            تصفح حسب المحافظة
          </h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {GOVERNORATES.map((g) => (
              <Link
                key={g}
                href={`/jobs/${slugify(g)}`}
                style={{ ...tagStyle, textDecoration: "none", color: COLORS.ink, padding: "7px 14px", fontSize: 13 }}
              >
                {g}
              </Link>
            ))}
          </div>
        </div>

        <div
          style={{
            border: `1px solid ${COLORS.ink}22`,
            borderRadius: 14,
            padding: 24,
            textAlign: "center",
            maxWidth: 900,
            margin: "0 auto",
          }}
        >
          <h3 style={{ fontSize: 18, color: COLORS.ink, marginBottom: 8 }}>سجّل بشركتك</h3>
          <p style={{ fontSize: 14, color: COLORS.inkSoft, marginBottom: 6, lineHeight: 1.7 }}>
            مش لازم تكون صاحب الشركة — أي حد مسؤول عن التوظيف يقدر يسجّل، من غير أي مستندات. وتقدر
            كمان تختار تخفي اسم شركتك لو حبيت.
          </p>
          <p style={{ fontSize: 14, color: COLORS.inkSoft, marginBottom: 6, lineHeight: 1.7 }}>
            انشر حتى {FREE_JOBS_ACC} شهريًا مجانًا، واستقبل طلبات المتقدمين.
          </p>
          <p style={{ fontSize: 12, color: COLORS.inkSoft, opacity: 0.85, marginBottom: 18 }}>
            بدون بطاقة ائتمان • بدون التزام • انشر في أقل من دقيقتين
          </p>
          <Link
            href="/register?role=employer"
            style={{
              display: "inline-block",
              padding: "12px 26px",
              borderRadius: 8,
              border: "none",
              background: COLORS.ink,
              color: "#fff",
              fontSize: 14.5,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            ابدأ دلوقتي
          </Link>
        </div>
      </main>
    </div>
  );
}
