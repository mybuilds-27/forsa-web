import Link from "next/link";
import { Suspense } from "react";
import { getFilteredPublicJobs, getActiveJobsSeoData } from "@/lib/publicJobsQuery";
import BrowseBySpecialization from "@/components/BrowseBySpecialization";
import { getAreasForGovernorate, slugify } from "@/lib/constants";
import { pageSeo } from "@/lib/seoMetadata";
import JobsFilterBar from "./JobsFilterBar";
import PaginatedJobsList from "./PaginatedJobsList";

// مفاتيح تتبع (حملات وإعلانات وإحالات) مبتغيّرش محتوى الصفحة، فمبتخليهاش noindex: أي مفتاح بيبدأ بـutm_،
// وfbclid وgclid وref. أي مفتاح غير دول (بحث أو فلتر أو حتى مفتاح مش معروف) بيخلي الصفحة noindex.
const IGNORED_TRACKING_PARAM_PREFIX = "utm_";
const IGNORED_TRACKING_PARAMS = new Set(["fbclid", "gclid", "ref"]);

function isTrackingParam(key: string): boolean {
  return key.startsWith(IGNORED_TRACKING_PARAM_PREFIX) || IGNORED_TRACKING_PARAMS.has(key);
}

// canonical دايمًا /jobs من غير query. أي query غير مفاتيح التتبع = noindex,follow: نتايج الفلاتر نسخ
// جزئية من نفس الصفحة، وصفحات المحافظة/التخصص الثابتة هي اللي بتتفهرس.
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return pageSeo({
    title: "وظايف شغل في مصر - تصفح كل الوظائف المتاحة | الشغل",
    description: "دوّر على وظيفتك الجاية من هنا - وظايف شغل جديدة يوميًا في كل تخصصات ومحافظات مصر، على موقع الشغل المجاني بالكامل.",
    path: "/jobs",
    noindex: Object.keys(params).some((key) => !isTrackingParam(key)),
  });
}

// الصفحة دي مالهاش أي dynamic segment، فـNext.js كان بيعملها static prerender وقت الـbuild
// ويسيبها في كاش (زي ما لقينا في companies/page.tsx) — يعني وظيفة جديدة منشورة معتفضلش
// ظاهرة هنا لحد أول deploy جديد حتى لو باقي صفحات SEO (محافظة/تخصص) بتجيبها لايف صح.
// force-dynamic بيضمن قراءة فريش من Firestore في كل طلب.
export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ q?: string; governorate?: string; jobType?: string; specialization?: string; city?: string }>;
};

// نفس ستايل فقرة مقدمة صفحات المحافظة (jobs/[id]/page.tsx)
const listingIntroStyle: React.CSSProperties = { color: "#37414F", fontSize: 15.5, lineHeight: 1.9, maxWidth: 760, margin: "-8px 0 24px" };

export default async function JobsListPage({ searchParams }: Props) {
  const { q, governorate, jobType, specialization, city } = await searchParams;
  const hasFilters = !!(q || governorate || jobType || specialization || city);

  const [jobs, seoData] = await Promise.all([
    getFilteredPublicJobs({ q, governorate, jobType, specialization, city }),
    getActiveJobsSeoData(),
  ]);
  // بنعرض شيبس المناطق بس لو فيه محافظة متفلترة فعليًا (السيرش بارام)، ومعندهاش مناطق
  // معرّفة في SEO_AREAS بيرجع array فاضية فالقسم بيختفي تلقائيًا — نفس منطق jobs/[id]/page.tsx.
  const areasForGovernorate = governorate ? getAreasForGovernorate(governorate) : [];

  return (
    <div dir="rtl" style={{ maxWidth: 800, margin: "0 auto", padding: "40px 20px" }}>
      <h1 style={{ fontSize: 26, marginBottom: 20 }}>تصفح الوظائف</h1>
      <p style={listingIntroStyle}>كل الوظايف المتاحة على الشغل في مكان واحد. تقدر تدوّر باسم الوظيفة أو الشركة، أو تفلتر حسب المحافظة والتخصص عشان توصل للأنسب ليك. كل وظيفة فيها الوصف والمتطلبات ومكان الشغل وطريقة التقديم، والتقديم مجاني دايمًا. ولو لقيت وظيفة بتطلب منك فلوس، متدفعش وبلّغنا من صفحة الوظيفة.</p>

      <Suspense fallback={null}>
        <JobsFilterBar />
      </Suspense>

      {jobs.length === 0 && (
        <div style={{ padding: 30, textAlign: "center", color: "#4A5568" }}>
          {hasFilters ? "مفيش وظائف مطابقة، جرب فلتر مختلف" : "مفيش وظائف متاحة دلوقتي — تابعنا قريبًا."}
        </div>
      )}

      <PaginatedJobsList jobs={jobs} />

      {seoData.combos.length > 0 && (
        <div style={{ marginTop: 40, paddingTop: 24, borderTop: "1px solid #DED2B5" }}>
          <h2 style={{ fontSize: 18, marginBottom: 16 }}>تصفح حسب المحافظة والتخصص</h2>
          {/* كل التركيبات اللي فيها وظايف نشطة (مش أشهر 40 بس) — مجمّعة بالتخصص في <details> مقفولة،
              واللينكات موجودة في الـHTML لجوجل حتى وهي مقفولة. نفس seoData المجلوبة فوق، مفيش
              قراءة Firestore زيادة. */}
          <BrowseBySpecialization combos={seoData.combos} linkSpecializationPage />
        </div>
      )}

      {governorate && areasForGovernorate.length > 0 && (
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
  );
}
