import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import TrackedDownloadLink from "@/components/TrackedDownloadLink";

// Markdown مبسّط لنص المقالات (content/articles) من غير مكتبة خارجية: ## و### عناوين، "- " قايمة
// نقطية، "1. " قايمة مرقّمة، سطر فاضي يفصل الفقرات، **غامق**، و[نص](رابط). كل حاجة بتتحوّل
// لعناصر React مباشرة (مفيش dangerouslySetInnerHTML)، والروابط مسموح فيها "/..." أو http(s) بس.
// الصور: سطر لوحده بالصيغة ![نص بديل](/articles-images/.../اسم.webp|العرض|الارتفاع) — أي سطر
// مش مطابق بالظبط (رابط خارجي، ..، //، alt فاضي، أبعاد ناقصة) بيتعرض نص عادي.
// الجداول: سطور ورا بعض كل سطر فيها بيبدأ ويخلص بـ|، وتاني سطر فاصل (|---|---|، والنقطتين للمحاذاة اختياري).
// أول سطر هو الهيدر. من غير سطر فاصل صحيح السطور بتفضل نص عادي. الخانة بتقبل **غامق** و[نص](رابط)، و\| علامة |
// عادية جوه الخانة (جوه template literal في ملفات content بتتكتب \\|). سطر ": نص" بعد آخر صف على طول = عنوان الجدول (caption).
// الملاحظات: سطر بيبدأ بـ"> " بيتعرض في صندوق صغير.

type Align = "left" | "center" | "right" | undefined;

type Block =
  | { type: "h2" | "h3"; text: string }
  | { type: "p" | "note"; text: string }
  | { type: "ul" | "ol"; items: string[] }
  | { type: "img"; alt: string; src: string; width: number; height: number }
  | { type: "table"; align: Align[]; header: string[]; rows: string[][]; caption?: string };

const IMAGE_LINE = /^!\[([^\]]+)\]\((\/articles-images\/[^)\s|]+\.(?:png|jpg|webp|avif))\|([1-9]\d*)\|([1-9]\d*)\)$/;

function parseImageLine(line: string): Extract<Block, { type: "img" }> | null {
  const match = line.match(IMAGE_LINE);
  if (!match) return null;
  const [, rawAlt, src, width, height] = match;
  const alt = rawAlt.trim();
  if (!alt || src.includes("..") || src.includes("//")) return null;
  return { type: "img", alt, src, width: Number(width), height: Number(height) };
}

const isTableLine = (line: string) => /^\|.*(?<!\\)\|$/.test(line.trim());
const tableCells = (line: string) =>
  line.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|"));

function cellAlign(separator: string): Align {
  const start = separator.startsWith(":");
  const end = separator.endsWith(":");
  return start && end ? "center" : start ? "left" : end ? "right" : undefined;
}

// جدول بيبدأ من السطر start، أو null لو تاني سطر مش فاصل صحيح. بيرمي Error (فالـbuild يقف) لو صف عدد خاناته مختلف عن
// الهيدر. رقم السطر من 1 جوه نص المقال، زي hrTemplateBlocks.ts.
function parseTable(lines: string[], start: number, slug: string): { block: Block; end: number } | null {
  let end = start;
  while (end < lines.length && isTableLine(lines[end])) end++;
  if (end - start < 2) return null;
  const [header, separator, ...rows] = lines.slice(start, end).map(tableCells);
  if (!separator.every((cell) => /^:?-+:?$/.test(cell))) return null;
  [separator, ...rows].forEach((row, i) => {
    if (row.length !== header.length) {
      throw new Error(
        `جدول في "${slug}": السطر ${start + i + 2} فيه ${row.length} خانات، والهيدر (السطر ${start + 1}) فيه ${header.length}`
      );
    }
  });
  const caption = lines[end]?.trim().match(/^:\s+(.+)$/)?.[1];
  return { block: { type: "table", align: separator.map(cellAlign), header, rows, caption }, end: caption ? end + 1 : end };
}

