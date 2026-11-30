"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type OccupationCodesData = {
  source: string;
  groups: Record<string, string>;
  units: Record<string, string>;
  items: { c: string; n: string }[];
};

type Row = { id: number; code: string; name: string; unit: string; nameNorm: string; textNorm: string };

const DATA_URL = "/data/occupation-codes.json";
const PAGE_SIZE = 50;

// تطبيع عربي للمقارنة بس (العرض بالنص الأصلي): الهمزات على الألف، ى، ة، التشكيل، التطويل، ؤ/ئ،
// المسافات الزيادة، و"ال" في أول أي كلمة طولها أكتر من 3 حروف
function normalize(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ؤئ]/g, "ء")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (w.startsWith("ال") && (w.slice(2).match(/[\u0621-\u064A]/g) || []).length >= 3 ? w.slice(2) : w))
    .join(" ");
}

// الكتابة بالأرقام العربية (٢٤١١) زي الإنجليزية
function toLatinDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

// [المكتوب، البديل] بعد التطبيع. النتيجة بترجع للاتنين.
const SYNONYMS: [string, string][] = [
  ["فرد امن", "حارس امن"],
  ["كاشير", "صراف"],
  ["كول سنتر", "مركز اتصال"],
  ["خدمه عملاء", "مركز اتصال"],
  ["شئون عاملين", "شئون افراد"],
  ["موارد بشريه", "شئون افراد"],
  ["سواق", "سائق"],
  ["طباخ", "طاهي"],
];

function queryVariants(query: string): string[] {
  const variants = [query];
  for (const [from, to] of SYNONYMS.map((pair) => pair.map(normalize))) {
    for (const v of [...variants]) {
      const padded = ` ${v} `;
      if (padded.includes(` ${from} `)) variants.push(padded.replace(` ${from} `, ` ${to} `).trim());
    }
  }
  return variants;
}

// ترتيب النتيجة (الأقل أولًا): الاسم نفسه، بيبدأ بالمكتوب، كل الكلمات في الاسم، كل الكلمات في الاسم والتصنيف. -1 = مش مطابقة
function matchRank(row: Row, variant: string): number {
  if (row.nameNorm === variant) return 0;
  if (row.nameNorm.startsWith(variant)) return 1;
  const words = variant.split(" ");
  if (words.every((w) => row.nameNorm.includes(w))) return 2;
  if (words.every((w) => row.textNorm.includes(w))) return 3;
  return -1;
}

function search(rows: Row[], rawQuery: string, group: string): Row[] {
  const inGroup = group ? rows.filter((r) => r.code.startsWith(group)) : rows;
  const query = normalize(toLatinDigits(rawQuery));
  if (!query) return inGroup;
  if (/^\d+$/.test(query)) return inGroup.filter((r) => r.code.startsWith(query));
  const variants = queryVariants(query);
  const matches: { row: Row; rank: number }[] = [];
  for (const row of inGroup) {
    const ranks = variants.map((v) => matchRank(row, v)).filter((r) => r >= 0);
    if (ranks.length > 0) matches.push({ row, rank: Math.min(...ranks) });
  }
  return matches.sort((a, b) => a.rank - b.rank).map((m) => m.row);
}

