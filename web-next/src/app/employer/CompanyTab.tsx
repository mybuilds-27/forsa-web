"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection,
  query,
  where,
  getDocs,
  getDoc,
  doc,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import EmployerOnboardingForm from "./EmployerOnboardingForm";
import UpgradeModal, { PremiumFeaturesList } from "./UpgradeModal";
import EmployerReferralSection from "./EmployerReferralSection";
import CompanyVisibilitySection from "./CompanyVisibilitySection";
import CompanyLinksSection from "./CompanyLinksSection";
import { toggleJobActive, deleteJobPost, fetchApplicants, exportApplicantsExcel, jobRenewState, renewJobPost } from "@/lib/jobPostActions";
import { friendlyErrorMessage } from "@/lib/errorMessages";
import { logClientError } from "@/lib/errorLog";
import { calculateMatchPercent } from "@/lib/applicantMatch";
import {
  fetchInvitationStats,
  fetchContactRevealStats,
  buildDailyApplicationCounts,
  InvitationStats,
  ContactRevealStats,
  DailyCount,
} from "@/lib/employerStats";
import { EXPERIENCE_LEVELS } from "@/lib/constants";
import { CONTACT_METHOD_LABELS, contactApplyText } from "@/lib/contactMethodLabels";
import { isContactJob, readPrivateJobContact } from "@/lib/jobContact";
import ShareButton from "@/components/ShareButton";
import ApplicantCard from "@/components/ApplicantCard";
import ContactRevealViewers from "@/components/ContactRevealViewers";
import CompanyLogo from "@/components/CompanyLogo";
import FacebookPostModal from "@/components/FacebookPostModal";
import { fetchContactRevealViewerCount, fetchContactViewsDaily } from "@/lib/contactReveal";
import {
  jobCardContainerStyle,
  tagStyle,
  activePillStyle,
  pausedPillStyle,
  featuredPillStyle,
  applicantBadgeStyle,
  primaryActionStyle,
  ghostActionStyle,
  toolBtnStyle,
  dangerToolBtnStyle,
  JOB_TYPE_LABELS,
} from "@/lib/jobCardStyles";

type JobPost = {
  id: string;
  title: string;
  // مخزّن على مستند الوظيفة نفسه وقت النشر (PostJobTab.tsx) — نسخة وقت النشر، ممكن تختلف عن
  // اسم الشركة الحالي لو اتغيّر بعد كده. FacebookPostModal بيفضّل companyData.companyName
  // (الحي) عليه لما يكون متاح، شوف fbPostJob تحت.
  companyName?: string;
  specialization: string;
  city: string;
  governorate: string;
  jobType: string;
  jobLevel?: string;
  minExperience?: number | null;
  maxExperience?: number | null;
  keywords?: string[];
  screeningQuestions?: { id: string; text: string; type: "text" | "number"; required: boolean }[];
  description?: string;
  isActive?: boolean;
  featured?: boolean;
  featuredByAdmin?: boolean;
  createdAt?: any;
  expiresAt?: any;
  vacancies?: number;
  salaryNegotiable?: boolean;
  salaryFrom?: number;
  salaryTo?: number;
  showSalary?: boolean;
  ageFrom?: number;
  ageTo?: number;
  needsCar?: string;
  requirements?: string;
  hoursPerDay?: number;
  daysOffPerMonth?: number;
  socialInsurance?: string;
  privateHealthInsurance?: string;
  transportationAvailable?: string;
  transportationAreas?: string;
  housingForExpats?: string;
  additionalBenefits?: string;
  showCompanyName?: boolean;
  receiveMethod?: string;
  contactMethod?: string;
  contactValue?: string;
};

function formatDate(ts: any) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("ar-EG");
}

function salaryText(p: JobPost) {
  if (p.showSalary === false) return "غير محدد";
  if (p.salaryNegotiable) return "قابل للتفاوض / حسب الخبرة";
  if (p.salaryFrom && p.salaryTo) return `${p.salaryFrom} - ${p.salaryTo} جنيه`;
  if (p.salaryFrom) return `يبدأ من ${p.salaryFrom} جنيه`;
  return "غير محدد";
}

// عدد الأيام المتبقية في الاشتراك المدفوع — null لو planExpiresAt مش متسجّل خالص (شركات مدفوعة
// قديمة اتفعّلت قبل ما الحقل ده يتضاف، أو الأدمن نسي يحطه وقت التفعيل — شوف نفس الحساب بالظبط
// في premiumExpiryReminders جوه functions/index.js). سالب أو صفر يعني الاشتراك خلص فعليًا وهيترجع
// للباقة المجانية تلقائيًا مع أول تشغيل يومي للـCloud Function دي (مش فورًا).
function planDaysLeft(planExpiresAt: Timestamp | null | undefined): number | null {
  if (!planExpiresAt?.toMillis) return null;
  return Math.ceil((planExpiresAt.toMillis() - Date.now()) / 86400000);
}

// "neutral" للأرقام المطلقة العادية (بيج فاتح، نفس لون الكارت الأصلي). "quota-ok"/"quota-warning"
// لكروت حدود الاستهلاك الشهري بس — بيوضحوا بصريًا إن الرقم ده "استهلاك من حد" مش رقم مطلق
// زي باقي الكروت، بألوان مستعارة من نظام الألوان الموجود بالفعل في jobCardStyles.ts (نفس
// أزرق "interview" وكهرماني "shortlisted"/"featured")، مش ألوان جديدة كليًا.
type StatCardTone = "neutral" | "quota-ok" | "quota-warning";