function parseBlocks(markdown: string, slug: string): Block[] {
  const blocks: Block[] = [];
  let open: "p" | "ul" | "ol" | null = null;
  const lines = markdown.split("\n");
  let tableEnd = 0;

  for (const [index, rawLine] of lines.entries()) {
    // سطور جدول اتقرا كله من أول سطر فيه
    if (index < tableEnd) continue;
    const line = rawLine.trim();
    if (!line) {
      open = null;
      continue;
    }

    const table = parseTable(lines, index, slug);
    if (table) {
      blocks.push(table.block);
      tableEnd = table.end;
      open = null;
      continue;
    }

    const heading = line.match(/^(#{2,3})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: heading[1].length === 2 ? "h2" : "h3", text: heading[2] });
      open = null;
      continue;
    }

    const note = line.match(/^>\s+(.+)$/);
    if (note) {
      blocks.push({ type: "note", text: note[1] });
      open = null;
      continue;
    }

    const image = parseImageLine(line);
    if (image) {
      blocks.push(image);
      open = null;
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    const item = bullet ?? numbered;
    const last = blocks[blocks.length - 1];
    if (item) {
      const listType = bullet ? "ul" : "ol";
      if (open === listType && last && (last.type === "ul" || last.type === "ol")) {
        last.items.push(item[1]);
      } else {
        blocks.push({ type: listType, items: [item[1]] });
      }
      open = listType;
      continue;
    }

    if (open === "p" && last && last.type === "p") {
      last.text += ` ${line}`;
    } else {
      blocks.push({ type: "p", text: line });
    }
    open = "p";
  }

  return blocks;
}

// أول بديل بيلقط أي ![...](...) مرفوض (مش سطر صورة صالح) عشان يفضل نص عادي وميتحولش لرابط.
const INLINE_PATTERN = /(!\[[^\]]*\]\([^)]*\)|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/;

const inlineLinkStyle: CSSProperties = { color: "#14213D", fontWeight: 700, textDecoration: "underline" };

// لينك لملف Excel في public/tools: <a download> عادي من السيرفر (بيشتغل من غير JS)، والعدّ في file_downloads/{fileId}
// عند الضغط من TrackedDownloadLink نفسه (نفس fileIdFromHref ونفس العداد اللي في /hr-templates وصفحة حاسبة المرتب).
const TOOL_FILE_HREF = /^\/tools\/[a-z0-9-]+\.xlsx$/;

function renderInline(text: string): ReactNode[] {
  return text
    .split(INLINE_PATTERN)
    .filter(Boolean)
    .map((part, i) => {
      if (part.startsWith("![")) return part;

      const bold = part.match(/^\*\*([^*]+)\*\*$/);
      if (bold) return <strong key={i}>{bold[1]}</strong>;

      const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link) {
        const [, label, href] = link;
        if (TOOL_FILE_HREF.test(href)) {
          return (
            <TrackedDownloadLink key={i} href={href} style={inlineLinkStyle}>
              {label}
            </TrackedDownloadLink>
          );
        }
        if (href.startsWith("/")) {
          return (
            <Link key={i} href={href} style={inlineLinkStyle}>
              {label}
            </Link>
          );
        }
        if (/^https?:\/\//.test(href)) {
          return (
            <a key={i} href={href} target="_blank" rel="noopener noreferrer" style={inlineLinkStyle}>
              {label}
            </a>
          );
        }
      }
      return part;
    });
}

