import { cache } from "react";
import { notFound } from "next/navigation";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import JobListItem from "@/app/jobs/JobListItem";
import CompanyLogo from "@/components/CompanyLogo";
import { isPublicCompanyJob } from "@/lib/companyVisibility";
import { getLinkedAccounts, getRepresentativeId } from "@/lib/companiesQuery";
import { toJobCardData } from "@/lib/jobCardData";
import { NOINDEX_FOLLOW, pageSeo } from "@/lib/seoMetadata";
import { publicCompanyLinks } from "@/lib/companyLinks";
import { ReportCompanyButton } from "@/app/jobs/[id]/ReportJobButton";

// cache() عشان generateMetadata والصفحة يشاركوا نفس القراءتين في نفس الطلب بدل ما كل واحد يقرا لوحده.
const getCompany = cache(async (employerId: string): Promise<any> => {
  const snap = await getDoc(doc(db, "employers", employerId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
});

// نفس شرط ظهور الشركة في /companies والرئيسية (isPublicCompanyJob في lib/companyVisibility.ts): وظيفة نشطة
// غير منتهية وفيها showCompanyName == true. الصفحة بتتفتح بس لو القايمة دي مش فاضية — غير كده
// الشركة يا إما مخفية الاسم يا إما معندهاش وظايف معلنة، فمينفعش اسمها ونبذتها يبانوا لأي حد معاه الرابط.
// حساب من غير وظايف معلنة صفحته 404 حتى لو مرتبط بشركة ليها وظايف (اسمه مخفي). والحساب اللي كارت الشركة المرتبطة بيفتح
// صفحته (getRepresentativeId) بيعرض الوظايف المعلنة لكل حساباتها (نفس عدد الكارت)؛ أي عضو تاني بيعرض وظايفه هو بس.
async function getAccountJobs(employerId: string) {
  const q = query(
    collection(db, "job_posts"),
    where("employerId", "==", employerId),
    where("isActive", "==", true),
    where("showCompanyName", "==", true)
  );
  const snap = await getDocs(q);
  const now = Date.now();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as any)).filter((p) => isPublicCompanyJob(p, now));
}

async function getAccountOrCompanyJobs(employerId: string) {
  const [own, { companyKey, accountIds }] = await Promise.all([getAccountJobs(employerId), getLinkedAccounts(employerId)]);
  if (own.length === 0 || accountIds.length === 1) return own;
  const accounts = await Promise.all(
    accountIds.map(async (id) => ({ employerId: id, jobs: id === employerId ? own : await getAccountJobs(id) }))
  );
  const visible = accounts.filter((a) => a.jobs.length > 0).map((a) => ({ employerId: a.employerId, count: a.jobs.length }));
  if ((await getRepresentativeId(companyKey, visible)) !== employerId) return own;
  return accounts.flatMap((a) => a.jobs);
}

const getCompanyJobs = cache(async (employerId: string) =>
  (await getAccountOrCompanyJobs(employerId))
    .sort((a, b) => Number(!!b.featured) - Number(!!a.featured))
    .map(toJobCardData)
);

async function getPublicCompany(employerId: string) {
  const [company, jobs] = await Promise.all([getCompany(employerId), getCompanyJobs(employerId)]);
  if (!company || company.banned === true || jobs.length === 0) return null;
  return { company, jobs };
}

// company_links/{uid}: المنشور بس (الموقع بعد موافقة الأدمن)، لصاحب الصفحة نفسه حتى لو الوظايف لكذا حساب مرتبط.
// أي فشل في القراءة = صفحة من غير روابط، مش صفحة خطأ.
async function getCompanyLinks(employerId: string) {
  try {
    return publicCompanyLinks((await getDoc(doc(db, "company_links", employerId))).data());
  } catch {
    return [];
  }
}

// industry نص حر من صاحب العمل، وبعضهم بيكتب فيه إعلان كامل بأرقام تليفون. ده تعقيم للعرض العام
// بس — البيانات نفسها متلمسش. أي تسلسل فيه 8 أرقام أو أكتر (إنجليزي أو عربي ٠-٩ أو فارسي ۰-۹)، ممكن
// يبدأ بـ+ وبين كل رقمين فاصل واحد بالكتير (مسافة أو نقطة أو -) زي 010 1234 5678 أو 010.1234.5678،
// بيتبدل بـ"[رقم مخفي]". أرقام مفصولة بكلام (زي "من 2020 إلى 2024") بتتحسب كل واحدة لوحدها.
const INDUSTRY_SHORT_MAX = 60;
const INDUSTRY_DISPLAY_MAX = 160;
const META_DESCRIPTION_MAX = 155;
const DIGIT_RUN = /\+?[0-9٠-٩۰-۹](?:[ \u00A0.-]?[0-9٠-٩۰-۹])*/g;