const STAT_CARD_TONES: Record<StatCardTone, { bg: string; valueColor: string }> = {
  neutral: { bg: "#F8F6F0", valueColor: "#14213D" },
  "quota-ok": { bg: "rgba(43,108,176,0.10)", valueColor: "#1D4E8F" },
  "quota-warning": { bg: "rgba(232,163,61,0.20)", valueColor: "#8A570D" },
};

// ≥80% من الحد الشهري مستهلك = تحذير (كهرماني) — أقل من كده = عادي (أزرق).
function quotaTone(thisMonth: number, monthlyLimit: number): StatCardTone {
  return monthlyLimit > 0 && thisMonth / monthlyLimit >= 0.8 ? "quota-warning" : "quota-ok";
}

function StatCard({ label, value, tone = "neutral" }: { label: string; value: React.ReactNode; tone?: StatCardTone }) {
  const { bg, valueColor } = STAT_CARD_TONES[tone];
  return (
    <div style={{ flex: "1 1 140px", minWidth: 140, background: bg, borderRadius: 8, padding: "12px 14px" }}>
      <div style={{ fontSize: 11.5, color: "#4A5568", marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 19, fontWeight: 800, color: valueColor }}>{value}</div>
    </div>
  );
}

// خط فاصل بسيط بين مجموعات قسم الإحصائيات (نظرة عامة / حدود الاستهلاك / الرسمة البيانية).
function StatsSectionDivider() {
  return <div style={{ borderTop: "1px solid #14213D14", margin: "18px 0" }} />;
}

// رسمة أعمدة بسيطة من غير أي مكتبة خارجية — نفس أسلوب المشروع (مقارنة، مثلًا، بـKeywordsPicker.tsx
// اللي اتعمل combobox من غير مكتبة بدل ما نضيف dependency جديدة لتفصيلة بسيطة زي دي). الأخضر
// (#2F6F4E، نفس لون النجاح/الأزرار الإيجابية المستخدم في الموقع بالفعل) بدل الكحلي الأساسي
// #14213D عمدًا — يميّز القسم البياني بصريًا عن باقي كروت الأرقام في نفس القسم.
// contactViews (اختياري، نفس ترتيب الأيام): لو موجود، كل يوم بيعرض عمودين جنب بعض، التقديمات بالأخضر
// والاطلاع على وسيلة التواصل بالكهرماني (#E8A33D، لون موجود بالفعل في الموقع). من غيره الرسمة زي ما هي.
function ApplicationsBarChart({ data, contactViews }: { data: DailyCount[]; contactViews?: number[] }) {
  if (data.length === 0) return null;
  if (contactViews && contactViews.length === data.length) {
    const maxBoth = Math.max(1, ...data.map((d) => d.count), ...contactViews);
    const bar = (count: number, color: string) => (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
        <div style={{ fontSize: 10.5, color: "#4A5568" }}>{count}</div>
        <div style={{ width: "100%", height: Math.max(4, (count / maxBoth) * 70), background: color, borderRadius: "4px 4px 0 0" }} />
      </div>
    );
    return (
      <div>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11.5, color: "#4A5568", marginBottom: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: "#2F6F4E" }} />
            تقديمات من الموقع
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: "#E8A33D" }} />
            اطّلعوا على وسيلة التواصل
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 110 }}>
          {data.map((d, i) => (
            <div key={d.date} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div style={{ width: "100%", display: "flex", alignItems: "flex-end", gap: 2 }}>
                {bar(d.count, "#2F6F4E")}
                {bar(contactViews[i], "#E8A33D")}
              </div>
              <div style={{ fontSize: 11, color: "#4A5568" }}>{d.label}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 110 }}>
      {data.map((d) => (
        <div key={d.date} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          <div style={{ fontSize: 11, color: "#4A5568" }}>{d.count}</div>
          <div
            style={{
              width: "100%",
              height: Math.max(4, (d.count / max) * 70),
              background: "#2F6F4E",
              borderRadius: "4px 4px 0 0",
            }}
          />
          <div style={{ fontSize: 11, color: "#4A5568" }}>{d.label}</div>
        </div>
      ))}
    </div>
  );
}

type Props = {
  companyData: any;
  onCompanyUpdated: () => void;
  onEditPost: (id: string, data: any) => void;
};