const bodyColor = "#2D3748";
const h2Style: CSSProperties = { fontSize: 22, fontWeight: 800, color: "#14213D", margin: "32px 0 12px", lineHeight: 1.5 };
const h3Style: CSSProperties = { fontSize: 18, fontWeight: 700, color: "#14213D", margin: "24px 0 10px", lineHeight: 1.5 };
const pStyle: CSSProperties = { fontSize: 16.5, color: bodyColor, lineHeight: 2, margin: "0 0 16px" };
const noteStyle: CSSProperties = {
  fontSize: 14.5,
  color: bodyColor,
  lineHeight: 1.8,
  margin: "0 0 16px",
  padding: "8px 14px",
  background: "#14213D0A",
  border: "1px solid #14213D26",
  borderRadius: 8,
};
// Tailwind preflight بيشيل علامات القوايم (list-style: none) من كل ul/ol، فلازم نرجّعها هنا صراحة.
// paddingInlineStart بدل left/right عشان العلامة تفضل على اليمين في RTL ومتداخلش مع النص.
const listStyle: CSSProperties = { fontSize: 16.5, color: bodyColor, lineHeight: 2, margin: "0 0 16px", paddingInlineStart: "1.5em" };
const ulStyle: CSSProperties = { ...listStyle, listStyleType: "disc" };
const olStyle: CSSProperties = { ...listStyle, listStyleType: "decimal" };
const figureStyle: CSSProperties = { margin: "8px 0 20px" };
// الجدول العريض بيتسحب بالعرض جوه الـdiv على الموبايل. width: 0 مع minWidth: 100% عشان عرض الجدول ميمطّش الصفحة نفسها
// (زي HrTemplateBlocksView.tsx)
const tableWrapStyle: CSSProperties = { overflowX: "auto", width: 0, minWidth: "100%", margin: "8px 0 20px" };
const tableStyle: CSSProperties = { width: "100%", borderCollapse: "collapse", fontSize: 15.5, color: bodyColor, lineHeight: 1.7 };
const cellStyle: CSSProperties = { border: "1px solid #14213D26", padding: "8px 10px", textAlign: "start", verticalAlign: "top" };
const captionStyle: CSSProperties = { captionSide: "top", textAlign: "start", fontSize: 14, fontWeight: 700, color: "#4A5568", paddingBottom: 8 };
const headCellStyle: CSSProperties = { ...cellStyle, background: "#14213D12", color: "#14213D", fontWeight: 700 };

// slug للرسالة بس لو فيه جدول غلط
export default function ArticleBody({ markdown, slug = "" }: { markdown: string; slug?: string }) {
  return (
    <div>
      {parseBlocks(markdown, slug).map((block, i) => {
        switch (block.type) {
          case "h2":
            return <h2 key={i} style={h2Style}>{renderInline(block.text)}</h2>;
          case "h3":
            return <h3 key={i} style={h3Style}>{renderInline(block.text)}</h3>;
          case "p":
            return <p key={i} style={pStyle}>{renderInline(block.text)}</p>;
          case "note":
            return <p key={i} style={noteStyle}>{renderInline(block.text)}</p>;
          case "ul":
            return (
              <ul key={i} style={ulStyle}>
                {block.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} style={olStyle}>
                {block.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
              </ol>
            );
          case "img":
            // width 100% وheight auto عشان تصغر مع الموبايل، وmaxWidth = عرضها الأصلي عشان
            // متتمطش على الشاشات العريضة. next/image بيعمل lazy loading افتراضيًا.
            return (
              <figure key={i} style={figureStyle}>
                <Image
                  src={block.src}
                  alt={block.alt}
                  width={block.width}
                  height={block.height}
                  loading="lazy"
                  sizes="(max-width: 720px) 100vw, 680px"
                  style={{ display: "block", width: "100%", height: "auto", maxWidth: block.width, margin: "0 auto", borderRadius: 8 }}
                />
              </figure>
            );
          case "table":
            return (
              <div key={i} style={tableWrapStyle}>
                <table dir="rtl" style={tableStyle}>
                  {block.caption && <caption style={captionStyle}>{renderInline(block.caption)}</caption>}
                  <thead>
                    <tr>
                      {block.header.map((cell, j) => (
                        <th key={j} scope="col" style={{ ...headCellStyle, textAlign: block.align[j] ?? "start" }}>{renderInline(cell)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, j) => (
                          <td key={j} style={{ ...cellStyle, textAlign: block.align[j] ?? "start" }}>{renderInline(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
