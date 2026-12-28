"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { addSeekerContactWrite, readOwnSeekerProfile } from "@/lib/seekerContact";
import { buildSeekerSnapshot } from "@/lib/seekerSnapshot";
import { calculateProfileCompletion } from "@/lib/profileCompletion";
import { shouldShowProfileNudge } from "@/lib/profileNudge";
import { checkEmailVerificationGate } from "@/lib/emailVerificationGate";
import { EXPERIENCE_LEVELS } from "@/lib/constants";
import ScreeningQuestionsModal, { ScreeningQuestion } from "@/components/ScreeningQuestionsModal";
import RegisterModal from "@/components/RegisterModal";
import PostApplyProfileNudge from "@/components/PostApplyProfileNudge";
import EmailVerificationNotice from "@/components/EmailVerificationNotice";
import SpecializationMismatchModal, { MismatchItem } from "@/components/SpecializationMismatchModal";
import { EmployerBlockedNotice, JobCtaContext } from "./JobCtaSlot";
import { readStoredAccountType, type AccountType } from "@/lib/accountType";
import { ADMIN_EMAILS } from "@/lib/accountTypeGuard";
import { trackJobApply, type ApplyPlacement } from "@/lib/analyticsEvents";

// الحالة والمودالات هنا مرة واحدة بس، وشكل الزرار بيتحط في JobCtaContext: كل <JobCtaSlot> جوه children
// (تحت العنوان، وفوق الوصف، وبعد الشروط في page.tsx) بيعرض نفس الزرار بنفس الحالة.
type Props = {
  children: ReactNode;
  jobId: string;
  employerId: string;
  jobSpecialization?: string;
  jobLevel?: string;
  jobMinExperience?: number | null;
  jobMaxExperience?: number | null;
  screeningQuestions?: ScreeningQuestion[];
};