export default function CompanyTab({ companyData, onCompanyUpdated, onEditPost }: Props) {
  const [editing, setEditing] = useState(false);
  const [posts, setPosts] = useState<JobPost[]>([]);
  const [loading, setLoading] = useState(true);
  // فشل استعلام job_posts نفسه — قسم "حالة الظهور" بيعرض "تعذّر التحقق" بدل ما يقول إن الصفحة العامة غير متاحة
  const [postsError, setPostsError] = useState(false);
  const [applicantCounts, setApplicantCounts] = useState<Record<string, number>>({});
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  // عدد اللي شافوا وسيلة التواصل، لوظايف التواصل المباشر بس (job_contact_views). مفتاح ناقص =
  // لسه بيتحمّل أو فشل جلبه — بيتعامل معاه العرض كـ"مش معروف" مش صفر.
  const [contactViewerCounts, setContactViewerCounts] = useState<Record<string, number>>({});
  const [openApplicantsFor, setOpenApplicantsFor] = useState<string | null>(null);
  const [applicants, setApplicants] = useState<any[]>([]);
  const [loadingApplicants, setLoadingApplicants] = useState(false);
  const [applicantsError, setApplicantsError] = useState("");
  const [detailPost, setDetailPost] = useState<JobPost | null>(null);
  // وسيلة التواصل في تفاصيل الوظيفة: من private/contact لو موجودة (متخزنة مع id الوظيفة اللي اتقرت ليها)،
  // وإلا contactValue القديم على المستند العام
  const [detailPrivateContact, setDetailPrivateContact] = useState<{ jobId: string; value: string } | null>(null);
  const detailContactValue =
    (detailPost && detailPrivateContact?.jobId === detailPost.id ? detailPrivateContact.value : "") || detailPost?.contactValue || "";
  const [fbPostJob, setFbPostJob] = useState<JobPost | null>(null);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  // نتيجة آخر تجديد، بتظهر على كارت الوظيفة نفسها
  const [renewNotice, setRenewNotice] = useState<{ postId: string; ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!detailPost || !isContactJob(detailPost)) return;
    let cancelled = false;
    const jobId = detailPost.id;
    readPrivateJobContact(jobId).then((c) => {
      if (!cancelled && c) setDetailPrivateContact({ jobId, value: c.contactValue });
    });
    return () => {
      cancelled = true;
    };
  }, [detailPost]);
  const [dailyApplications, setDailyApplications] = useState<DailyCount[]>([]);
  // الاطلاع على وسيلة التواصل لكل يوم من آخر 7 أيام (وظايف التواصل المباشر بس). null = مفيش وظايف تواصل،
  // أو لسه بيتحمّل، أو فشل — في الحالات دي الرسمة بتعرض التقديمات بس زي الأول.
  const [dailyContactViews, setDailyContactViews] = useState<number[] | null>(null);
  const [invitationStats, setInvitationStats] = useState<InvitationStats | null>(null);
  const [invitationStatsError, setInvitationStatsError] = useState(false);
  const [contactRevealStats, setContactRevealStats] = useState<ContactRevealStats | null>(null);
  const [contactRevealStatsError, setContactRevealStatsError] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  async function loadMyJobPosts() {
    const user = auth.currentUser;
    if (!user) return;
    setLoading(true);
    setPostsError(false);

    try {
      const snap = await getDocs(query(collection(db, "job_posts"), where("employerId", "==", user.uid)));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as JobPost));
      list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

      const now = Date.now();
      for (const p of list) {
        if (p.isActive !== false && p.expiresAt && p.expiresAt.toMillis() < now) {
          p.isActive = false;
          // بيمسح أي تمييز يدوي من الأدمن معاه في نفس الكتابة — التمييز مفروض يفضل شغال طول
          // عمر الوظيفة الطبيعي بس، مش بعد ما تنتهي (نفس منطق toggleJobActive في
          // jobPostActions.ts، بس ده مسار انتهاء تلقائي كسول مش إيقاف يدوي).
          p.featured = false;
          p.featuredByAdmin = false;
          updateDoc(doc(db, "job_posts", p.id), { isActive: false, featured: false, featuredByAdmin: false }).catch(() => {});
        }
      }

      setPosts(list);

      // عدد المشاهدات لكل وظيفة (job_views/{jobPostId})، قراءة منفصلة لكل وظيفة (مش استعلام
      // على المجموعة كلها) عشان تتوافق مع قاعدة الأمان اللي بتسمح بقراءة مستند وظيفة واحدة
      // بس لصاحبها (أو الأدمن) — Promise.allSettled عشان فشل وظيفة واحدة ميمنعش باقي الأعداد.
      try {
        const viewResults = await Promise.allSettled(list.map((p) => getDoc(doc(db, "job_views", p.id))));
        const views: Record<string, number> = {};
        viewResults.forEach((result, i) => {
          if (result.status === "fulfilled") {
            views[list[i].id] = result.value.exists() ? result.value.data().count || 0 : 0;
          }
        });
        setViewCounts(views);
      } catch (err) {
        console.error("[loadMyJobPosts] فشل جلب عدد المشاهدات (job_views)", err);
      }

      // عدد اللي شافوا وسيلة التواصل (job_contact_views/{jobPostId}/viewers) لوظايف التواصل
      // المباشر بس — بديل whatsapp_clicks القديمة اللي اتوقفت عن التحديث (شوف contactReveal.ts).
      // نفس نمط job_views (استعلام منفصل لكل وظيفة، Promise.allSettled).
      try {
        const contactPosts = list.filter((p) => p.receiveMethod === "contact");
        const viewerResults = await Promise.allSettled(contactPosts.map((p) => fetchContactRevealViewerCount(p.id)));
        const viewerCounts: Record<string, number> = {};
        viewerResults.forEach((result, i) => {
          if (result.status === "fulfilled") viewerCounts[contactPosts[i].id] = result.value;
        });
        setContactViewerCounts(viewerCounts);
      } catch (err) {
        console.error("[loadMyJobPosts] فشل جلب عدد اللي شافوا وسيلة التواصل (job_contact_views)", err);
      }

      // الاطلاع على وسيلة التواصل يوم بيوم لرسمة آخر 7 أيام (عدّ بس على viewedAt، شوف contactReveal.ts)
      const contactPostIds = list.filter((p) => p.receiveMethod === "contact").map((p) => p.id);
      if (contactPostIds.length > 0) {
        try {
          setDailyContactViews(await fetchContactViewsDaily(contactPostIds));
        } catch (err) {
          console.error("[loadMyJobPosts] فشل جلب الاطلاع على وسيلة التواصل آخر 7 أيام (job_contact_views)", err);
          setDailyContactViews(null);
        }
      } else {
        setDailyContactViews(null);
      }
    } catch (err) {
      console.error("[loadMyJobPosts] فشل استعلام job_posts", err);
      setPostsError(true);
    }

    try {
      const appsSnap = await getDocs(query(collection(db, "applications"), where("employerId", "==", user.uid)));
      const counts: Record<string, number> = {};
      appsSnap.docs.forEach((d) => {
        const jid = d.data().jobPostId;
        counts[jid] = (counts[jid] || 0) + 1;
      });
      setApplicantCounts(counts);
      // رسمة "تقديمات آخر 7 أيام" في قسم الإحصائيات — من نفس appliedAt الموجودة بالفعل على
      // المستندات المجلوبة فوق، من غير أي قراءة Firestore إضافية.
      setDailyApplications(buildDailyApplicationCounts(appsSnap.docs.map((d) => d.data().appliedAt)));
    } catch (err) {
      console.error("[loadMyJobPosts] فشل استعلام applicantCounts (applications)", err);
    }

    // إحصائيات قسم "📊 إحصائيات": عدد الدعوات (كلي + الشهر ده) وعدد فتحات بطاقة المتقدم
    // الشهر ده (للباقة المدفوعة بس) — قراءات count خفيفة (getCountFromServer). Promise.allSettled
    // بدل Promise.all عمدًا: الاستعلامين مستقلين تمامًا عن بعض، فمينفعش فشل واحد بس (index
    // ناقص، قاعدة أمان، إلخ) يمسح نتيجة التاني الناجحة فعليًا — ده اللي كان بيحصل قبل كده.
    const [invResult, revealResult] = await Promise.allSettled([
      fetchInvitationStats(user.uid, companyData?.plan || "free"),
      fetchContactRevealStats(user.uid, companyData?.plan || "free"),
    ]);

    if (invResult.status === "fulfilled") {
      setInvitationStats(invResult.value);
      setInvitationStatsError(false);
    } else {
      console.error("[loadMyJobPosts] فشل جلب إحصائيات الدعوات", invResult.reason);
      setInvitationStatsError(true);
    }

    if (revealResult.status === "fulfilled") {
      setContactRevealStats(revealResult.value);
      setContactRevealStatsError(false);
    } else {
      console.error("[loadMyJobPosts] فشل جلب إحصائيات فتح بطاقات المتقدمين", revealResult.reason);
      setContactRevealStatsError(true);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadMyJobPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleActive(postId: string, makeActive: boolean) {
    await toggleJobActive(postId, makeActive);
    loadMyJobPosts();
  }

  async function handleRenew(postId: string) {
    setRenewingId(postId);
    setRenewNotice(null);
    try {
      const expiresAtMillis = await renewJobPost(postId);
      const date = new Date(expiresAtMillis).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", year: "numeric" });
      setRenewNotice({ postId, ok: true, text: `تم تجديد الوظيفة حتى ${date}` });
    } catch (err) {
      // رفض من السيرفر بييجي برسالة عربية جاهزة (functions/renewJobPost.js)؛ غير كده مشكلة شبكة أو خطأ غير متوقع
      const serverMessage = err instanceof Error && /[\u0600-\u06FF]/.test(err.message) ? err.message : "";
      if (!serverMessage) {
        console.error("Job renew failed", err);
        logClientError("job_post_renew", err);
      }
      setRenewNotice({ postId, ok: false, text: serverMessage || friendlyErrorMessage(err, "employer") });
    } finally {
      setRenewingId(null);
    }
    // حتى بعد الخطأ: لو الرد بس اللي ضاع، التجديد بيكون اتسجّل فعلًا والقايمة بتعرض التاريخ الجديد
    loadMyJobPosts();
  }

  async function handleDelete(postId: string) {
    if (!confirm('هل تريد حذف الوظيفة نهائيًا؟ إذا كنت قد تحتاجها لاحقًا، يُفضّل استخدام "إيقاف" بدلًا من الحذف.')) return;
    await deleteJobPost(postId);
    setDetailPost(null);
    loadMyJobPosts();
  }

  async function toggleApplicants(postId: string) {
    const user = auth.currentUser;
    if (!user) return;
    if (openApplicantsFor === postId) {
      setOpenApplicantsFor(null);
      return;
    }
    setOpenApplicantsFor(postId);
    setApplicants([]);
    setApplicantsError("");
    setLoadingApplicants(true);
    try {
      const fetched = await fetchApplicants(postId, user.uid);
      // بنرتّب من الأعلى مطابقة للأقل قبل ما نعرضهم — نفس job post object اللي بيتستخدم
      // بعدين في الـrender نفسه (شوف matchPercent جوه applicants.map تحت) عشان الترتيب
      // والنسبة المعروضة يفضلوا متطابقين مع بعض من نفس المصدر دايمًا.
      const job = posts.find((p) => p.id === postId);
      const sorted = job
        ? [...fetched].sort(
            (a, b) =>
              (calculateMatchPercent(job, b.seekerSnapshot || {}) ?? -1) -
              (calculateMatchPercent(job, a.seekerSnapshot || {}) ?? -1)
          )
        : fetched;
      setApplicants(sorted);
    } catch (err) {
      console.error("Fetch applicants failed", err);
      setApplicantsError("تعذّر تحميل المرشحين. حاول مرة أخرى.");
    } finally {
      setLoadingApplicants(false);
    }
  }

  function exportExcel(postId: string, jobTitle: string, screeningQuestions?: JobPost["screeningQuestions"]) {
    const user = auth.currentUser;
    if (!user) return;
    exportApplicantsExcel(postId, jobTitle, user.uid, screeningQuestions || []);
  }

  if (editing) {
    return (
      <EmployerOnboardingForm
        initialData={companyData}
        onSaved={() => {
          setEditing(false);
          onCompanyUpdated();
        }}
      />
    );
  }

  const isPremiumPlan = companyData?.plan === "premium";
  const daysLeft = isPremiumPlan ? planDaysLeft(companyData?.planExpiresAt) : null;
  // كارت "اطّلعوا على وسيلة التواصل" وعمود الاطلاع في الرسمة بيظهروا بس لو عند الشركة وظايف تواصل مباشر
  const hasContactJobs = posts.some((p) => p.receiveMethod === "contact");

  return (
    <div dir="rtl" style={{ maxWidth: 800, margin: "0 auto" }}>
      <h2 style={{ marginBottom: 16 }}>بيانات الشركة</h2>

      {/* أول التبويب عشان يبان من غير سكرول. width 100% مع maxWidth: عرض كامل على الموبايل، وعرض ثابت على الديسكتوب */}
      <Link
        href="/pricing"
        style={{
          display: "block",
          width: "100%",
          maxWidth: 360,
          boxSizing: "border-box",
          marginBottom: 16,
          padding: "14px 20px",
          background: "#14213D",
          color: "#fff",
          borderRadius: 8,
          fontSize: 16,
          fontWeight: 700,
          textAlign: "center",
          textDecoration: "none",
        }}
      >
        تفاصيل الباقات
      </Link>

      <div style={{ border: "1px solid #14213D22", borderRadius: 10, padding: 20, marginBottom: 10 }}>
        {companyData.logoURL && (
          <CompanyLogo src={companyData.logoURL} alt="شعار الشركة" style={{ marginBottom: 10 }} />
        )}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <span style={tagStyle}>{companyData.companyName}</span>
          {companyData.industry && <span style={tagStyle}>{companyData.industry}</span>}
          <span style={tagStyle}>{companyData.city} - {companyData.governorate}</span>
        </div>
        <p style={{ color: "#4A5568", fontSize: 14 }}>
          مسؤول التواصل: {companyData.contactPerson || "—"} · {companyData.phone || "—"}
        </p>
        <CompanyVisibilitySection
          employerId={auth.currentUser?.uid || null}
          companyData={companyData}
          posts={posts}
          loading={loading}
          loadError={postsError}
        />
      </div>

      <button
        onClick={() => setEditing(true)}
        style={{ padding: "10px 20px", background: "#14213D", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", marginBottom: 30 }}
      >
        تعديل بيانات الشركة
      </button>

      {/* السيرفر بيرفض الحفظ لشركة محظورة، وصفحتها العامة مش متاحة */}
      {auth.currentUser && companyData.banned !== true && <CompanyLinksSection employerId={auth.currentUser.uid} />}

      {/* حالة الباقة — محتوى مختلف تمامًا حسب companyData?.plan. للمجانية: رسالة الحالة + زرار
          يفتح UpgradeModal (نفس المودال اللي بيتفتح من زرار "طلب الترقية" في employer/page.tsx،
          مش نسخة منفصلة). للمدفوعة: رسالة الحالة + نفس قايمة مزايا المودال (PremiumFeaturesList)
          + عدد الأيام المتبقية من planExpiresAt — لو الحقل ده مش متسجّل (شركات مدفوعة قديمة أو
          نسيان من الأدمن وقت التفعيل)، بنعرض رسالة الحالة بس من غير تاريخ، بدل حساب غلط. */}
      <div
        style={{
          border: "1px solid #14213D22",
          borderRadius: 10,
          padding: 20,
          marginBottom: 30,
          background: isPremiumPlan ? "rgba(232,163,61,0.08)" : "#F8F6F0",
        }}
      >
        <h3 style={{ marginBottom: isPremiumPlan ? 10 : 16, fontSize: 17 }}>
          باقتك الحالية: {isPremiumPlan ? "مدفوعة" : "مجانية"}
        </h3>

        {isPremiumPlan ? (
          <>
            {daysLeft !== null && (
              <p style={{ fontSize: 14, fontWeight: 700, color: daysLeft <= 7 ? "#8A570D" : "#14213D", marginBottom: 14 }}>
                {daysLeft > 0 ? `متبقٍ ${daysLeft} يوم في الاشتراك` : "انتهى اشتراكك، وسيتم التحويل إلى الباقة المجانية تلقائيًا قريبًا"}
              </p>
            )}
            <PremiumFeaturesList />
          </>
        ) : (
          <button
            onClick={() => setShowUpgradeModal(true)}
            style={{ padding: "10px 20px", background: "#14213D", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            اطّلع على مزايا الباقة المدفوعة
          </button>
        )}
      </div>

      {showUpgradeModal && <UpgradeModal onClose={() => setShowUpgradeModal(false)} />}

      {/* رابط الإحالة: لشركة موجودة وغير محظورة بس */}
      {companyData && companyData.banned !== true && <EmployerReferralSection />}

      <div style={{ border: "1px solid #14213D22", borderRadius: 10, padding: 20, marginBottom: 30, background: "#F8F6F0" }}>
        <h3 style={{ marginBottom: 8, fontSize: 17 }}>نماذج جاهزة للموارد البشرية</h3>
        <p style={{ fontSize: 14, color: "#4A5568", lineHeight: 1.8, margin: "0 0 14px" }}>
          شهادة خبرة، طلب إجازة، إخطار بمخالفة، عرض عمل، وغيرها، جاهزة للنسخ والطباعة
        </p>
        <Link
          href="/hr-templates"
          style={{ display: "inline-block", padding: "10px 20px", background: "#14213D", color: "#fff", borderRadius: 8, textDecoration: "none", fontWeight: 700, fontSize: 14 }}
        >
          تصفح النماذج
        </Link>
        <Link
          href="/job-descriptions"
          style={{ display: "inline-block", padding: "10px 20px", background: "#14213D", color: "#fff", borderRadius: 8, textDecoration: "none", fontWeight: 700, fontSize: 14, marginInlineStart: 10 }}
        >
          نماذج وصف وظيفي جاهزة
        </Link>
      </div>

      <div style={{ border: "1px solid #14213D22", borderRadius: 10, padding: 20, marginBottom: 30 }}>
        <h3 style={{ marginBottom: 16, fontSize: 17 }}>الإحصائيات</h3>

        <h4 style={{ fontSize: 13, fontWeight: 700, color: "#4A5568", marginBottom: 10 }}>نظرة عامة</h4>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <StatCard label="الوظائف" value={`${posts.filter((p) => p.isActive !== false).length} نشطة من ${posts.length}`} />
          <StatCard label="إجمالي المشاهدات" value={Object.values(viewCounts).reduce((a, b) => a + b, 0)} />
          <StatCard label="إجمالي المرشحين" value={Object.values(applicantCounts).reduce((a, b) => a + b, 0)} />
          {hasContactJobs && (
            <StatCard label="اطّلعوا على وسيلة التواصل" value={Object.values(contactViewerCounts).reduce((a, b) => a + b, 0)} />
          )}
          <StatCard
            label="الدعوات المرسلة"
            value={invitationStats ? invitationStats.total : invitationStatsError ? "تعذّر التحميل" : "..."}
          />
        </div>

        {(invitationStats || contactRevealStats || invitationStatsError || contactRevealStatsError) && (
          <>
            <StatsSectionDivider />
            <h4 style={{ fontSize: 13, fontWeight: 700, color: "#4A5568", marginBottom: 10 }}>حدود الاستهلاك الشهري</h4>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {invitationStats && (
                // dir="ltr" هنا مقصودة — "65 / 30" (رقمين وفاصل بس، من غير أي حرف قوي الاتجاه
                // بينهم) جوه حاوية RTL بيتقلب بصريًا بمتصفحات كتير حسب خوارزمية Unicode bidi
                // (UAX #9)، حتى لو الـstring نفسه في الـDOM صحيح 100%. عزل الاتجاه هنا بيضمن
                // العرض الصحيح دايمًا بغض النظر عن عدد خانات الرقمين.
                <StatCard
                  label="دعوات هذا الشهر"
                  value={<span dir="ltr">{invitationStats.thisMonth} / {invitationStats.monthlyLimit}</span>}
                  tone={quotaTone(invitationStats.thisMonth, invitationStats.monthlyLimit)}
                />
              )}
              {invitationStatsError && <StatCard label="دعوات هذا الشهر" value="تعذّر التحميل" />}
              {contactRevealStats && (
                <StatCard
                  label="بطاقات مرشحين مفتوحة هذا الشهر"
                  value={<span dir="ltr">{contactRevealStats.thisMonth} / {contactRevealStats.monthlyLimit}</span>}
                  tone={quotaTone(contactRevealStats.thisMonth, contactRevealStats.monthlyLimit)}
                />
              )}
              {contactRevealStatsError && <StatCard label="بطاقات مرشحين مفتوحة هذا الشهر" value="تعذّر التحميل" />}
            </div>
          </>
        )}

        <StatsSectionDivider />
        <h4 style={{ fontSize: 13, fontWeight: 700, color: "#4A5568", marginBottom: 10 }}>
          {hasContactJobs ? "التقديمات والاطلاع على التواصل آخر 7 أيام" : "تقديمات آخر 7 أيام"}
        </h4>
        <ApplicationsBarChart data={dailyApplications} contactViews={hasContactJobs && dailyContactViews ? dailyContactViews : undefined} />
      </div>

      <h2 style={{ marginBottom: 16 }}>وظائفك المنشورة</h2>

      {loading && <p>جارٍ التحميل...</p>}
      {!loading && posts.length === 0 && (
        <div style={{ padding: 30, textAlign: "center", color: "#4A5568" }}>لم تنشر أي وظيفة بعد.</div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {posts.map((p) => {
          const appCount = applicantCounts[p.id] || 0;
          const views = viewCounts[p.id];
          const daysLeft = p.expiresAt ? Math.ceil((p.expiresAt.toMillis() - Date.now()) / 86400000) : null;
          const isPaused = p.isActive === false;
          const renewState = jobRenewState(p.expiresAt);
          const isContactMethod = p.receiveMethod === "contact";
          // عدد اللي شافوا وسيلة التواصل (job_contact_views) — بس لو اتحمّل بنجاح وأكبر من صفر،
          // وإلا (لسه بيحمّل / فشل / صفر) بيفضل النص العام (contactApplyText) بدل رقم مضلل.
          const viewerCount = contactViewerCounts[p.id];
          const hasViewers = isContactMethod && viewerCount !== undefined && viewerCount > 0;
          return (
            <div
              key={p.id}
              style={{
                ...jobCardContainerStyle,
                border: isPaused ? "1px solid #14213D22" : jobCardContainerStyle.border,
                overflow: "hidden",
              }}
            >
              <div style={{ padding: "18px 20px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ cursor: "pointer", flex: 1, minWidth: 240 }} onClick={() => setDetailPost(p)}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      <span style={isPaused ? pausedPillStyle : activePillStyle}>
                        {isPaused ? "متوقفة" : "نشطة"}
                      </span>
                      {p.featured && <span style={featuredPillStyle}>مميزة</span>}
                    </div>
                    <h3 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 800, color: "#14213D" }}>{p.title}</h3>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 13, color: "#4A5568", marginBottom: 10 }}>
                      <span>{p.city} - {p.governorate}</span>
                      <span aria-hidden>·</span>
                      <span>{JOB_TYPE_LABELS[p.jobType] || p.jobType}</span>
                      {p.jobLevel && (
                        <>
                          <span aria-hidden>·</span>
                          <span>{EXPERIENCE_LEVELS[p.jobLevel] || p.jobLevel}</span>
                        </>
                      )}
                    </div>
                    {p.description && (
                      <p style={{ fontSize: 14, color: "#37414F", lineHeight: 1.6, margin: "0 0 6px" }}>
                        {p.description.slice(0, 130)}{p.description.length > 130 ? "…" : ""}
                      </p>
                    )}
                    <span style={{ fontSize: 12.5, color: "#14213D", fontWeight: 700, textDecoration: "underline" }}>
                      عرض التفاصيل الكاملة
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
                    <span style={applicantBadgeStyle}>
                      {hasViewers
                        ? `${viewerCount} شخص اطّلع على وسيلة التواصل`
                        : isContactMethod
                        ? contactApplyText(p)
                        : `${appCount} مرشح`}
                    </span>
                    {views !== undefined && (
                      <span style={{ fontSize: 12, color: "#4A5568", whiteSpace: "nowrap" }}>{views} مشاهدة</span>
                    )}
                    <span style={{ fontSize: 12, color: "#4A5568", whiteSpace: "nowrap" }}>
                      {formatDate(p.createdAt)}
                      {!isPaused && daysLeft !== null ? ` · متبقٍ ${daysLeft} يوم` : ""}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    marginTop: 16,
                    paddingTop: 14,
                    borderTop: "1px solid #14213D14",
                  }}
                >
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button onClick={() => toggleApplicants(p.id)} style={primaryActionStyle}>
                      {appCount > 0 || !isContactMethod
                        ? `عرض المرشحين (${appCount})`
                        : hasViewers
                        ? `عرض التفاصيل (${viewerCount})`
                        : "عرض المرشحين"}
                    </button>
                    {appCount > 0 && (
                      <button onClick={() => exportExcel(p.id, p.title, p.screeningQuestions)} style={ghostActionStyle}>تنزيل ملف Excel</button>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button onClick={() => onEditPost(p.id, p)} style={toolBtnStyle}>تعديل</button>
                    {renewState && (
                      <button
                        onClick={() => handleRenew(p.id)}
                        disabled={renewingId !== null}
                        style={{ ...primaryActionStyle, padding: "7px 12px", fontSize: 13, opacity: renewingId ? 0.6 : 1 }}
                      >
                        {renewingId === p.id ? "جارٍ التجديد..." : "تجديد الوظيفة"}
                      </button>
                    )}
                    {/* الوظيفة المنتهية مبترجعش بالتفعيل (تاريخ انتهائها عدّى)، بالتجديد بس */}
                    {renewState !== "expired" && (
                      <button onClick={() => toggleActive(p.id, isPaused)} style={toolBtnStyle}>
                        {isPaused ? "تفعيل" : "إيقاف"}
                      </button>
                    )}
                    <ShareButton jobId={p.id} title={p.title} />
                    <button onClick={() => setFbPostJob(p)} style={toolBtnStyle}>نسخ نص فيسبوك</button>
                    <button onClick={() => handleDelete(p.id)} style={dangerToolBtnStyle}>حذف</button>
                  </div>
                </div>
                {renewNotice?.postId === p.id && (
                  <div
                    role={renewNotice.ok ? "status" : "alert"}
                    style={{
                      marginTop: 12,
                      padding: "8px 12px",
                      borderRadius: 8,
                      fontSize: 13.5,
                      lineHeight: 1.7,
                      background: renewNotice.ok ? "rgba(47,111,78,0.12)" : "rgba(176,58,20,0.10)",
                      color: renewNotice.ok ? "#2F6F4E" : "#B03A14",
                    }}
                  >
                    {renewNotice.text}
                  </div>
                )}
              </div>

              {openApplicantsFor === p.id && (
                <div style={{ padding: "16px 20px 18px", borderTop: "1px solid #14213D14", display: "flex", flexDirection: "column", gap: 12 }}>
                  {loadingApplicants ? (
                    <div style={{ padding: 12, color: "#4A5568" }}>جارٍ التحميل...</div>
                  ) : applicantsError ? (
                    <div style={{ padding: 12, color: "#B03A14" }}>{applicantsError}</div>
                  ) : applicants.length === 0 ? (
                    <div style={{ padding: 12, color: "#4A5568" }}>
                      {isContactMethod
                        ? `يتم التقديم على هذه الوظيفة عبر ${CONTACT_METHOD_LABELS[p.contactMethod || ""] || "التواصل المباشر"} مباشرة، وليس من خلال الموقع.`
                        : "لم يتقدم أي مرشح لهذه الوظيفة بعد."}
                    </div>
                  ) : (
                    applicants.map((a, i) => (
                      <ApplicantCard
                        key={i}
                        applicant={a}
                        screeningQuestions={p.screeningQuestions}
                        matchPercent={calculateMatchPercent(p, a.seekerSnapshot || {})}
                        whatsappCompanyName={p.showCompanyName === false ? undefined : companyData?.companyName}
                        whatsappJobTitle={p.title}
                      />
                    ))
                  )}
                  {/* قسم "مين شاف صفحة الوظيفة" بيظهر تحت المتقدمين (أو تحت رسالة "مفيش متقدمين") —
                      قبل كده كان بيظهر بس لما مفيش متقدمين خالص. */}
                  {!loadingApplicants && !applicantsError && isContactMethod && (
                    <ContactRevealViewers
                      jobPostId={p.id}
                      job={p}
                      employerPlan={companyData?.plan || "free"}
                      excludeSeekerIds={applicants.map((a) => a.seekerId).filter(Boolean)}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {fbPostJob && (
        // companyData?.companyName (الحي) بدل fbPostJob.companyName (نسخة وقت النشر، ممكن تكون
        // قديمة لو صاحب العمل غيّر اسم شركته بعد كده).
        <FacebookPostModal
          job={{ ...fbPostJob, companyName: companyData?.companyName || fbPostJob.companyName }}
          onClose={() => setFbPostJob(null)}
        />
      )}

      {/* مودال تفاصيل الوظيفة الكاملة */}
      {detailPost && (
        <div
          onClick={() => setDetailPost(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(20,33,61,0.55)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 12,
              padding: 24,
              maxWidth: 550,
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            <button
              onClick={() => setDetailPost(null)}
              style={{
                position: "absolute",
                top: 14,
                left: 14,
                width: 32,
                height: 32,
                borderRadius: "50%",
                border: "1.5px solid #ccc",
                background: "#fff",
                cursor: "pointer",
              }}
            >
              ✕
            </button>

            <h2 style={{ marginBottom: 4 }}>{detailPost.title}</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <span style={tagStyle}>{detailPost.specialization}</span>
              <span style={tagStyle}>{detailPost.city} - {detailPost.governorate}</span>
              <span style={tagStyle}>{JOB_TYPE_LABELS[detailPost.jobType] || detailPost.jobType}</span>
              {detailPost.jobLevel && <span style={tagStyle}>{EXPERIENCE_LEVELS[detailPost.jobLevel] || detailPost.jobLevel}</span>}
              {detailPost.featured && <span style={tagStyle}>مميزة</span>}
            </div>

            <p style={{ lineHeight: 1.7, marginBottom: 12 }}>{detailPost.description}</p>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 13.5 }}>
              <DetailRow label="الراتب" value={salaryText(detailPost)} />
              <DetailRow label="عدد الفرص المتاحة" value={detailPost.vacancies ? `${detailPost.vacancies} فرصة` : undefined} />
              <DetailRow
                label="السن المطلوب"
                value={
                  detailPost.ageFrom && detailPost.ageTo
                    ? `${detailPost.ageFrom} - ${detailPost.ageTo} سنة`
                    : detailPost.ageFrom
                    ? `من ${detailPost.ageFrom} سنة`
                    : detailPost.ageTo
                    ? `حتى ${detailPost.ageTo} سنة`
                    : undefined
                }
              />
              <DetailRow label="تتطلب سيارة" value={detailPost.needsCar === "yes" ? "نعم" : detailPost.needsCar === "no" ? "لا" : undefined} />
              <DetailRow label="ساعات العمل يوميًا" value={detailPost.hoursPerDay ? `${detailPost.hoursPerDay} ساعات` : undefined} />
              <DetailRow label="أيام الراحة شهريًا" value={detailPost.daysOffPerMonth !== undefined && detailPost.daysOffPerMonth !== null ? `${detailPost.daysOffPerMonth} يوم` : undefined} />
              <DetailRow label="تأمين اجتماعي" value={detailPost.socialInsurance === "yes" ? "متوفر" : detailPost.socialInsurance === "no" ? "غير متوفر" : undefined} />
              <DetailRow label="تأمين صحي خاص" value={detailPost.privateHealthInsurance === "yes" ? "متوفر" : detailPost.privateHealthInsurance === "no" ? "غير متوفر" : undefined} />
              <DetailRow label="مواصلات" value={detailPost.transportationAvailable === "yes" ? "متوفرة" : detailPost.transportationAvailable === "no" ? "غير متوفرة" : undefined} />
              <DetailRow label="سكن المغتربين" value={detailPost.housingForExpats === "yes" ? "متوفر" : detailPost.housingForExpats === "no" ? "غير متوفر" : undefined} />
            </div>

            {detailPost.transportationAreas && (
              <p style={{ marginTop: 10 }}><strong>مناطق المواصلات:</strong> {detailPost.transportationAreas}</p>
            )}
            {detailPost.requirements && (
              <p style={{ marginTop: 10 }}><strong>الشروط:</strong> {detailPost.requirements}</p>
            )}
            {detailPost.additionalBenefits && (
              <p style={{ marginTop: 10 }}><strong>مزايا إضافية:</strong> {detailPost.additionalBenefits}</p>
            )}
            {detailPost.receiveMethod === "contact" && detailContactValue && (
              <p style={{ marginTop: 10 }}>
                <strong>التواصل ({{ email: "البريد الإلكتروني", whatsapp: "واتساب", phone: "الهاتف" }[detailPost.contactMethod || ""] || detailPost.contactMethod}):</strong> {detailContactValue}
              </p>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button
                onClick={() => { onEditPost(detailPost.id, detailPost); setDetailPost(null); }}
                style={{ padding: "10px 20px", background: "#14213D", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
              >
                تعديل الوظيفة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div>
      <span style={{ fontWeight: 700 }}>{label}: </span>
      <span>{value}</span>
    </div>
  );
}

