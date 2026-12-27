"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { normalizeListSearch } from "@/lib/listSearch";
import { trackHrGlossarySearch } from "@/lib/analyticsEvents";

// بحث وتصنيفات /hr-glossary فوق كروت معروضة من السيرفر: كل الكروت بتفضل في الـHTML، والفلترة بتخفي وتظهر بس (hidden).
// نص البحث بيتقرا من الكروت نفسها أول مرة (مش props) عشان المصطلحات متتبعتش للمتصفح مرة تانية.
// زي components/ListSearch.tsx، بس البحث هنا بيتجاهل المسافات والرموز (L&D = ld)، ومعاه تصنيفات ونسخ رابط.
type Props = { total: number; categories: { key: string; label: string }[]; children: ReactNode };
type Entry = { card: HTMLElement; section: HTMLElement; fields: string[]; names: string[] };

const MIN_TRACKED_CHARS = 2;

function compact(text: string): string {
  return normalizeListSearch(text)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^a-z0-9\u0621-\u064a]/g, "");
}

function countLabel(n: number): string {
  if (n === 1) return "مصطلح واحد";
  if (n === 2) return "مصطلحين";
  return `${n} ${n >= 3 && n <= 10 ? "مصطلحات" : "مصطلح"}`;
}

function buildIndex(root: HTMLElement): Entry[] {
  return [...root.querySelectorAll<HTMLElement>(".glossary-card")].map((card) => {
    const read = (selector: string) => compact(card.querySelector(selector)?.textContent || "");
    const names = [read("h3"), read(".glossary-full"), read("strong"), compact(card.dataset.alias || "")].filter(Boolean);
    return { card, section: card.closest<HTMLElement>(".glossary-section")!, names, fields: [...names, read("p")] };
  });
}

export default function GlossarySearch({ total, categories, children }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [count, setCount] = useState(total);
  const [copied, setCopied] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const indexRef = useRef<Entry[] | null>(null);

  function apply(nextQuery: string, nextCategory: string) {
    setQuery(nextQuery);
    setCategory(nextCategory);
    const list = listRef.current;
    if (!list) return;
    const index = (indexRef.current ??= buildIndex(list));
    const whole = compact(nextQuery);
    const words = nextQuery.split(/\s+/).map(compact).filter(Boolean);
    // الجملة كلها الأول. كل كلمة لوحدها بس لو الجملة مش موجودة في أي كارت، عشان "سي في" ميجيبش كل كارت فيه "في".
    const phraseFound = index.some((e) => e.fields.some((f) => f.includes(whole)));
    const visibleSections = new Set<HTMLElement>();
    const exactSections = new Set<HTMLElement>();
    let visible = 0;
    for (const { card, section, fields, names } of index) {
      const inCategory = !nextCategory || section.dataset.category === nextCategory;
      const matches = phraseFound ? fields.some((f) => f.includes(whole)) : words.every((w) => fields.some((f) => f.includes(w)));
      const show = inCategory && matches;
      // المطابق بالظبط بيظهر الأول (ER مثلًا قبل كل الكلمات اللي فيها er)
      const exact = show && names.includes(whole);
      card.hidden = !show;
      card.style.order = exact ? "-1" : "";
      if (show) {
        visible += 1;
        visibleSections.add(section);
      }
      if (exact) exactSections.add(section);
    }
    for (const section of new Set(index.map((e) => e.section))) {
      section.hidden = !visibleSections.has(section);
      section.style.order = exactSections.has(section) ? "-1" : "";
    }
    setCount(visible);
    // لو الزائر نازل في القايمة، نرجّعه لأول النتايج بدل ما القايمة تقصر ويلاقي نفسه في آخر الصفحة
    const root = rootRef.current;
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView();
  }

  async function handleListClick(e: React.MouseEvent) {
    const button = (e.target as HTMLElement).closest("button");
    const id = button?.closest(".glossary-card")?.id;
    if (!button || !id) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/hr-glossary#${id}`);
    } catch {
      // المتصفح منع النسخ: الرابط بيظهر في شريط العنوان ويتنسخ من هناك
      window.location.hash = id;
      return;
    }
    button.dataset.copied = "";
    setCopied("الرابط اتنسخ");
    setTimeout(() => {
      delete button.dataset.copied;
      setCopied("");
    }, 2000);
  }

  return (
    <div ref={rootRef}>
      <div className="glossary-search">
        <input
          ref={inputRef}
          type="search"
          className="list-search-input"
          value={query}
          onChange={(e) => {
            apply(e.target.value, category);
            if (compact(e.target.value).length >= MIN_TRACKED_CHARS) trackHrGlossarySearch();
          }}
          placeholder="مثلًا: KPI أو اونبوردنج"
          aria-label="ابحث عن مصطلح بالإنجليزي أو بالعربي"
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button
            type="button"
            aria-label="مسح البحث"
            onClick={() => {
              apply("", category);
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>

      <div className="glossary-chips" role="group" aria-label="التصنيفات">
        {[{ key: "", label: "الكل" }, ...categories].map((c) => (
          <button key={c.key} type="button" aria-pressed={category === c.key} onClick={() => apply(query, c.key)}>
            {c.label}
          </button>
        ))}
      </div>

      <div aria-live="polite" style={{ margin: "12px 0", fontSize: 14, color: "#4A5568", lineHeight: 1.8 }}>
        {count > 0 ? (
          countLabel(count)
        ) : (
          <>
            مش لاقيين الكلمة دي. جرّب تكتبها بطريقة تانية، أو{" "}
            <Link href="/contact" style={{ color: "#14213D", fontWeight: 700 }}>ابعتها لنا</Link> علشان نضيفها
          </>
        )}
      </div>
      <span role="status" className="glossary-status">{copied}</span>

      <div ref={listRef} className="glossary-list" onClick={handleListClick}>{children}</div>
    </div>
  );
}