export default function OccupationCodeSearch() {
  const [data, setData] = useState<{ rows: Row[]; groups: [string, string][] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(DATA_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<OccupationCodesData>;
      })
      .then((json) => {
        if (cancelled) return;
        // id = الترتيب في الملف، لأن فيه كودين متكررين بمهنتين مختلفتين
        const rows = json.items.map(({ c, n }, id) => {
          const unit = json.units[c.slice(0, 4)] || "";
          return { id, code: c, name: n, unit, nameNorm: normalize(n), textNorm: normalize(`${n} ${unit}`) };
        });
        setData({ rows, groups: Object.entries(json.groups) });
      })
      .catch((err) => {
        console.error("[OccupationCodeSearch] فشل تحميل الأكواد", err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const results = useMemo(() => (data ? search(data.rows, query, group) : []), [data, query, group]);
  const shown = results.slice(0, visible);

  async function handleCopy(row: Row) {
    try {
      await navigator.clipboard.writeText(row.code);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = row.code;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedId(row.id);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div data-testid="occupation-search" style={boxStyle}>
      <label htmlFor="occupation-query" style={labelStyle}>ابحث باسم المهنة أو بالكود</label>
      <input
        id="occupation-query"
        type="text"
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setVisible(PAGE_SIZE);
        }}
        style={inputStyle}
      />

      <label htmlFor="occupation-group" style={{ ...labelStyle, marginTop: 14 }}>المجموعة</label>
      <select
        id="occupation-group"
        value={group}
        onChange={(e) => {
          setGroup(e.target.value);
          setVisible(PAGE_SIZE);
        }}
        style={inputStyle}
      >
        <option value="">كل المجموعات</option>
        {data?.groups.map(([id, name]) => (
          <option key={id} value={id}>{name}</option>
        ))}
      </select>

      {failed ? (
        <p role="alert" style={messageStyle}>تعذر تحميل الأكواد، حاول تحديث الصفحة.</p>
      ) : !data ? (
        <p style={messageStyle}>جارٍ تحميل الأكواد...</p>
      ) : !query.trim() && !group ? null : results.length === 0 ? (
        <p role="status" style={messageStyle}>لا توجد نتائج. جرّب كلمة أقصر أو اسمًا آخر للمهنة.</p>
      ) : (
        <>
          <div style={{ overflowX: "auto", width: 0, minWidth: "100%", marginTop: 16 }}>
            <table data-testid="occupation-results" style={tableStyle}>
              <thead>
                <tr>
                  <th style={headCellStyle}>الكود</th>
                  <th style={headCellStyle}>المهنة</th>
                  <th style={headCellStyle}>التصنيف</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td style={{ ...cellStyle, whiteSpace: "nowrap" }}>
                      <span data-code>{r.code}</span>
                      <button type="button" onClick={() => handleCopy(r)} style={copyStyle}>
                        {copiedId === r.id ? "تم النسخ" : "نسخ"}
                      </button>
                    </td>
                    <td style={cellStyle}>{r.name}</td>
                    <td style={cellStyle}>{r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {results.length > visible && (
            <button type="button" onClick={() => setVisible((v) => v + PAGE_SIZE)} style={moreStyle}>
              عرض المزيد
            </button>
          )}
        </>
      )}
    </div>
  );
}

// نفس ستايل صندوق وخانات حاسبة المرتب (tools/salary-calculator/SalaryCalculator.tsx)
const boxStyle: React.CSSProperties = {
  border: "1px solid #14213D22",
  borderRadius: 10,
  padding: 18,
  background: "#fff",
  boxSizing: "border-box",
  width: "100%",
};
const labelStyle: React.CSSProperties = { display: "block", marginBottom: 6, fontSize: 14, fontWeight: 600 };
const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "10px 12px",
  border: "1px solid #ccc",
  borderRadius: 8,
  fontSize: 16,
  fontFamily: "inherit",
  background: "#fff",
};
const messageStyle: React.CSSProperties = { fontSize: 14, color: "#4A5568", lineHeight: 1.8, margin: "16px 0 0" };
const tableStyle: React.CSSProperties = { width: "100%", minWidth: 480, borderCollapse: "collapse", fontSize: 14, color: "#1A202C" };
const cellStyle: React.CSSProperties = { border: "1px solid #14213D33", padding: "6px 8px", textAlign: "right", verticalAlign: "top" };
const headCellStyle: React.CSSProperties = { ...cellStyle, fontWeight: 700, background: "#F3F4F6" };
const copyStyle: React.CSSProperties = {
  marginInlineStart: 8,
  minWidth: 62,
  padding: "2px 8px",
  border: "1px solid #14213D",
  borderRadius: 6,
  background: "#F8F6F0",
  color: "#14213D",
  fontSize: 12,
  fontWeight: 700,
  fontFamily: "inherit",
  cursor: "pointer",
};
const moreStyle: React.CSSProperties = {
  display: "block",
  margin: "16px auto 0",
  padding: "10px 20px",
  border: "1px solid #14213D",
  borderRadius: 8,
  background: "#F8F6F0",
  color: "#14213D",
  fontSize: 14,
  fontWeight: 700,
  fontFamily: "inherit",
  cursor: "pointer",
};
