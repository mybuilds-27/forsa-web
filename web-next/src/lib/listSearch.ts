// تطبيع عربي لبحث القوايم (components/ListSearch.tsx) — بيتطبق على كلام البحث وعلى نص كل عنصر:
// شيل التشكيل والتطويل، أ/إ/آ/ٱ ← ا، ة ← ه، ى ← ي، ؤ ← و، ئ ← ي، الحروف اللاتينية صغيرة، ومسافة واحدة بين الكلمات.
// (أداة أكواد التأمينات ليها تطبيع مختلف خاص بيها في OccupationCodeSearch.tsx.)
export function normalizeListSearch(text: string): string {
  return text
    .replace(/[ً-ٰٟۖ-ۭـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// النص اللي بيتحط في data-search لكل عنصر في القايمة (مطبّع من السيرفر).
export function listSearchText(...parts: (string | undefined)[]): string {
  return normalizeListSearch(parts.filter(Boolean).join(" "));
}
