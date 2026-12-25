import { EDUCATION_LEVEL_LABELS, LANGUAGE_LEVELS, SKILL_LEVELS } from "./constants";
import {
  EDUCATION_LABELS_EN,
  GOVERNORATE_LABELS_EN,
  LANGUAGE_LABELS_EN,
  LANGUAGE_LEVEL_LABELS_EN,
  SKILL_LABELS_EN,
  SKILL_LEVEL_LABELS_EN,
} from "./englishCvLabels";
import { normalizeEntries, normalizeFieldOfStudy } from "./profileFields";

// السيرة الذاتية بالإنجليزي (CVPreviewEnglish.tsx): تحويل بيانات job_seekers للعرض بالإنجليزي. الحقول الاختيارية
// بتتكتب من EnglishCvSection.tsx: fullNameEn وjobTitleEn وsummaryEn وcollegeEn، وجوه كل عنصر في workExperience:
// titleEn وcompanyEn وresponsibilitiesEn. الحقل الفاضي بيتعرض مكانه النص العربي الأصلي.

type Data = Record<string, unknown>;

export type EnglishCvEntry = { name: string; level: string };

export type EnglishCv = {
  fullName: string;
  jobTitle: string;
  yearsOfExperience: string;
  phone: string;
  email: string;
  governorate: string;
  summary: string;
  experience: { title: string; company: string; dates: string; responsibilities: string }[];
  education: string;
  college: string;
  skills: EnglishCvEntry[];
  languages: EnglishCvEntry[];
  // true لو أي نص حر ليه خانة إنجليزي ظهر بالعربي (الخانة الإنجليزي فاضية والأصلي فيه حروف عربي)
  hasArabicFallback: boolean;
};

export function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function workExperienceRows(data: Data): Data[] {
  return Array.isArray(data.workExperience) ? data.workExperience.filter((row) => row && typeof row === "object") : [];
}

function lookup(labels: Record<string, string>, value: string): string {
  return Object.prototype.hasOwnProperty.call(labels, value) ? labels[value] : value;
}

// القيمة المحفوظة مفتاح (زي bachelor): بنجيب نصها العربي وبعدين ترجمته
function lookupKey(arabicLabels: Record<string, string>, labels: Record<string, string>, key: string): string {
  return lookup(labels, lookup(arabicLabels, key));
}

// أرقام عربية (٠-٩) أو فارسية (۰-۹) لـ0-9 — للعرض بس
export function toWesternDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2023-05" (قيمة input type="month") لـ"May 2023". أي شكل تاني (متصفح من غير month picker) زي ما هو بأرقام إنجليزي.
export function englishMonth(value: unknown): string {
  const text = toWesternDigits(str(value));
  const match = /^(\d{4})-(\d{1,2})$/.exec(text);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${month} ${match[1]}` : text;
}

// "الجيزة" لـ"Giza, Egypt". الفاضي أو اللي مالوش ترجمة زي ما هو من غير ", Egypt".
function englishGovernorate(value: unknown): string {
  const governorate = str(value);
  const label = lookup(GOVERNORATE_LABELS_EN, governorate);
  return label === governorate ? governorate : `${label}, Egypt`;
}

function englishYears(value: unknown): string {
  const years = Number(value);
  if (!Number.isFinite(years) || years <= 0) return "";
  return `${years} ${years === 1 ? "year" : "years"} of experience`;
}

export function buildEnglishCv(data: Data): EnglishCv {
  let hasArabicFallback = false;
  const pick = (english: unknown, original: unknown): string => {
    if (str(english)) return str(english);
    const text = str(original);
    if (/[\u0600-\u06FF]/.test(text)) hasArabicFallback = true;
    return text;
  };
  const entries = (raw: unknown, names: Record<string, string>, levels: Record<string, string>, levelsEn: Record<string, string>) =>
    normalizeEntries(raw).map((e) => ({ name: lookup(names, e.name), level: e.level ? lookupKey(levels, levelsEn, e.level) : "" }));

  const cv = {
    fullName: pick(data.fullNameEn, data.fullName),
    jobTitle: pick(data.jobTitleEn, data.jobTitle),
    yearsOfExperience: englishYears(data.yearsOfExperience),
    phone: toWesternDigits(str(data.phone)),
    email: str(data.email),
    governorate: englishGovernorate(data.governorate),
    summary: pick(data.summaryEn, data.bio),
    experience: workExperienceRows(data).map((row) => ({
      title: pick(row.titleEn, row.jobTitle),
      company: pick(row.companyEn, row.company),
      dates: [englishMonth(row.fromDate), row.isCurrent ? "Present" : englishMonth(row.toDate)].filter(Boolean).join(" - "),
      responsibilities: pick(row.responsibilitiesEn, row.responsibilities),
    })),
    education: lookupKey(EDUCATION_LEVEL_LABELS, EDUCATION_LABELS_EN, str(data.educationLevel)),
    college: pick(data.collegeEn, normalizeFieldOfStudy(data.fieldOfStudy)),
    skills: entries(data.skills, SKILL_LABELS_EN, SKILL_LEVELS, SKILL_LEVEL_LABELS_EN),
    languages: entries(data.languages, LANGUAGE_LABELS_EN, LANGUAGE_LEVELS, LANGUAGE_LEVEL_LABELS_EN),
  };
  return { ...cv, hasArabicFallback };
}

export type EnglishExperienceFields = { titleEn: string; companyEn: string; responsibilitiesEn: string };

export type EnglishCvFields = {
  fullNameEn: string;
  jobTitleEn: string;
  summaryEn: string;
  collegeEn: string;
  // بنفس ترتيب workExperienceRows
  experience: EnglishExperienceFields[];
};

export function readEnglishCvFields(data: Data): EnglishCvFields {
  return {
    fullNameEn: str(data.fullNameEn),
    jobTitleEn: str(data.jobTitleEn),
    summaryEn: str(data.summaryEn),
    collegeEn: str(data.collegeEn),
    experience: workExperienceRows(data).map((row) => ({
      titleEn: str(row.titleEn),
      companyEn: str(row.companyEn),
      responsibilitiesEn: str(row.responsibilitiesEn),
    })),
  };
}

// اللي بيتكتب في job_seekers. workExperience بتتبعت بس لو فيها خبرات، وكل خبرة بباقي حقولها العربي زي ما هي (Firestore
// بيستبدل الـarray كلها).
export function englishCvUpdate(data: Data, fields: EnglishCvFields): Data {
  const rows = workExperienceRows(data);
  return {
    fullNameEn: fields.fullNameEn.trim(),
    jobTitleEn: fields.jobTitleEn.trim(),
    summaryEn: fields.summaryEn.trim(),
    collegeEn: normalizeFieldOfStudy(fields.collegeEn),
    ...(rows.length > 0
      ? {
          workExperience: rows.map((row, i) => ({
            ...row,
            titleEn: str(fields.experience[i]?.titleEn),
            companyEn: str(fields.experience[i]?.companyEn),
            responsibilitiesEn: str(fields.experience[i]?.responsibilitiesEn),
          })),
        }
      : {}),
  };
}