export default function ApplyButtonProvider({
  children,
  jobId,
  employerId,
  jobSpecialization,
  jobLevel,
  jobMinExperience,
  jobMaxExperience,
  screeningQuestions = [],
}: Props) {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [applied, setApplied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showQuestionsModal, setShowQuestionsModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [nudgePercent, setNudgePercent] = useState<number | null>(null);
  // بيتحط بس لو فيه اختلاف واحد أو أكتر (تخصص و/أو مستوى) بين بروفايل الباحث والوظيفة —
  // شوف handleApplyClick.
  const [applyMismatches, setApplyMismatches] = useState<MismatchItem[] | null>(null);
  const [checkingMatch, setCheckingMatch] = useState(false);

  // بعد تسجيل حساب جديد (خصوصًا بجوجل، اللي مابيدّيش رقم تليفون خالص) job_seekers/{uid}
  // لسه معمولوش أصلًا — لو التقديم كمّل على طول من غير الاسم أو الموبايل، صاحب العمل بياخد
  // متقدم مفيش أي وسيلة يتواصل بيها معاه. بنسدّ الفجوة دي بفورم صغير بيطلب بس اللي ناقص.
  const [missingInfoOpen, setMissingInfoOpen] = useState(false);
  const [needsFullName, setNeedsFullName] = useState(false);
  const [needsPhone, setNeedsPhone] = useState(false);
  const [missingFullName, setMissingFullName] = useState("");
  const [missingPhone, setMissingPhone] = useState("");
  const [savingMissingInfo, setSavingMissingInfo] = useState(false);
  const [missingInfoError, setMissingInfoError] = useState("");
  // بيمنع زرار "قدم الآن" (يستبدل بـEmailVerificationNotice) لو الحساب لسه محتاج تأكيد
  // إيميل — شوف lib/emailVerificationGate.ts. null يعني لسه بنفحص (زي loading).
  const [emailVerification, setEmailVerification] = useState<{ blocked: boolean; email?: string } | null>(null);
  // الزرار بيظهر من أول رسم (قبل ما التحقق من تسجيل الدخول يخلص) بشكله العادي. لو اتداس عليه في الوقت ده
  // بنفتكر الضغطة بس، وبعد ما الحالة تتحدد بننفّذ نفس اللي كان هيحصل: مودال التسجيل للزائر، أو التقديم
  // العادي (handleApplyClick) للمسجّل لو مقدّمش قبل كده والإيميل مش محتاج تأكيد. ref واحد = ضغطة واحدة بس.
  const pendingClickRef = useRef(false);
  // حساب صاحب عمل (users/{uid}.userType == "employer") مبيقدّمش: الزرار بيتبدل برسالة في المكانين، ومفيش
  // أي كتابة في job_seekers ولا applications. accountTypeRef: النوع اللي عرفناه (من الـlistener أو من دور
  // المودال)، undefined = لسه مااتقراش، وhandleApplyClick بيقراه لو لسه مش معروف.
  const [blockedAsEmployer, setBlockedAsEmployer] = useState(false);
  const accountTypeRef = useRef<AccountType | null | undefined>(undefined);
  // الأدمن: الزرار الكبير اللي تحت العنوان مبيظهرلوش، والزراير اللي تحت زي ما هي.
  const [isAdmin, setIsAdmin] = useState(false);
  // آخر زرار اتداس عليه، بيتبعت مع حدث job_apply بس
  const placementRef = useRef<ApplyPlacement>("lower");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsAdmin(ADMIN_EMAILS.includes(user?.email || ""));
      if (!user) {
        accountTypeRef.current = undefined;
        setBlockedAsEmployer(false);
        setLoggedIn(false);
        setLoading(false);
        if (pendingClickRef.current) {
          pendingClickRef.current = false;
          setShowRegisterModal(true);
        }
        return;
      }
      setLoggedIn(true);
      // نوع الحساب قبل أي قراءة تانية: صاحب العمل مبيحتاجش فحص الإيميل ولا قراءة applications.
      // (مبنرجّعش blockedAsEmployer لـfalse هنا: لو المودال لسه حاطه true من دور تسجيل دخول جديد، القراءة
      // دي ممكن تخلص قبل ما مستند users يتعمل وترجع null.)
      const storedType = await readStoredAccountType(user.uid);
      if (storedType !== null || accountTypeRef.current === undefined) accountTypeRef.current = storedType;
      if (storedType === "employer") {
        pendingClickRef.current = false;
        setBlockedAsEmployer(true);
        setLoading(false);
        return;
      }
      const gateResult = await checkEmailVerificationGate();
      setEmailVerification(gateResult.blocked ? { blocked: true, email: gateResult.email } : { blocked: false });
      const appId = `${jobId}_${user.uid}`;
      let alreadyApplied = false;
      try {
        const appSnap = await getDoc(doc(db, "applications", appId));
        alreadyApplied = appSnap.exists();
        setApplied(alreadyApplied);
      } catch (err) {
        // قواعد Firestore بترفض قراءة مستند applications/{id} لما لسه مش موجود (أول تقديم
        // من المستخدم ده على الوظيفة دي) بـpermission-denied بدل ما ترجعه "مش موجود" —
        // من غير الـcatch ده، setLoading(false) تحت مبتتنفذش خالص وزرار "قدم الآن" بيفضل
        // مختفي للأبد. لو القراءة فشلت لأي سبب، الافتراض الآمن إن المستخدم لسه ما قدّمش.
        console.error("[ApplyButton] فشل التحقق من حالة التقديم السابق", err);
        setApplied(false);
      }
      setLoading(false);
      if (pendingClickRef.current) {
        pendingClickRef.current = false;
        if (!gateResult.blocked && !alreadyApplied) handleApplyClick();
      }
    });
    return () => unsubscribe();
    // handleApplyClick مش في الـdeps عمدًا: إضافتها هتعيد الاشتراك في onAuthStateChanged مع كل رسم. نسخة أول رسم
    // آمنة هنا لأنها بتقرا props وsetters وauth.currentUser بس (مش state).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  async function handleApply(answers: Record<string, string> = {}) {
    const user = auth.currentUser;
    if (!user) return;
    setBusy(true);
    try {
      // مدموج مع private/contact عشان seekerSnapshot (اللي صاحب العمل بيشوفه) فيه الهاتف والإيميل والـCV
      const { data: s } = await readOwnSeekerProfile(user.uid);
      const appId = `${jobId}_${user.uid}`;
      await setDoc(doc(db, "applications", appId), {
        jobPostId: jobId,
        employerId,
        seekerId: user.uid,
        seekerSnapshot: buildSeekerSnapshot(s),
        screeningAnswers: answers,
        appliedAt: serverTimestamp(),
      });
      trackJobApply(jobId, "site", placementRef.current);
      setApplied(true);
      setShowQuestionsModal(false);

      // تنبيه اكتمال البروفايل — تحفيزي بس، بعد نجاح التقديم فعليًا. try/catch منفصل
      // ومعزول تمامًا عن نجاح التقديم نفسه (اللي خلص فوق قبل السطر ده)؛ لو حصل أي خطأ
      // غير متوقع هنا بنتجاهله بصمت من غير ما يبان للمستخدم أو يأثر على أي حاجة تانية.
      try {
        const percent = calculateProfileCompletion(s);
        if (shouldShowProfileNudge(percent)) {
          setNudgePercent(percent);
        }
      } catch {
        // متجاهلينها عمدًا — التقديم نجح بالفعل، ده مجرد تحفيز إضافي مش أساسي
      }
    } catch (err) {
      console.error("Apply failed", err);
    }
    setBusy(false);
  }

  function proceedWithApply() {
    if (screeningQuestions.length > 0) {
      setShowQuestionsModal(true);
    } else {
      handleApply();
    }
  }

  // فحص تطابق التخصص والمستوى ونطاق سنوات الخبرة قبل التقديم — قراءة واحدة لـjob_seekers/{uid}
  // هنا (handleApply بتقراها تاني بعدين لبناء seekerSnapshot)، بتفضيل متعمّد إننا منلمسش
  // handleApply نفسها اللي بتكتب فعليًا على Firestore. لو أي طرف (الوظيفة أو الباحث) معندوش
  // قيمة محددة لفحص معيّن، الفحص ده بيتجاهل تمامًا. لو فيه أكتر من اختلاف، بيتعرضوا كلهم مع
  // بعض في مودال واحد بدل تنبيهين متتاليين.
  async function handleApplyClick() {
    const user = auth.currentUser;
    if (!user) return;
    // حراسة أخيرة قبل أي تقديم: لو النوع لسه مش معروف (الـlistener ماخلصش) بنقراه هنا.
    if (accountTypeRef.current === undefined) accountTypeRef.current = await readStoredAccountType(user.uid);
    if (blockedAsEmployer || accountTypeRef.current === "employer") {
      setBlockedAsEmployer(true);
      return;
    }
    if (jobSpecialization || jobLevel || jobMinExperience != null || jobMaxExperience != null) {
      setCheckingMatch(true);
      try {
        const seekerDoc = await getDoc(doc(db, "job_seekers", user.uid));
        const seekerData = seekerDoc.exists() ? seekerDoc.data() : {};
        const mismatches: MismatchItem[] = [];

        if (jobSpecialization && seekerData.specialization && seekerData.specialization !== jobSpecialization) {
          mismatches.push({
            label: "التخصص",
            message: `الوظيفة دي في تخصص ${jobSpecialization}، وبروفايلك موضّح إن تخصصك ${seekerData.specialization}.`,
          });
        }

        if (jobLevel && seekerData.jobLevel && seekerData.jobLevel !== jobLevel) {
          mismatches.push({
            label: "المستوى",
            message: `الوظيفة دي بتستهدف مستوى ${EXPERIENCE_LEVELS[jobLevel] || jobLevel}، وانت بتدوّر على مستوى ${EXPERIENCE_LEVELS[seekerData.jobLevel] || seekerData.jobLevel}.`,
          });
        }

        // typeof بدل truthy check عادي — 0 سنة خبرة قيمة حقيقية ومعتبرة (خريج جديد مثلًا)،
        // مش نفس معنى "الباحث معندوش قيمة محفوظة خالص" (undefined، زي لو لسه ما دخلش تاب
        // البيانات الوظيفية أصلًا) اللي بنتجاهله زي باقي الفحوصات فوق.
        if (
          (jobMinExperience != null || jobMaxExperience != null) &&
          typeof seekerData.yearsOfExperience === "number"
        ) {
          const years = seekerData.yearsOfExperience;
          const belowMin = jobMinExperience != null && years < jobMinExperience;
          const aboveMax = jobMaxExperience != null && years > jobMaxExperience;
          if (belowMin || aboveMax) {
            const rangeText =
              jobMinExperience != null && jobMaxExperience != null
                ? `من ${jobMinExperience} لـ${jobMaxExperience} سنة`
                : jobMinExperience != null
                ? `${jobMinExperience}+ سنة`
                : `حتى ${jobMaxExperience} سنة`;
            mismatches.push({
              label: "سنوات الخبرة",
              message: `الوظيفة دي بتطلب خبرة ${rangeText}، وانت عندك ${years} سنة.`,
            });
          }
        }

        if (mismatches.length > 0) {
          setCheckingMatch(false);
          setApplyMismatches(mismatches);
          return;
        }
      } catch (err) {
        console.error("[ApplyButton] فشل فحص تطابق التخصص/المستوى", err);
        // فشل الفحص نفسه ميوقفش التقديم — نكمل عادي زي لو الباحث معندوش بيانات محفوظة خالص
      }
      setCheckingMatch(false);
    }
    proceedWithApply();
  }

  // بيتنادى بعد ما مودال التسجيل ينجح — auth.currentUser بقى متاح فورًا (متزامن مع نجاح
  // signIn نفسه، قبل ما listener الأعلى يتفاعل)، فتكملة التقديم بنفس منطق handleApplyClick
  // بتشتغل صح على طول. setLoggedIn(true) هنا بس عشان الزرار يعكس الحالة فورًا من غير
  // انتظار الـlistener، مش لازم لصحة المنطق نفسه.
  // role: نوع الحساب الفعلي المحفوظ (RegisterForm.routeAfterAuth)، مش الدور اللي المودال بعته. حساب صاحب عمل
  // بيقف هنا قبل أي كتابة في job_seekers أو أي تقديم.
  async function handleRegisterSuccess(role: AccountType) {
    setShowRegisterModal(false);
    setLoggedIn(true);
    accountTypeRef.current = role;
    if (role === "employer") {
      setBlockedAsEmployer(true);
      return;
    }

    const user = auth.currentUser;
    if (!user) return;

    // job_seekers/{uid} لسه مايتعملش أصلًا عند أول تسجيل (بيتعمل بس لما المستخدم يكمّل
    // بروفايله من QuickSignupForm)، فبنجمع الاسم والموبايل من أي مصدر متاح فعليًا دلوقتي:
    // المستند لو موجود بالصدفة، وإلا بيانات حساب المصادقة نفسه (جوجل بيدّي الاسم من غير
    // موبايل، والتسجيل بالتليفون بيدّي الموبايل من غير الاسم في auth.currentUser).
    let existingFullName = "";
    let existingPhone = "";
    try {
      const seekerProfile = await readOwnSeekerProfile(user.uid);
      if (seekerProfile.exists) {
        existingFullName = seekerProfile.data.fullName || "";
        existingPhone = seekerProfile.data.phone || "";
      }
    } catch (err) {
      console.error("[ApplyButton] فشل التحقق من بيانات job_seekers الحالية", err);
    }
    const fullName = existingFullName || user.displayName || "";
    const phone = existingPhone || user.phoneNumber || "";

    if (!fullName.trim() || !phone.trim()) {
      setNeedsFullName(!fullName.trim());
      setNeedsPhone(!phone.trim());
      setMissingFullName(fullName);
      setMissingPhone(phone);
      setMissingInfoError("");
      setMissingInfoOpen(true);
      return;
    }

    // الاتنين متوفرين، بس ممكن يكون حد منهم جاي من auth.currentUser مش من المستند نفسه
    // (زي رقم موبايل مستخدم تسجيل التليفون) — بنضمن إنه متسجل في job_seekers قبل ما نكمّل،
    // عشان handleApply يلاقيه لما يقرا المستند تاني. من غير أي خطوة إضافية للمستخدم نفسه.
    if (fullName !== existingFullName || phone !== existingPhone) {
      try {
        // الهاتف في private/contact بس (شوف lib/seekerContact.ts)، والاسم في المستند العام، في batch واحد
        const batch = writeBatch(db);
        batch.set(doc(db, "job_seekers", user.uid), { fullName: fullName.trim(), updatedAt: serverTimestamp() }, { merge: true });
        addSeekerContactWrite(batch, user.uid, { phone: phone.trim() });
        await batch.commit();
      } catch (err) {
        console.error("[ApplyButton] فشل حفظ الاسم/الموبايل المتاحين من auth", err);
      }
    }

    handleApplyClick();
  }

  async function handleSubmitMissingInfo(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    if (needsFullName && !missingFullName.trim()) {
      setMissingInfoError("اكتب اسمك بالكامل");
      return;
    }
    if (needsPhone && !missingPhone.trim()) {
      setMissingInfoError("اكتب رقم موبايلك");
      return;
    }
    setSavingMissingInfo(true);
    setMissingInfoError("");
    try {
      // merge:true عشان لو المستند موجود بالفعل (نادر هنا) منمسحش حقول تانية فيه — وده
      // كمان بيسيب البروفايل مكمّل من غير ما يحتاج يمر بـQuickSignupForm تاني في تطبيقات لاحقة.
      // الهاتف في private/contact بس (شوف lib/seekerContact.ts)، والاسم في المستند العام، في batch واحد
      const batch = writeBatch(db);
      batch.set(
        doc(db, "job_seekers", user.uid),
        { fullName: missingFullName.trim(), updatedAt: serverTimestamp() },
        { merge: true }
      );
      addSeekerContactWrite(batch, user.uid, { phone: missingPhone.trim() });
      await batch.commit();
      setMissingInfoOpen(false);
      handleApplyClick();
    } catch (err) {
      console.error("[ApplyButton] فشل حفظ الاسم/الموبايل الناقصين", err);
      setMissingInfoError("حصلت مشكلة، حاول تاني");
    }
    setSavingMissingInfo(false);
  }

  async function handleCancel() {
    const user = auth.currentUser;
    if (!user) return;
    if (!confirm("متأكد إنك عايز تلغي التقديم على الوظيفة دي؟")) return;
    setBusy(true);
    try {
      const appId = `${jobId}_${user.uid}`;
      await deleteDoc(doc(db, "applications", appId));
      setApplied(false);
    } catch (err) {
      console.error("Cancel failed", err);
    }
    setBusy(false);
  }

  // نفس الضغطة لكل النسخ: لسه بنتحقق من الدخول → بنفتكرها، زائر → مودال التسجيل، مسجّل → التقديم العادي.
  function handleCtaClick(placement: ApplyPlacement) {
    placementRef.current = placement;
    if (loading) pendingClickRef.current = true;
    else if (!loggedIn) setShowRegisterModal(true);
    else handleApplyClick();
  }

  const button = loggedIn && blockedAsEmployer ? (
    <EmployerBlockedNotice />
  ) : loading ? (
    <button
      onClick={() => handleCtaClick("lower")}
      style={{ padding: "14px 30px", fontSize: 15.5, fontWeight: 700, background: "#14213D", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
    >
      📩 قدم الآن
    </button>
  ) : (
    <>
      {!loggedIn && (
        <button
          onClick={() => handleCtaClick("lower")}
          style={{ padding: "14px 30px", fontSize: 15.5, fontWeight: 700, background: "#14213D", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
        >
          📩 قدم الآن
        </button>
      )}

      {loggedIn && emailVerification?.blocked && (
        <EmailVerificationNotice email={emailVerification.email || ""} />
      )}

      {loggedIn && emailVerification?.blocked === false && (
        applied ? (
          <button
            onClick={handleCancel}
            disabled={busy}
            style={{ padding: "12px 24px", border: "1px solid #B03A14", color: "#B03A14", background: "transparent", borderRadius: 8, cursor: "pointer" }}
          >
            ✕ إلغاء التقديم
          </button>
        ) : (
          <button
            onClick={() => handleCtaClick("lower")}
            disabled={busy || checkingMatch}
            style={{ padding: "14px 30px", fontSize: 15.5, fontWeight: 700, background: "#14213D", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            📩 قدم الآن
          </button>
        )
      )}
    </>
  );

  // الزرار الكبير تحت العنوان: "قدّم على الوظيفة" للزائر (وقبل ما التحقق من الدخول يخلص)، و"قدّم الآن" للباحث. لو
  // الإيميل محتاج تأكيد بيعرض نفس العنصر اللي تحت بالظبط، وبعد التقديم صندوق مبيتداسش عليه (الإلغاء من تحت بس).
  // بعد التسجيل من المودال على طول، الزرار بيفضل مكانه (متوقف) لحد ما فحص الإيميل يخلص.
  const canApply = loading || !loggedIn || (!emailVerification?.blocked && !applied);
  const checkingEmail = !loading && !!loggedIn && emailVerification === null;
  const heroButton =
    loggedIn && (blockedAsEmployer || isAdmin) ? null : canApply ? (
      <button className="job-hero-cta-button" onClick={() => handleCtaClick("top")} disabled={busy || checkingMatch || checkingEmail}>
        {loggedIn ? "قدّم الآن" : "قدّم على الوظيفة"}
      </button>
    ) : emailVerification?.blocked ? (
      button
    ) : (
      <p className="job-hero-cta-applied">✓ قدّمت على الوظيفة دي</p>
    );

  return (
    <JobCtaContext.Provider value={{ button, heroButton, showSignupHint: !loading && loggedIn === false }}>
      {children}

      {showRegisterModal && (
        <RegisterModal onClose={() => setShowRegisterModal(false)} onSuccess={handleRegisterSuccess} />
      )}

      {showQuestionsModal && (
        <ScreeningQuestionsModal
          questions={screeningQuestions}
          submitting={busy}
          onCancel={() => setShowQuestionsModal(false)}
          onSubmit={(answers) => handleApply(answers)}
        />
      )}

      {applyMismatches && (
        <SpecializationMismatchModal
          items={applyMismatches}
          submitting={busy}
          onCancel={() => setApplyMismatches(null)}
          onConfirm={() => {
            setApplyMismatches(null);
            proceedWithApply();
          }}
        />
      )}

      {missingInfoOpen && (
        <div
          onClick={() => setMissingInfoOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(20,33,61,0.55)",
            zIndex: 200,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 12, padding: 24, maxWidth: 420, width: "100%" }}
          >
            <h2 style={{ marginBottom: 6, fontSize: 19 }}>كمّل بياناتك عشان تقدر تقدّم</h2>
            <p style={{ color: "#4A5568", fontSize: 13.5, marginBottom: 16 }}>
              صاحب العمل محتاج يقدر يتواصل معاك — كمّل البيانات الناقصة دي وهنكمّل تقديمك على طول.
            </p>

            <form onSubmit={handleSubmitMissingInfo}>
              {needsFullName && (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600, color: "#14213D" }}>
                    الاسم بالكامل
                  </label>
                  <input
                    type="text"
                    value={missingFullName}
                    onChange={(e) => setMissingFullName(e.target.value)}
                    placeholder="اسمك الكامل"
                    style={{ width: "100%", padding: 9, border: "1px solid #ccc", borderRadius: 6, fontSize: 14 }}
                  />
                </div>
              )}
              {needsPhone && (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600, color: "#14213D" }}>
                    رقم الموبايل
                  </label>
                  <input
                    type="tel"
                    value={missingPhone}
                    onChange={(e) => setMissingPhone(e.target.value)}
                    placeholder="01012345678"
                    style={{ width: "100%", padding: 9, border: "1px solid #ccc", borderRadius: 6, fontSize: 14 }}
                  />
                </div>
              )}

              {missingInfoError && (
                <div style={{ color: "#B03A14", fontSize: 13, marginBottom: 12 }}>{missingInfoError}</div>
              )}

              <p style={{ margin: "0 0 12px", fontSize: 13, color: "#4A5568", lineHeight: 1.8 }}>
                لما تقدّم، الشركة دي هتشوف اسمك ورقمك وبيانات بروفايلك، وإيميلك وسيرتك الذاتية لو ضفتهم، علشان تتواصل معاك.
              </p>

              <button
                type="submit"
                disabled={savingMissingInfo}
                style={{
                  width: "100%",
                  padding: "12px",
                  background: "#14213D",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontWeight: 700,
                  cursor: savingMissingInfo ? "wait" : "pointer",
                  opacity: savingMissingInfo ? 0.7 : 1,
                }}
              >
                {savingMissingInfo ? "جاري الحفظ..." : "كمّل التقديم"}
              </button>
            </form>
          </div>
        </div>
      )}

      {nudgePercent !== null && (
        <PostApplyProfileNudge percent={nudgePercent} onClose={() => setNudgePercent(null)} />
      )}
    </JobCtaContext.Provider>
  );
}