function maskPhoneNumbers(text: string): string {
  return text.replace(DIGIT_RUN, (run) => ((run.match(/[0-9٠-٩۰-۹]/g) || []).length >= 8 ? "[رقم مخفي]" : run));
}

function industryForDisplay(industry: string): string {
  const masked = maskPhoneNumbers(industry.trim());
  if (industry.trim().length <= INDUSTRY_SHORT_MAX) return masked;
  return masked.length > INDUSTRY_DISPLAY_MAX ? `${masked.slice(0, INDUSTRY_DISPLAY_MAX).trimEnd()}…` : masked;
}

export async function generateMetadata({ params }: { params: Promise<{ employerId: string }> }) {
  const { employerId } = await params;
  const result = await getPublicCompany(employerId);
  if (!result) {
    return { title: "شركة غير متاحة - الشغل", robots: NOINDEX_FOLLOW };
  }
  const { company } = result;
  const industry = typeof company.industry === "string" ? company.industry.trim() : "";
  const description =
    industry && industry.length <= INDUSTRY_SHORT_MAX
      ? maskPhoneNumbers(industry).slice(0, META_DESCRIPTION_MAX)
      : `تصفح كل الوظائف المفتوحة حاليًا لدى ${company.companyName} على موقع الشغل.`;
  // صفحات الشركات محتواها رفيع (قايمة وظايف موجودة أصلًا في صفحاتها): دايمًا noindex,follow مع الاحتفاظ بالـcanonical
  return pageSeo({
    title: `${company.companyName} - وظائف على موقع الشغل`,
    description,
    path: `/companies/${employerId}`,
    noindex: true,
  });
}

export default async function CompanyProfilePage({ params }: { params: Promise<{ employerId: string }> }) {
  const { employerId } = await params;
  const result = await getPublicCompany(employerId);

  if (!result) {
    notFound();
  }

  const { company, jobs } = result;
  const links = await getCompanyLinks(employerId);

  return (
    <div dir="rtl" style={{ maxWidth: 700, margin: "0 auto", padding: "40px 20px" }}>
      <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 20 }}>
        {company.logoURL ? (
          <CompanyLogo src={company.logoURL} alt={company.companyName} width={104} height={72} />
        ) : (
          <div
            style={{
              width: 104,
              height: 72,
              borderRadius: 12,
              background: "#F0EDE3",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
            }}
          >
            🏢
          </div>
        )}
        <div>
          <h1 style={{ fontSize: 24, margin: 0 }}>{company.companyName}</h1>
          {(company.city || company.governorate) && (
            <div style={{ color: "#4A5568", fontSize: 14, marginTop: 4 }}>
              {company.city} - {company.governorate}
            </div>
          )}
        </div>
      </div>

      {typeof company.industry === "string" && company.industry.trim() && (
        <p style={{ color: "#4A5568", lineHeight: 1.8, marginBottom: 24 }}>{industryForDisplay(company.industry)}</p>
      )}

      {links.length > 0 && (
        <nav aria-label="روابط الشركة" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {links.map(({ field, label, url }) => (
            <a
              key={field}
              href={url}
              target="_blank"
              rel="nofollow ugc noopener noreferrer"
              style={{ padding: "10px 14px", border: "1px solid #14213D33", borderRadius: 8, background: "#fff", color: "#14213D", fontSize: 14, fontWeight: 600, textDecoration: "none" }}
            >
              {label}
            </a>
          ))}
        </nav>
      )}

      <div style={{ marginBottom: 24 }}>
        <ReportCompanyButton employerId={employerId} companyName={company.companyName || ""} />
      </div>

      <h2 style={{ fontSize: 18, marginBottom: 16 }}>الوظائف المفتوحة حاليًا ({jobs.length})</h2>

      {jobs.length === 0 && (
        <div style={{ padding: 30, textAlign: "center", color: "#4A5568" }}>
          مفيش وظائف معلنة من الشركة دي دلوقتي.
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {jobs.map((job) => (
          <JobListItem key={job.id} job={job} />
        ))}
      </div>
    </div>
  );
}
