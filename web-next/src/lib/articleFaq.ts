// أسئلة FAQPage (schema.org) من نص المقال نفسه (قسم "## أسئلة شائعة")، فالنص في JSON-LD هو نفسه اللي ظاهر في الصفحة.
// السؤال = فقرة كلها **غامق** في سطر لوحدها، والإجابة = الفقرة اللي بعدها على طول (فقرة واحدة، من غير قوايم).
export type FaqItem = { question: string; answer: string };

const plainText = (text: string) => text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1");

export function articleFaq(body: string): FaqItem[] {
  const section = body.replace(/\r\n/g, "\n").split(/^## أسئلة شائعة\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  const paragraphs = section.split(/\n\s*\n/).map((p) => p.trim().replace(/\s*\n\s*/g, " ")).filter(Boolean);
  return paragraphs.flatMap((paragraph, i) => {
    const question = paragraph.match(/^\*\*([^*]+)\*\*$/)?.[1];
    const answer = paragraphs[i + 1];
    return question && answer ? [{ question, answer: plainText(answer) }] : [];
  });
}
