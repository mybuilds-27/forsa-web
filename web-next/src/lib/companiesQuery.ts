import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "./firebase";
import { isPublicCompanyJob } from "./companyVisibility";
import { allTiedAccounts, mergeLinkedCompanies, pickRepresentative, tiedAccounts, type CompanyCard, type CompanyKeys } from "./companyGrouping";

export type { CompanyCard };

// company_public/{uid} = { companyKey }: الحسابات اللي الأدمن ربطها كشركة واحدة (بيكتبها السيرفر بس، functions/companyAdmin.js).
// المجموعة فيها الحسابات المرتبطة بس، فقراءتها كلها أرخص من قراءة لكل شركة. لو القراءة فشلت، كل حساب بيظهر لوحده زي الأول.
async function getCompanyKeys(): Promise<CompanyKeys> {
  try {
    const snap = await getDocs(collection(db, "company_public"));
    return new Map(snap.docs.map((d) => [d.id, d.data().companyKey] as [string, unknown]).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
  } catch (err) {
    console.error("Failed to load company_public", err);
    return new Map();
  }
}

// الشركة المرتبطة اللي فيها الحساب ده وكل حساباتها، أو الحساب لوحده لو مش مرتبط
export async function getLinkedAccounts(employerId: string): Promise<{ companyKey: string; accountIds: string[] }> {
  try {
    const own = await getDoc(doc(db, "company_public", employerId));
    const companyKey = own.exists() ? own.data().companyKey : null;
    if (typeof companyKey === "string" && companyKey) {
      const snap = await getDocs(query(collection(db, "company_public"), where("companyKey", "==", companyKey)));
      return { companyKey, accountIds: [...new Set([employerId, ...snap.docs.map((d) => d.id)])] };
    }
  } catch (err) {
    console.error("Failed to load company_public", err);
  }
  return { companyKey: employerId, accountIds: [employerId] };
}

// تاريخ إنشاء الحسابات المتعادلة في عدد الوظايف بس (نادر) — شوف pickRepresentative
async function getCreatedAt(employerIds: string[]): Promise<Map<string, number>> {
  const createdAtMs = new Map<string, number>();
  await Promise.all(
    employerIds.map(async (id) => {
      try {
        const createdAt = (await getDoc(doc(db, "employers", id))).data()?.createdAt;
        if (createdAt?.toMillis) createdAtMs.set(id, createdAt.toMillis());
      } catch (err) {
        console.error(`Failed to load employer ${id}`, err);
      }
    })
  );
  return createdAtMs;
}

// الحساب اللي كارت الشركة بيفتح صفحته (نفس اختيار الكارت بالظبط). accounts = الحسابات اللي عندها وظايف معلنة بس
export async function getRepresentativeId(companyKey: string, accounts: { employerId: string; count: number }[]): Promise<string> {
  return pickRepresentative(companyKey, accounts, await getCreatedAt(tiedAccounts(companyKey, accounts))).employerId;
}

// تجميع job_posts النشطة (showCompanyName==true) حسب الشركة (الحسابات المرتبطة = شركة واحدة) — بيرجع بيانات
// الشركة الأساسية بس (اسم + عدد وظايف)، من غير أي قراءة للوجو. مستخدمة كأساس لكل من
// getCompanies (بتضيف اللوجوهات لكل النتيجة) وgetCompaniesWithoutLogos (خفيفة، من غير لوجو).
async function aggregateCompanies(): Promise<CompanyCard[]> {
  const q = query(
    collection(db, "job_posts"),
    where("isActive", "==", true),
    where("showCompanyName", "==", true)
  );
  const [snap, companyKeys] = await Promise.all([getDocs(q), getCompanyKeys()]);
  const now = Date.now();
  const activeJobs = snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .filter((p) => isPublicCompanyJob(p, now));

  const byEmployer = new Map<string, CompanyCard>();
  for (const job of activeJobs) {
    const jobCreatedAtMs = job.createdAt?.toMillis ? job.createdAt.toMillis() : 0;
    const existing = byEmployer.get(job.employerId);
    if (existing) {
      existing.count += 1;
      if (jobCreatedAtMs > (existing.lastPostedAt || 0)) existing.lastPostedAt = jobCreatedAtMs;
    } else {
      byEmployer.set(job.employerId, {
        employerId: job.employerId,
        companyName: job.companyName || "شركة",
        count: 1,
        lastPostedAt: jobCreatedAtMs,
      });
    }
  }

  const cards = Array.from(byEmployer.values());
  return mergeLinkedCompanies(cards, companyKeys, await getCreatedAt(allTiedAccounts(cards, companyKeys)));
}

// نفس منطق getCompanies اللي كان في companies/page.tsx بالظبط — مستخرجة هنا عشان
// تتستخدم كمان في الصفحة الرئيسية من غير تكرار الكود. بتجيب لوجو كل شركة في النتيجة
// (مناسبة لقوائم صغيرة زي أول 12 شركة في الصفحة الرئيسية — مش لقايمة /companies الكاملة
// اللي ممكن توصل لمئات الشركات، دي بتستخدم getCompaniesWithoutLogos + getCompanyLogos
// بدل كده عشان تجيب لوجو الدفعة المعروضة بس).
export async function getCompanies(): Promise<CompanyCard[]> {
  const companies = await aggregateCompanies();
  const withLogos = await Promise.all(
    companies.map(async (c) => {
      try {
        const empSnap = await getDoc(doc(db, "employers", c.employerId));
        return { ...c, logoURL: empSnap.exists() ? (empSnap.data() as any).logoURL : null };
      } catch (err) {
        console.error(`Failed to load employer ${c.employerId}`, err);
        return { ...c, logoURL: null };
      }
    })
  );

  // ترتيب خاص بالصفحة الرئيسية بس (aggregateCompanies نفسها فاضلة براحتها بترتيبها القديم
  // بعدد الوظايف، وده اللي /companies لسه بيعتمد عليه عن طريق getCompaniesWithoutLogos):
  // الشركات بلوجو حقيقي مرفوع أولاً، وبعدين تعادل بالأحدث (آخر وظيفة نشطة نشرتها الشركة).
  return withLogos.sort((a, b) => {
    const aHasLogo = a.logoURL ? 1 : 0;
    const bHasLogo = b.logoURL ? 1 : 0;
    if (aHasLogo !== bHasLogo) return bHasLogo - aHasLogo;
    return (b.lastPostedAt || 0) - (a.lastPostedAt || 0);
  });
}

// زي getCompanies بس من غير قراءة اللوجوهات خالص — استعلام job_posts والحسابات المرتبطة بس، مفيش قراءات
// إضافية لكل شركة. مستخدمة في /companies (ممكن يوصل لمئات الشركات) عشان الصفحة تفضل خفيفة
// عند التحميل الأول، وقراءات اللوجو تتأجل للدفعة المعروضة فعليًا بس عن طريق getCompanyLogos.
export async function getCompaniesWithoutLogos(): Promise<CompanyCard[]> {
  return aggregateCompanies();
}

// بتجيب لوجو دفعة IDs محددة بس (مش كل الشركات) — كل employer لوحده بـgetDoc منفصل
// (زي المنطق الأصلي بالظبط)، وفشل واحد فيهم مبيأثرش على الباقي. مستخدمة من CompaniesGrid
// (client component) عند التحميل الأول ومع كل "تحميل المزيد"، عشان القراءات التقيلة دي
// تقتصر على الشركات المعروضة فعليًا على الشاشة بدل كل الشركات دفعة واحدة.
export async function getCompanyLogos(employerIds: string[]): Promise<Record<string, string | null>> {
  const entries = await Promise.all(
    employerIds.map(async (employerId) => {
      try {
        const empSnap = await getDoc(doc(db, "employers", employerId));
        return [employerId, empSnap.exists() ? (empSnap.data() as any).logoURL ?? null : null] as const;
      } catch (err) {
        console.error(`Failed to load employer ${employerId}`, err);
        return [employerId, null] as const;
      }
    })
  );
  return Object.fromEntries(entries);
}

// نفس منطق getCompanies تقريبًا، بس من غير فلتر showCompanyName (يعني بيحسب كمان الشركات
// اللي مخفيين اسمهم في الإعلان)، وبيرجع العدد بس مش قايمة كاملة — مستخدمة في رسالة الشفافية
// "X من إجمالي Y شركة" في الصفحة الرئيسية.
export async function getTotalActiveEmployersCount(): Promise<number> {
  const q = query(collection(db, "job_posts"), where("isActive", "==", true));
  const snap = await getDocs(q);
  const now = Date.now();
  const employerIds = new Set(
    snap.docs
      .map((d) => d.data() as any)
      .filter((p) => !p.expiresAt || p.expiresAt.toMillis() > now)
      .map((p) => p.employerId)
  );
  return employerIds.size;
}
