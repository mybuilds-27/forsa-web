import { normalizeListSearch } from "@/lib/listSearch";

// منطق بحث القواميس (components/glossary/GlossarySearch.tsx)، لوحده من غير DOM عشان يتختبر (scripts/test-glossary-search.mjs).
// names = المصطلح والاسم الكامل والترجمة والـaliases، وfields = names والشرح، وكلهم بعد compactGlossaryText.
export type GlossaryEntryText = { names: string[]; fields: string[] };

// تطبيع القوايم العربي، وكمان من غير مسافات ولا رموز (L&D = ld)
export function compactGlossaryText(text: string): string {
  return normalizeListSearch(text)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^a-z0-9\u0621-\u064a]/g, "");
}

// بترجّع لكل مصطلح: ظاهر ولا لأ، ومطابق بالظبط ولا لأ (المطابق بالظبط بيتعرض الأول).
export function matchGlossary(entries: GlossaryEntryText[], query: string): { matches: boolean; exact: boolean }[] {
  const whole = compactGlossaryText(query);
  const words = query.split(/\s+/).map(compactGlossaryText).filter(Boolean);
  // آخر محاولة: من غير "ال" و"و" في أول الكلمة، عشان "خصم واضافة" تلاقي "الخصم والإضافة"
  const stems = words.map((w) => w.replace(/^(?:وال|ال|و)(?=.{3})/, ""));
  const hasAll = (parts: string[]) => entries.map((e) => parts.every((p) => e.fields.some((f) => f.includes(p))));
  // الجملة كلها الأول. كل كلمة لوحدها بس لو الجملة مش موجودة في أي كارت، عشان "سي في" ميجيبش كل كارت فيه "في".
  let found = hasAll([whole]);
  if (!found.includes(true)) found = hasAll(words);
  if (!found.includes(true)) found = hasAll(stems);
  return entries.map((e, i) => ({ matches: found[i], exact: found[i] && e.names.includes(whole) }));
}
