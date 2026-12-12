"use client";

import { useRef, useState, type ReactNode } from "react";
import { normalizeListSearch } from "@/lib/listSearch";

// صندوق بحث فوق قايمة متعرضة من السيرفر (/articles، /hr-templates، /job-descriptions).
// القايمة كلها بتفضل في الـHTML زي ما هي (للـSEO)؛ الفلترة بعد الـhydration بس، بإن العناصر اللي مش مطابقة
// بياخدوا attribute اسمه hidden (ومعاه قاعدة في globals.css عشان الـinline display ميغلبوش).
// - كل عنصر في القايمة عليه data-search="نص مطبّع" (lib/listSearch.ts: listSearchText).
// - لو القايمة مقسّمة أقسام، كل قسم عليه data-search-section، وبيستخبى لو كل عناصره مستخبية.
// - البحث بأكتر من كلمة: لازم كل الكلمات تكون موجودة، بأي ترتيب. مفيش ?q= في الرابط.
type Props = {
  placeholder: string;
  ariaLabel: string;
  emptyText: string;
  children: ReactNode;
};

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
function toArabicDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}

function countLabel(n: number): string {
  if (n === 1) return "نتيجة واحدة";
  if (n === 2) return "نتيجتان";
  if (n >= 3 && n <= 10) return `${toArabicDigits(n)} نتائج`;
  return `${toArabicDigits(n)} نتيجة`;
}

export default function ListSearch({ placeholder, ariaLabel, emptyText, children }: Props) {
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function applyFilter(value: string) {
    setQuery(value);
    const root = listRef.current;
    if (!root) return;
    const words = normalizeListSearch(value).split(" ").filter(Boolean);
    let visible = 0;
    root.querySelectorAll<HTMLElement>("[data-search]").forEach((el) => {
      const text = el.dataset.search || "";
      const match = words.every((w) => text.includes(w));
      el.hidden = !match;
      if (match) visible += 1;
    });
    root.querySelectorAll<HTMLElement>("[data-search-section]").forEach((section) => {
      section.hidden = words.length > 0 && !section.querySelector("[data-search]:not([hidden])");
    });
    setCount(visible);
  }

  const filtering = normalizeListSearch(query).length > 0;

  return (
    <>
      <div style={{ position: "relative", marginBottom: 8 }}>
        <input
          ref={inputRef}
          type="search"
          className="list-search-input"
          value={query}
          onChange={(e) => applyFilter(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoComplete="off"
          style={{
            display: "block",
            width: "100%",
            boxSizing: "border-box",
            fontSize: 16,
            padding: "11px 14px",
            paddingInlineEnd: 44,
            border: "1px solid #14213D33",
            borderRadius: 10,
            background: "#fff",
            color: "#14213D",
            fontFamily: "inherit",
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              applyFilter("");
              inputRef.current?.focus();
            }}
            aria-label="مسح البحث"
            style={{
              position: "absolute",
              insetInlineEnd: 6,
              top: "50%",
              transform: "translateY(-50%)",
              width: 32,
              height: 32,
              border: "none",
              borderRadius: 8,
              background: "transparent",
              color: "#4A5568",
              fontSize: 22,
              lineHeight: 1,
              cursor: "pointer",
            }}
          >
            ×
          </button>
        )}
      </div>
      <div aria-live="polite" style={{ minHeight: 22, marginBottom: 12, fontSize: 13.5, color: "#4A5568" }}>
        {filtering ? (count > 0 ? countLabel(count) : emptyText) : ""}
      </div>
      <div ref={listRef}>{children}</div>
    </>
  );
}
