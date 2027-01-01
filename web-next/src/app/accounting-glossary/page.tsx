import type { Metadata } from "next";
import Link from "next/link";
import { accountingGlossary } from "@/content/accounting-glossary";
import { slugify } from "@/lib/constants";
import GlossaryPage, { glossaryMetadata } from "@/components/glossary/GlossaryPage";

const PATH = "/accounting-glossary";
const DESCRIPTION =
  "أهم مصطلحات المحاسبة بالإنجليزي ومعناها بالعربي وشرح بسيط لكل مصطلح: القيود والقوائم المالية والتكاليف والضرايب في مصر والمراجعة والخزينة، مع بحث سريع.";

export const metadata: Metadata = glossaryMetadata({
  path: PATH,
  title: "قاموس المصطلحات المحاسبية إنجليزي عربي (Debit وCredit وTrial Balance وغيرها)",
  description: DESCRIPTION,
});

const linkStyle: React.CSSProperties = { color: "#14213D", fontWeight: 700 };

export default function AccountingGlossaryPage() {
  return (
    <GlossaryPage
      glossary={accountingGlossary}
      path={PATH}
      heading="قاموس المصطلحات المحاسبية: إنجليزي وعربي"
      description={DESCRIPTION}
      breadcrumb="قاموس المصطلحات المحاسبية"
      intro="المصطلحات اللي بتقابلها كل يوم في شغل الحسابات، بالإنجليزي ومعناها بالعربي وشرح بسيط. اكتب المصطلح بالإنجليزي أو بالعربي أو حتى بالنطق المصري في البحث."
      introNote={
        <>
          شوف كمان <Link href={`/jobs/specialization/${slugify("محاسبة")}`} style={linkStyle}>وظايف المحاسبة على الموقع</Link> و
          <Link href="/job-descriptions" style={linkStyle}>نماذج الوصف الوظيفي للمحاسبين</Link>. ولو بتحسب ضريبة
          فاتورة، استخدم <Link href="/tools/vat-withholding-calculator" style={linkStyle}>حاسبة القيمة المضافة والخصم</Link>.
        </>
      }
      searchPlaceholder="مثلًا: Trial Balance أو ميزان مراجعة"
      searchEvent="accounting_glossary_search"
      ctaSlug="accounting-glossary"
    />
  );
}
