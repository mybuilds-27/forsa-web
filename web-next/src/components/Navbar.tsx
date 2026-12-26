"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc, onSnapshot, updateDoc, serverTimestamp, Timestamp, type DocumentData } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { AccountType } from "@/lib/accountType";
import { calculateProfileCompletion } from "@/lib/profileCompletion";
import { mergeSeekerContact, seekerContactRef } from "@/lib/seekerContact";
import { refreshPushToken, removePushTokenOnSignOut } from "@/lib/pushNotifications";
import NotificationBell from "./NotificationBell";
import EnableNotificationsButton from "./EnableNotificationsButton";
import EnablePushNudge from "./EnablePushNudge";
import LogoMark from "./LogoMark";

const ADMIN_EMAILS = ["elshoghl27@gmail.com", "mohamedzakaria2727@gmail.com"];

// أقل فترة بين تحديثين لـlastActiveAt لنفس المستخدم — عشان مكتبش على Firestore في كل تحميل
// صفحة، ده بيحصل مرة كل ساعة كحد أقصى لكل مستخدم بدل كل صفحة يفتحها.
const ACTIVITY_UPDATE_INTERVAL_MS = 60 * 60 * 1000;

// آخر وقت قررنا فيه نكتب lastActiveAt لكل uid في التاب ده — حارس إضافي فوق فحص المستند نفسه،
// بيتحدّث بشكل متزامن *قبل* updateDoc. من غيره كان فيه loop: الكتابة بتطلّع snapshot محلي فيه
// lastActiveAt = null (serverTimestamp لسه معلّق)، فالشرط يتحقق تاني ونكتب تاني، وهكذا بلا نهاية
// طول ما التاب مفتوح. على مستوى الموديول (مش state) عشان يفضل ثابت مع إعادة الـrender والتنقل.
const lastActiveWriteByUid = new Map<string, number>();

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [userType, setUserType] = useState<"job_seeker" | "employer" | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userLabel, setUserLabel] = useState("");
  const [employerPlan, setEmployerPlan] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  // الـuid اللي userType فوق وصل ليه من السيرفر (null = لسه بيتحمّل، أو زائر)
  const [typeLoadedFor, setTypeLoadedFor] = useState<string | null>(null);
  // بروفايل الصفحة الحالية لحساب نوعه المحفوظ مختلف عنها (شوف الـeffect تحت)
  const [pageProfile, setPageProfile] = useState<{ uid: string; side: AccountType; exists: boolean; plan: string } | null>(null);
  // null يعني "لسه معرفناش" (مش باحث عن عمل أصلًا، أو لسه بيحمّل) — مبيظهرش أي شارة في
  // الحالة دي، بس لو رقم فعلي وأقل من 100 هيظهر تنبيه الاستكمال.
  const [profileCompletion, setProfileCompletion] = useState<number | null>(null);
  // قايمة الموبايل (≤760px، شوف .site-nav في globals.css): مفتوحة بس على نفس المسار اللي اتفتحت عليه،
  // فأي تنقل لصفحة تانية بيقفلها لوحده من غير effect. على الديسكتوب الزرار مخفي والقايمة مالهاش أي تأثير.
  const [menuOpenPath, setMenuOpenPath] = useState<string | null>(null);
  const menuOpen = menuOpenPath === pathname;
  const navRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // قفل القايمة بضغطة برا الـnav أو بـEscape (والتركيز يرجع لزرار القايمة).
  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(e: PointerEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setMenuOpenPath(null);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setMenuOpenPath(null);
      menuButtonRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    let unsubscribeUserDoc: (() => void) | null = null;
    let unsubscribeEmployerDoc: (() => void) | null = null;
    let unsubscribeSeekerDoc: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeUserDoc?.();
      unsubscribeUserDoc = null;
      unsubscribeEmployerDoc?.();
      unsubscribeEmployerDoc = null;
      unsubscribeSeekerDoc?.();
      unsubscribeSeekerDoc = null;
      // نوع الحساب اللي اشتراكات employers/job_seekers الحالية معمولة عليه — undefined يعني لسه
      // مفيش. بيتصفّر مع كل تغيير في المستخدم (uid جديد)، فالاشتراكات بتتعمل من جديد ساعتها.
      let subscribedType: string | null | undefined = undefined;
      setTypeLoadedFor(null);

      if (!user) {
        setSignedIn(false);
        setUserType(null);
        setIsAdmin(false);
        setEmployerPlan(null);
        setProfileCompletion(null);
        return;
      }
      setSignedIn(true);
      void refreshPushToken(user.uid);
      setUserLabel(user.displayName || user.email || user.phoneNumber || "");
      setIsAdmin(ADMIN_EMAILS.includes(user.email || ""));

      // onSnapshot بدل getDoc (قراءة لمرة واحدة) — أول تسجيل دخول بيكتب users/{uid} من
      // routeAfterAuth في page.tsx بالتوازي مع الاستماع ده، ولو الهيدر قرا قبل ما الكتابة
      // تخلص كان بيتجمّد على النتيجة القديمة (أو الفاضية) لحد ما حد يعمل ريفريش يدوي —
      // بالـonSnapshot أي تحديث لاحق للمستند بيوصل الهيدر أوتوماتيك من غير ريفريش خالص.
      unsubscribeUserDoc = onSnapshot(
        doc(db, "users", user.uid),
        (userDoc) => {
          const type = userDoc.exists() ? userDoc.data().userType || null : null;
          setUserType(type);
          setTypeLoadedFor(user.uid);

          // تحديث lastActiveAt لإحصائيات "المستخدمين النشطين" في لوحة الأدمن — بنستخدم نفس
          // الـsnapshot المشترك ده بدل قراءة إضافية، وبنحدّث بس لو آخر تحديث أقدم من ساعة
          // (أو أول مرة)، عشان منكتبش على Firestore في كل تحميل صفحة. لو المستند لسه ماتكتبش
          // (سباق مع routeAfterAuth وقت أول تسجيل دخول) بنسيب الموضوع للـsnapshot الجاي.
          // مبنقررش الكتابة من لقطة محلية فيها كتابات معلّقة (hasPendingWrites) — دي مش حالة
          // السيرفر لسه. serverTimestamps: "estimate" عشان الـserverTimestamp المعلّق ميرجعش null،
          // والحارس lastActiveWriteByUid بيمنع أكتر من كتابة في الساعة لنفس الـuid في التاب ده.
          if (userDoc.exists() && !userDoc.metadata.hasPendingWrites) {
            const lastActiveAt = userDoc.data({ serverTimestamps: "estimate" }).lastActiveAt as Timestamp | undefined;
            const now = Date.now();
            const lastWriteInTab = lastActiveWriteByUid.get(user.uid);
            const docIsStale = !lastActiveAt || now - lastActiveAt.toMillis() > ACTIVITY_UPDATE_INTERVAL_MS;
            const tabIsStale = lastWriteInTab === undefined || now - lastWriteInTab > ACTIVITY_UPDATE_INTERVAL_MS;
            if (docIsStale && tabIsStale) {
              // بيتسجّل قبل updateDoc ومبيتشالش لو الكتابة فشلت: الفشل بيرجّع snapshot محلي
              // (rollback)، ولو شلنا الحارس كنا هنرجع لنفس الـloop مع أي خطأ دائم زي permission-denied.
              lastActiveWriteByUid.set(user.uid, now);
              updateDoc(doc(db, "users", user.uid), { lastActiveAt: serverTimestamp() }).catch((err) => {
                console.error("[Navbar] فشل تحديث lastActiveAt", err);
              });
            }
          }

          // كل تحديث لمستند users/{uid} (زي lastActiveAt نفسه) كان بيلغي اشتراكات employers/
          // job_seekers ويعملها من جديد = قراءة كاملة زيادة كل مرة. دلوقتي بس لو النوع اتغيّر فعلًا
          // (الـuid ثابت جوه الاستماع ده، وتغييره بيعدّي على onAuthStateChanged فوق اللي بيصفّر كل حاجة).
          if (type === subscribedType) return;
          subscribedType = type;

          unsubscribeEmployerDoc?.();
          unsubscribeEmployerDoc = null;
          unsubscribeSeekerDoc?.();
          unsubscribeSeekerDoc = null;

          if (type === "employer") {
            unsubscribeEmployerDoc = onSnapshot(
              doc(db, "employers", user.uid),
              (employerDoc) => {
                setEmployerPlan(employerDoc.exists() ? employerDoc.data().plan || "free" : "free");
              },
              (err) => {
                console.error("[Navbar] فشل قراءة employers/{uid} لمعرفة الباقة", err);
              }
            );
          } else {
            setEmployerPlan(null);
          }

          // نفس onSnapshot المشترك اللي بيحدد نوع الحساب — بيضيف قراءة job_seekers/{uid} بس
          // لباحث عن شغل، عشان نحسب نسبة اكتمال البروفايل ونعرض تنبيه استكمال دائم في كل
          // صفحات الموقع (مش مربوط بصفحة /seeker بس)، من غير ما نزوّد useEffect منفصل.
          // الهاتف والإيميل والـCV (جزء من نسبة الاكتمال) بقوا في private/contact كمان، فبنسمع
          // للمستندين ونحسب من الدمج (شوف lib/seekerContact.ts). قراءة بس، مفيش أي كتابة هنا.
          if (type === "job_seeker") {
            let publicData: DocumentData | null = null;
            let privateData: DocumentData | null = null;
            let publicLoaded = false;
            const recompute = () => {
              if (!publicLoaded) return;
              setProfileCompletion(calculateProfileCompletion(publicData ? mergeSeekerContact(publicData, privateData) : null));
            };
            const unsubscribePublic = onSnapshot(
              doc(db, "job_seekers", user.uid),
              (seekerDoc) => {
                publicData = seekerDoc.exists() ? seekerDoc.data() : null;
                publicLoaded = true;
                recompute();
              },
              (err) => {
                console.error("[Navbar] فشل قراءة job_seekers/{uid} لحساب نسبة اكتمال البروفايل", err);
              }
            );
            const unsubscribePrivate = onSnapshot(
              seekerContactRef(user.uid),
              (contactDoc) => {
                privateData = contactDoc.exists() ? contactDoc.data() : null;
                recompute();
              },
              (err) => {
                console.error("[Navbar] فشل قراءة job_seekers/{uid}/private/contact لحساب نسبة اكتمال البروفايل", err);
              }
            );
            unsubscribeSeekerDoc = () => {
              unsubscribePublic();
              unsubscribePrivate();
            };
          } else {
            setProfileCompletion(null);
          }
        },
        (err) => {
          console.error("[Navbar] فشل قراءة users/{uid} لمعرفة نوع الحساب", err);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeUserDoc?.();
      unsubscribeEmployerDoc?.();
      unsubscribeSeekerDoc?.();
    };
  }, []);

  // حسابات قديمة عندها البروفايلين مع بعض: /employer و/seeker بيفتحوا لأي حساب عنده بروفايل الصفحة مهما كان userType، فلينكات
  // الصفحة لازم تظهر كمان. قراءة واحدة، وبس لما النوع المحفوظ يكون معروف ومختلف عن الصفحة (الأدمن مستثنى).
  const pageSide: AccountType | null = pathname.startsWith("/seeker") ? "job_seeker" : pathname.startsWith("/employer") ? "employer" : null;
  const otherSideUid = pageSide && !isAdmin && userType !== pageSide ? typeLoadedFor : null;
  const pageProfileKnown = pageProfile !== null && pageProfile.uid === otherSideUid && pageProfile.side === pageSide;
  useEffect(() => {
    if (!otherSideUid || !pageSide || pageProfileKnown) return;
    let active = true;
    getDoc(doc(db, pageSide === "employer" ? "employers" : "job_seekers", otherSideUid))
      .then((snap) => {
        if (active) setPageProfile({ uid: otherSideUid, side: pageSide, exists: snap.exists(), plan: snap.data()?.plan || "free" });
      })
      .catch((err) => console.error("[Navbar] فشل قراءة بروفايل الصفحة الحالية", err));
    return () => {
      active = false;
    };
  }, [otherSideUid, pageSide, pageProfileKnown]);
  const extraSide = pageProfileKnown && pageProfile.exists ? pageSide : null;

  async function handleSignOut() {
    if (auth.currentUser) await removePushTokenOnSignOut(auth.currentUser.uid);
    await signOut(auth);
    router.push("/");
  }

  const isPremium = (extraSide === "employer" ? pageProfile?.plan : employerPlan) === "premium";

  // الهيدر لازم يعكس الصفحة اللي المستخدم واقف فيها دلوقتي، مش آخر دور سجّل بيه دخول —
  // لأن نفس الحساب ممكن يكون عنده بروفايل صاحب عمل وبروفايل باحث عن شغل في نفس الوقت
  // /companies صفحة محايدة: بتقبل عناصر الطرفين (صاحب عمل وباحث) حسب مين الداخل
  const isSeekerContext = pathname.startsWith("/seeker");
  const isEmployerContext = pathname.startsWith("/employer") || pathname.startsWith("/admin");

  const showSeekerItems = (userType === "job_seeker" && !isEmployerContext) || extraSide === "job_seeker";
  const showEmployerItems = (userType === "employer" && !isSeekerContext) || extraSide === "employer";
  const showAdminLink = isAdmin && !isSeekerContext;

  // العنصر الأساسي اللي بيفضل ظاهر في صف الموبايل الواحد (الباقي بيروح في القايمة بنفس ترتيبه):
  // زائر: "سجل كباحث عن شغل" — أدمن: "لوحة الإدارة" — صاحب عمل: "لوحة الشركة" — باحث: "تصفح الوظائف".
  const mobileMain = !signedIn
    ? "seeker-cta"
    : showAdminLink
      ? "admin"
      : showEmployerItems
        ? "employer"
        : showSeekerItems
          ? "seeker"
          : null;
  const mainClass = (key: string) => (mobileMain === key ? "site-nav-main" : undefined);

  // أي لينك أو زرار جوه القايمة المفتوحة بيقفلها (زرار القايمة نفسه ليه onClick لوحده).
  function handleNavClick(e: React.MouseEvent<HTMLElement>) {
    if (!menuOpen) return;
    const target = e.target as Element;
    if (target.closest(".site-nav-menu-button")) return;
    if (target.closest("a, button")) setMenuOpenPath(null);
  }

  return (
    <nav
      ref={navRef}
      id="site-nav"
      className="site-nav"
      data-menu-open={menuOpen ? "true" : "false"}
      onClick={handleNavClick}
      dir="rtl"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 10,
        padding: "12px 20px",
        borderBottom: "1px solid #14213D22",
        background: "#fff",
      }}
    >
      <div className="site-nav-group" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {/* aria-label: تحت 360px نص "الشغل" بيستخبى (globals.css) واللوجو aria-hidden، فده اسم اللينك الوحيد ساعتها. */}
        <Link href="/" className="site-nav-brand" aria-label="الشغل - الرئيسية" style={brandLinkStyle}>
          <LogoMark size={32} />
          <span style={brandTextStyle}>الشغل</span>
        </Link>
        {showSeekerItems && (
          <>
            <Link href="/seeker?tab=jobs" className={mainClass("seeker")} style={linkStyle}>تصفح الوظائف</Link>
            <Link href="/seeker?tab=saved" style={linkStyle}>الوظائف المحفوظة</Link>
            <Link href="/seeker?tab=profile" style={linkStyle}>حسابي</Link>
            <Link href="/seeker?tab=cv" style={linkStyle}>السيرة الذاتية</Link>
          </>
        )}
        {/* مش مربوطة بـshowSeekerItems (يعني مش مقتصرة على صفحات الباحث) — لازم تفضل ظاهرة
            في كل صفحات الموقع طول ما الباحث لسه بروفايله ناقص، وتختفي تلقائيًا لو وصل 100%.
            زرار مش لينك عادي: لازم يفتح فورم التعديل حتى لو المستخدم واقف على /seeker?tab=profile
            بالفعل (Link عادي بنفس الـhref مبيعملش أي navigation جديدة). openEdit=Date.now()
            بيتغيّر مع كل ضغطة، فـOnboardingForm.tsx بيقدر يفرّق "دوسة جديدة" عن مجرد إعادة
            render — شوف useEffect بتاعتها على autoFocusNonce. */}
        {userType === "job_seeker" && profileCompletion !== null && profileCompletion < 100 && (
          <button
            type="button"
            onClick={() => router.push(`/seeker?tab=profile&openEdit=${Date.now()}`)}
            style={{ ...profileNudgeStyle, fontFamily: "inherit", cursor: "pointer" }}
          >
            بياناتك {profileCompletion}% مكتملة — كمّل دلوقتي
          </button>
        )}
        {showEmployerItems && (
          <span style={isPremium ? premiumBadgeStyle : freeBadgeStyle}>
            {isPremium ? "الباقة المدفوعة" : "الباقة المجانية"}
          </span>
        )}
        {showEmployerItems && (
          <>
            <Link href="/employer?tab=company" className={mainClass("employer")} style={linkStyle}>لوحة الشركة</Link>
            <Link href="/employer?tab=postjob" style={linkStyle}>نشر وظيفة جديدة</Link>
            <Link href="/employer?tab=talent" style={linkStyle}>البحث عن كوادر</Link>
          </>
        )}
        {/* مخفي عن الباحث المسجّل دخول بس (عنده "تصفح الوظائف" جوه لوحته، نفس القايمة + تقديم وحفظ) —
            الأدمن مستثنى حتى لو حسابه من نوع job_seeker، والزوار وأصحاب الأعمال بيشوفوه عادي. */}
        {!(userType === "job_seeker" && !isAdmin) && <Link href="/jobs" style={linkStyle}>الوظائف</Link>}
        <Link href="/tools/salary-calculator" style={linkStyle}>حاسبة المرتب</Link>
        <Link href="/articles" style={linkStyle}>مقالات</Link>
        {/* نماذج الموارد البشرية لأصحاب العمل: نفس شرط "الوظائف" فوق (مخفي عن الباحث بس، والأدمن مستثنى) */}
        {!(userType === "job_seeker" && !isAdmin) && <Link href="/hr-templates" style={linkStyle}>نماذج HR</Link>}
        {/* الأوصاف الوظيفية الجاهزة: جنب النماذج وبنفس شرطها */}
        {!(userType === "job_seeker" && !isAdmin) && <Link href="/job-descriptions" style={linkStyle}>نماذج وصف وظيفي</Link>}
        {showAdminLink && <Link href="/admin" className={mainClass("admin")} style={linkStyle}>لوحة الإدارة</Link>}
        {/* أغلفة display: contents (globals.css): على الديسكتوب كأنها مش موجودة. على الموبايل الجرس بيفضل في
            الصف الأول، وزرار تفعيل الإشعارات بيروح في القايمة، والتنبيه العائم (fixed) بيفضل زي ما هو. */}
        {signedIn && <span className="site-nav-bell"><NotificationBell /></span>}
        {signedIn && <span className="site-nav-contents"><EnableNotificationsButton /></span>}
        {signedIn && <span className="site-nav-keep"><EnablePushNudge /></span>}
      </div>

      {signedIn && (
        <div className="site-nav-auth" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "#4A5568" }}>{userLabel}</span>
          <button onClick={handleSignOut} style={signOutStyle}>خروج</button>
        </div>
      )}

      {/* زراير الدخول للزوار مش المسجلين — منقولة من هيدر page.tsx القديم عشان منعملش هيدرين
          فوق بعض على الصفحة الرئيسية. */}
      {!signedIn && (
        <div className="site-nav-auth" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Link href="/register?role=employer" style={employerCtaStyle}>سجّل بشركتك</Link>
          <Link href="/register" className={mainClass("seeker-cta")} style={seekerCtaStyle}>سجل كباحث عن شغل</Link>
        </div>
      )}

      {/* زرار قايمة الموبايل — مخفي على الديسكتوب (.site-nav-menu-button في globals.css). اللينكات كلها بتفضل في
          HTML السيرفر وهي مقفولة (CSS بس، مش شرط render)، فالحالة المقفولة هي نفس الـHTML اللي بيتبعت. */}
      <button
        ref={menuButtonRef}
        type="button"
        className="site-nav-menu-button"
        aria-label="القائمة"
        aria-expanded={menuOpen}
        aria-controls="site-nav"
        onClick={() => setMenuOpenPath(menuOpen ? null : pathname)}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <rect x="2" y="4" width="16" height="2" rx="1" fill="currentColor" />
          <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor" />
          <rect x="2" y="14" width="16" height="2" rx="1" fill="currentColor" />
        </svg>
      </button>
    </nav>
  );
}

const brandLinkStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  textDecoration: "none",
  marginLeft: 6,
};

const brandTextStyle: React.CSSProperties = {
  fontFamily: "var(--font-cairo)",
  fontSize: 17,
  fontWeight: 800,
  color: "#14213D",
};

export const linkStyle: React.CSSProperties = {
  padding: "6px 14px",
  borderRadius: 6,
  textDecoration: "none",
  color: "#14213D",
  fontSize: 14,
  fontWeight: 600,
  border: "1px solid #14213D22",
};

const profileNudgeStyle: React.CSSProperties = {
  padding: "6px 14px",
  borderRadius: 999,
  textDecoration: "none",
  color: "#8A570D",
  background: "rgba(232,163,61,0.2)",
  border: "1px solid #E8A33D",
  fontSize: 13,
  fontWeight: 700,
};

const freeBadgeStyle: React.CSSProperties = { fontSize: 12, background: "#F0EDE3", padding: "3px 10px", borderRadius: 999, fontWeight: 700 };
const premiumBadgeStyle: React.CSSProperties = { fontSize: 12, background: "rgba(232,163,61,0.2)", padding: "3px 10px", borderRadius: 999, fontWeight: 700, color: "#8A570D" };

const signOutStyle: React.CSSProperties = {
  padding: "6px 14px",
  borderRadius: 6,
  border: "1px solid #B03A14",
  color: "#B03A14",
  background: "transparent",
  fontSize: 13,
  cursor: "pointer",
};

const employerCtaStyle: React.CSSProperties = {
  padding: "6px 14px",
  borderRadius: 6,
  border: "1.5px solid #14213D",
  color: "#14213D",
  fontSize: 13,
  fontWeight: 700,
  textDecoration: "none",
};

const seekerCtaStyle: React.CSSProperties = {
  padding: "6px 14px",
  borderRadius: 6,
  border: "none",
  background: "#B03A14",
  color: "#fff",
  fontSize: 13,
  fontWeight: 700,
  textDecoration: "none",
};
