// بيانات صفحة /hr-glossary. المصطلحات نفسها في hr-glossary.json (aliases = النطق بالحروف العربي، للبحث بس).
import { buildGlossary } from "@/lib/glossary";
import data from "./hr-glossary.json";

export const hrGlossary = buildGlossary(data, "content/hr-glossary.json");
