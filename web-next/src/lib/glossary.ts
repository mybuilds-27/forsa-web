// تجهيز بيانات صفحات القواميس (/hr-glossary و/accounting-glossary) من ملف JSON بنفس الشكل: { categories, terms }.
// بيتستورد من السيرفر بس: الصفحة كلها بتتعرض في الـHTML، والبحث بيقرا من الكروت نفسها.
export type GlossaryTerm = { id: string; category: string; term: string; full: string; ar: string; desc: string; aliases: string };
export type GlossaryCategory = { key: string; label: string; terms: GlossaryTerm[] };
export type Glossary = { terms: GlossaryTerm[]; categories: GlossaryCategory[] };

// TNA → tna، وL&D → l-and-d. الرابط /hr-glossary#tna بيعتمد عليه، فتغيير اسم مصطلح بيغيّر رابطه.
function termId(term: string): string {
  return term
    .toLowerCase()
    .replace(/&/g, "-and-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// file = مسار ملف الـJSON، لرسالة الخطأ بس (الـbuild بيقف لو مصطلح مكرر أو تصنيفه مش معروف)
export function buildGlossary(
  data: { categories: Record<string, string>; terms: Omit<GlossaryTerm, "id">[] },
  file: string
): Glossary {
  const terms = data.terms.map((t) => ({ id: termId(t.term), ...t }));
  const ids = new Set<string>();
  for (const t of terms) {
    if (!t.id || ids.has(t.id)) throw new Error(`مصطلح من غير id أو مكرر في ${file}: ${t.term}`);
    if (!(t.category in data.categories)) throw new Error(`تصنيف مش معروف في ${file}: ${t.term}`);
    ids.add(t.id);
  }
  const categories = Object.entries(data.categories).map(([key, label]) => ({
    key,
    label,
    terms: terms.filter((t) => t.category === key),
  }));
  return { terms, categories };
}
