// بيانات صفحة /accounting-glossary. المصطلحات نفسها في accounting-glossary.json (aliases = للبحث بس).
import { buildGlossary } from "@/lib/glossary";
import data from "./accounting-glossary.json";

export const accountingGlossary = buildGlossary(data, "content/accounting-glossary.json");
