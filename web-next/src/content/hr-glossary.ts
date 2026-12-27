// بيانات صفحة /hr-glossary. المصطلحات نفسها في hr-glossary.json (aliases = النطق بالحروف العربي، للبحث بس).
// الملف ده بيتستورد من السيرفر بس: الصفحة كلها بتتعرض في الـHTML، والبحث بيقرا من الكروت نفسها.
import data from "./hr-glossary.json";

export type GlossaryTerm = { id: string; category: string; term: string; full: string; ar: string; desc: string; aliases: string };

// TNA → tna، وL&D → l-and-d. الرابط /hr-glossary#tna بيعتمد عليه، فتغيير اسم مصطلح بيغيّر رابطه.
function termId(term: string): string {
  return term
    .toLowerCase()
    .replace(/&/g, "-and-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const glossaryTerms: GlossaryTerm[] = data.terms.map((t) => ({ id: termId(t.term), ...t }));

export const glossaryCategories = Object.entries(data.categories).map(([key, label]) => ({
  key,
  label,
  terms: glossaryTerms.filter((t) => t.category === key),
}));

const ids = new Set<string>();
for (const t of glossaryTerms) {
  if (!t.id || ids.has(t.id)) throw new Error(`مصطلح من غير id أو مكرر في content/hr-glossary.json: ${t.term}`);
  if (!(t.category in data.categories)) throw new Error(`تصنيف مش معروف في content/hr-glossary.json: ${t.term}`);
  ids.add(t.id);
}
