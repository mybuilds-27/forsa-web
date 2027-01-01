import { slugify } from "@/lib/constants";
import { getActiveJobsSeoData, MIN_JOBS_FOR_INDEX_BROAD, MIN_JOBS_FOR_INDEX_NARROW } from "@/lib/publicJobsQuery";
import { articleModifiedDate, articles } from "@/content/articles";
import { hrTemplates, templateModifiedDate } from "@/content/hr-templates";
import { jobDescriptions, MIN_JOB_DESCRIPTIONS_FOR_INDEX } from "@/content/job-descriptions";

// ملف الـsitemap ده مالهوش أي dynamic segment، فـNext.js كان بيعمله static prerender
// وقت الـbuild ويسيبه في كاش (زي ما لقينا في companies/page.tsx وjobs/page.tsx) — يعني
// وظيفة جديدة منشورة معتضافش لملف الـsitemap لحد أول deploy جديد. force-dynamic بيضمن
// توليد الـsitemap فريش من Firestore في كل طلب.
export const dynamic = "force-dynamic";

export default async function sitemap() {
  const baseUrl = "https://www.elshoghl.com";

  const staticPages = [
    { url: baseUrl, lastModified: new Date() },
    { url: `${baseUrl}/jobs`, lastModified: new Date() },
    { url: `${baseUrl}/about`, lastModified: new Date() },
    { url: `${baseUrl}/privacy`, lastModified: new Date() },
    { url: `${baseUrl}/terms`, lastModified: new Date() },
    { url: `${baseUrl}/contact`, lastModified: new Date() },
    // أحدث تاريخ نشر/تعديل بين المقالات (مش وقت توليد الـsitemap)
    { url: `${baseUrl}/articles`, lastModified: articles.length ? new Date(articles.map(articleModifiedDate).sort().reverse()[0]) : new Date() },
    // أحدث تاريخ نشر/تعديل بين النماذج
    { url: `${baseUrl}/hr-templates`, lastModified: hrTemplates.length ? new Date(hrTemplates.map(templateModifiedDate).sort().reverse()[0]) : new Date() },
    { url: `${baseUrl}/tools/salary-calculator`, lastModified: new Date() },
    { url: `${baseUrl}/tools/leave-balance-calculator`, lastModified: new Date() },
    { url: `${baseUrl}/tools/vat-withholding-calculator`, lastModified: new Date() },
    { url: `${baseUrl}/tools/insurance-occupation-codes`, lastModified: new Date() },
    { url: `${baseUrl}/hr-glossary`, lastModified: new Date() },
    { url: `${baseUrl}/accounting-glossary`, lastModified: new Date() },
    { url: `${baseUrl}/faq`, lastModified: new Date() },
    { url: `${baseUrl}/why-free`, lastModified: new Date() },
    { url: `${baseUrl}/pricing`, lastModified: new Date() },
  ];

  const articlePages = articles.map((a) => ({
    url: `${baseUrl}/articles/${a.slug}`,
    lastModified: new Date(articleModifiedDate(a)),
  }));

  const templatePages = hrTemplates.map((t) => ({
    url: `${baseUrl}/hr-templates/${t.slug}`,
    lastModified: new Date(templateModifiedDate(t)),
  }));

  // صفحات الأوصاف الوظيفية دايمًا، وصفحة القايمة /job-descriptions بس لما يبقى فيه MIN_JOB_DESCRIPTIONS_FOR_INDEX وصف أو أكتر
  // (قبل كده عليها noindex,follow — app/job-descriptions/page.tsx)
  const jobDescriptionPages = [
    ...(jobDescriptions.length >= MIN_JOB_DESCRIPTIONS_FOR_INDEX
      ? [{ url: `${baseUrl}/job-descriptions`, lastModified: new Date(jobDescriptions.map(templateModifiedDate).sort().reverse()[0]) }]
      : []),
    ...jobDescriptions.map((d) => ({
      url: `${baseUrl}/job-descriptions/${d.slug}`,
      lastModified: new Date(templateModifiedDate(d)),
    })),
  ];

  let jobPages: { url: string; lastModified: Date }[] = [];
  let governoratePages: { url: string; lastModified: Date }[] = [];
  let specializationPages: { url: string; lastModified: Date }[] = [];
  let comboPages: { url: string; lastModified: Date }[] = [];
  try {
    const { indexableJobIds, governorates, specializations, combos, governorateCounts, specializationCounts } =
      await getActiveJobsSeoData();

    // الوظايف اللي وصفها قصير (noindex في صفحتها) مش في الـsitemap
    jobPages = indexableJobIds.map((id) => ({
      url: `${baseUrl}/jobs/${id}`,
      lastModified: new Date(),
    }));

    governoratePages = governorates
      .filter((g) => (governorateCounts[g] || 0) >= MIN_JOBS_FOR_INDEX_BROAD)
      .map((g) => ({
        url: `${baseUrl}/jobs/${slugify(g)}`,
        lastModified: new Date(),
      }));

    specializationPages = specializations
      .filter((s) => (specializationCounts[s] || 0) >= MIN_JOBS_FOR_INDEX_BROAD)
      .map((s) => ({
        url: `${baseUrl}/jobs/specialization/${slugify(s)}`,
        lastModified: new Date(),
      }));

    comboPages = combos
      .filter((c) => c.count >= MIN_JOBS_FOR_INDEX_NARROW)
      .map((c) => ({
        url: `${baseUrl}/jobs/${slugify(c.governorate)}/${slugify(c.specialization)}`,
        lastModified: new Date(),
      }));
  } catch (err) {
    console.error("Sitemap job fetch failed", err);
  }

  return [...staticPages, ...articlePages, ...templatePages, ...jobDescriptionPages, ...jobPages, ...governoratePages, ...specializationPages, ...comboPages];
}
