// تجميع كروت الشركات (كارت لكل حساب) حسب الشركة المرتبطة. منطق بس من غير Firestore، والاختبار:
// web-next/scripts/test-company-grouping.mjs. القراءات في companiesQuery.ts.
export type CompanyCard = {
  employerId: string;
  companyName: string;
  count: number;
  logoURL?: string | null;
  // بالميلي ثانية — أحدث createdAt بين كل الوظائف النشطة للشركة دي. مستخدمة بس في ترتيب
  // الصفحة الرئيسية (شوف getCompanies)، مش في ترتيب aggregateCompanies نفسها ولا /companies.
  lastPostedAt?: number;
};

// uid ← companyKey (الحساب الرئيسي). حساب مش موجود هنا = شركة لوحده
export type CompanyKeys = ReadonlyMap<string, string>;

// حساب عنده وظيفة معلنة واحدة على الأقل (isPublicCompanyJob)، وcount = عددها. حساب مخفي الاسم مبيدخلش هنا خالص.
type PublicAccount = { employerId: string; count: number };

function groupByKey(cards: CompanyCard[], keys: CompanyKeys): Map<string, CompanyCard[]> {
  const groups = new Map<string, CompanyCard[]>();
  for (const card of cards) {
    const key = keys.get(card.employerId) ?? card.employerId;
    const group = groups.get(key);
    if (group) group.push(card);
    else groups.set(key, [card]);
  }
  return groups;
}

// الحسابات المرشحة لتمثيل الشركة: الرئيسي لو عنده وظايف معلنة، وإلا أصحاب أكبر عدد وظايف معلنة
function candidates<T extends PublicAccount>(key: string, group: T[]): T[] {
  const primary = group.find((a) => a.employerId === key);
  if (primary) return [primary];
  const max = Math.max(...group.map((a) => a.count));
  return group.filter((a) => a.count === max);
}

// الحسابات المتعادلة اللي محتاجين تاريخ إنشائها عشان نختار الأقدم (فاضية لو مفيش تعادل)
export function tiedAccounts(key: string, group: PublicAccount[]): string[] {
  const tied = candidates(key, group);
  return tied.length > 1 ? tied.map((a) => a.employerId) : [];
}

// الحساب اللي الشركة بتظهر باسمه ولوجوهه وصفحته — دايمًا حساب مظهّر اسمه بنفسه. التعادل: الحساب الأقدم (من غير تاريخ = آخر واحد).
export function pickRepresentative<T extends PublicAccount>(key: string, group: T[], createdAtMs: ReadonlyMap<string, number>): T {
  const age = (a: T) => createdAtMs.get(a.employerId) ?? Number.MAX_SAFE_INTEGER;
  return candidates(key, group).reduce((a, b) => (age(b) < age(a) || (age(b) === age(a) && b.employerId < a.employerId) ? b : a));
}

export function allTiedAccounts(cards: CompanyCard[], keys: CompanyKeys): string[] {
  return [...groupByKey(cards, keys)].flatMap(([key, group]) => tiedAccounts(key, group));
}

// كارت واحد لكل شركة: الحساب الممثل ليها، ومجموع الوظايف المعلنة، وأحدث تاريخ نشر. الترتيب بالعدد زي ما كان.
export function mergeLinkedCompanies(cards: CompanyCard[], keys: CompanyKeys, createdAtMs: ReadonlyMap<string, number>): CompanyCard[] {
  return [...groupByKey(cards, keys)]
    .map(([key, group]) => ({
      ...pickRepresentative(key, group, createdAtMs),
      count: group.reduce((sum, c) => sum + c.count, 0),
      lastPostedAt: Math.max(...group.map((c) => c.lastPostedAt || 0)),
    }))
    .sort((a, b) => b.count - a.count);
}
