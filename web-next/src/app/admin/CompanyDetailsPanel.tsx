"use client";

import { useEffect, useState } from "react";
import {
  MAX_MONTHLY_JOBS_OVERRIDE,
  adminActionErrorMessage,
  adminGetCompany,
  adminLinkEmployers,
  adminListCompanies,
  adminSetCompanyAgency,
  adminSetCompanyBanned,
  adminSetCompanyLimit,
  adminUnlinkEmployer,
  type CompaniesListResult,
  type CompanySummary,
  type UnlinkEmployerResult,
} from "@/lib/adminEmployers";
import { toolBtnStyle, dangerToolBtnStyle } from "@/lib/jobCardStyles";

// تفاصيل الشركة (حد الوظائف الشهري، المرحلة 2) وإجراءاتها: وكالة، حد مخصص، حظر الشركة، فك ربط حساب.
// بيستخدمه كارت صاحب العمل (EmployersAdminTab.tsx، بعد الضغط على «تفاصيل الشركة») وتاب «الشركات المرتبطة».
// uid = أي حساب في الشركة؛ لو initial مش موجود بيتجاب بـadminGetCompany عند أول عرض بس (مش لكل كارت مع تحميل الصفحة).
// allowLink (كارت صاحب العمل بس): حساب مش مرتبط بيظهرله «ربط بشركة موجودة». قايمة الشركات بتتجاب عند الضغط بس.
// مفيش تليفونات ولا إيميلات — الدوال نفسها مش بترجّعها.

export type CompanyActionEvent =
  | { kind: "summary"; summary: CompanySummary }
  | { kind: "ban"; summary: CompanySummary }
  | { kind: "unban"; summary: CompanySummary }
  | { kind: "unlink"; result: UnlinkEmployerResult };

export function companyPrimaryName(s: CompanySummary): string {
  const primary = s.members.find((m) => m.isPrimary);
  return primary?.companyName.trim() || "(بدون اسم)";
}

// الباقة على مستوى الشركة: مدفوعة لو أي حساب فيها مدفوع (نفس قاعدة الحد على السيرفر)
export function companyPlanLabel(s: CompanySummary): string {
  return s.members.some((m) => m.plan === "premium") ? "مدفوعة" : "مجانية";
}

// قيمة خانة الحد المخصص: فاضية = الافتراضي (null)، أو رقم صحيح من 0 لـ500
export function parseLimitInput(raw: string): { ok: true; value: number | null } | { ok: false } {
  const text = raw.trim();
  if (text === "") return { ok: true, value: null };
  if (!/^\d+$/.test(text)) return { ok: false };
  const value = Number(text);
  return value <= MAX_MONTHLY_JOBS_OVERRIDE ? { ok: true, value } : { ok: false };
}

export default function CompanyDetailsPanel({
  uid,
  initial,
  onEvent,
  allowLink = false,
}: {
  uid: string;
  initial?: CompanySummary;
  onEvent?: (event: CompanyActionEvent) => void;
  allowLink?: boolean;
}) {
  const [summary, setSummary] = useState<CompanySummary | null>(initial ?? null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [limitInput, setLimitInput] = useState(initial?.monthlyJobsOverride != null ? String(initial.monthlyJobsOverride) : "");
  const [linkTargets, setLinkTargets] = useState<CompaniesListResult | null>(null);
  const [linkKey, setLinkKey] = useState("");

  // الـstate بيتغيّر جوه الـpromise بس (مش متزامن جوه الـeffect)
  function fetchSummary() {
    return adminGetCompany(uid).then(
      (s) => {
        applySummary(s);
        onEvent?.({ kind: "summary", summary: s });
      },
      (err) => {
        console.error("adminGetCompany failed", err);
        setLoadError(adminActionErrorMessage(err));
      }
    );
  }

  function retryLoad() {
    setLoadError("");
    void fetchSummary();
  }

  useEffect(() => {
    if (!initial) void fetchSummary();
    // التحميل مرة واحدة عند الفتح بس
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applySummary(s: CompanySummary) {
    setSummary(s);
    setLimitInput(s.monthlyJobsOverride !== null ? String(s.monthlyJobsOverride) : "");
  }

  async function runAction(name: string, action: () => Promise<string>) {
    if (busy !== null) return;
    setBusy(name);
    setMessage(null);
    try {
      setMessage({ ok: true, text: await action() });
    } catch (err) {
      console.error(`Admin company action ${name} failed`, err);
      setMessage({ ok: false, text: adminActionErrorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  if (!summary) {
    return (
      <div style={panelStyle}>
        {loadError ? (
          <>
            <div style={{ fontSize: 13, color: "#B03A14" }}>{loadError}</div>
            <button type="button" onClick={retryLoad} style={{ ...toolBtnStyle, marginTop: 8 }}>
              إعادة المحاولة
            </button>
          </>
        ) : (
          <div style={{ fontSize: 13, color: "#4A5568" }}>جارٍ تحميل بيانات الشركة...</div>
        )}
      </div>
    );
  }

  const s = summary;
  // حساب لوحده (بسجل شركة أو من غيره): نفس التفاصيل + الوكالة والحد المخصص؛ حظر الشركة للحسابات المرتبطة بس
  const solo = s.memberCount <= 1;

  const disabled = busy !== null;
  const primaryName = companyPrimaryName(s);
  const parsedLimit = parseLimitInput(limitInput);
  const limitUnchanged = parsedLimit.ok && parsedLimit.value === s.monthlyJobsOverride;

  function toggleAgency() {
    const next = !s.agency;
    const confirmed = window.confirm(
      next
        ? `هل تريد تحويل شركة "${primaryName}" إلى وكالة توظيف؟ سيصبح حدها الشهري 20 وظيفة، ما لم يكن لها حد مخصص.`
        : `هل تريد إلغاء صفة وكالة التوظيف عن شركة "${primaryName}"؟ سيعود حدها الشهري إلى حد الباقة، ما لم يكن لها حد مخصص.`
    );
    if (!confirmed) return;
    void runAction("agency", async () => {
      const res = await adminSetCompanyAgency(s.companyKey, next);
      applySummary(res);
      onEvent?.({ kind: "summary", summary: res });
      return next ? "تم تحويل الشركة إلى وكالة توظيف." : "تم إلغاء صفة وكالة التوظيف.";
    });
  }

  function saveLimit() {
    if (!parsedLimit.ok) {
      setMessage({ ok: false, text: `الحد المخصص يجب أن يكون رقمًا صحيحًا من 0 إلى ${MAX_MONTHLY_JOBS_OVERRIDE}، أو فارغًا للعودة إلى الحد الافتراضي.` });
      return;
    }
    const value = parsedLimit.value;
    const confirmed = window.confirm(
      value === null
        ? `هل تريد إلغاء الحد المخصص لشركة "${primaryName}" والعودة إلى الحد الافتراضي؟`
        : `هل تريد تعيين حد مخصص لشركة "${primaryName}" قدره ${value} وظيفة شهريًا؟ يحل هذا الحد محل حد الباقة وحد الوكالة.`
    );
    if (!confirmed) return;
    void runAction("limit", async () => {
      const res = await adminSetCompanyLimit(s.companyKey, value);
      applySummary(res);
      onEvent?.({ kind: "summary", summary: res });
      return value === null ? "تمت العودة إلى الحد الافتراضي." : `تم تعيين الحد المخصص: ${value} وظيفة شهريًا.`;
    });
  }

  function toggleCompanyBan() {
    const next = !s.banned;
    const confirmed = window.confirm(
      next
        ? `هل تريد حظر شركة "${primaryName}"؟ سيتم حظر جميع حساباتها (${s.memberCount} حساب)، وإيقاف كل وظائفها النشطة، وتعطيل الحسابات وتسجيل خروجها من كل الأجهزة. الحسابات المحظورة بشكل فردي ستبقى محظورة كما هي.`
        : `هل تريد فك حظر شركة "${primaryName}"؟ سيتم فك حظر الحسابات التي حظرها حظر الشركة فقط (${s.bannedByCompanyCount} حساب)، وإعادة تفعيلها وإرجاع وظائفها غير المنتهية. أي حساب محظور بشكل فردي سيبقى محظورًا.`
    );
    if (!confirmed) return;
    void runAction("ban", async () => {
      const res = await adminSetCompanyBanned(s.companyKey, next);
      applySummary(res);
      if ("membersUnbanned" in res) {
        onEvent?.({ kind: "unban", summary: res });
        return `تم فك حظر الشركة، وفك حظر ${res.membersUnbanned} حساب.`;
      }
      onEvent?.({ kind: "ban", summary: res });
      return `تم حظر الشركة: حُظر ${res.membersBanned} حساب، و${res.alreadyBannedIndividually} حساب كان محظورًا بشكل فردي من قبل.`;
    });
  }

  function unlink(memberId: string, memberName: string) {
    const confirmed = window.confirm(
      `هل تريد فك ربط حساب "${memberName}" من شركة "${primaryName}"؟ سيصبح حسابًا مستقلًا له حد شهري خاص به، ولن يتأثر بإعدادات الشركة بعد ذلك.`
    );
    if (!confirmed) return;
    void runAction(`unlink-${memberId}`, async () => {
      const res = await adminUnlinkEmployer(memberId);
      // الحساب المعروض نفسه اتفك = ملخصه الجديد؛ حساب تاني = نعيد تحميل الشركة
      const next = memberId === uid ? res.account : await adminGetCompany(uid);
      applySummary(next);
      onEvent?.({ kind: "unlink", result: res });
      return res.remainsBanned ? "تم فك الربط، والحساب ما زال محظورًا بشكل فردي." : "تم فك الربط.";
    });
  }

  // companyKey غير الحساب نفسه = مرتبط (حتى لو باقي الحسابات اتمسحت)
  const canLink = allowLink && solo && s.companyKey === uid;
  const linkOptions = (linkTargets?.companies ?? []).filter((c) => c.companyKey !== s.companyKey);

  async function openLink() {
    if (busy !== null) return;
    setBusy("link-list");
    setMessage(null);
    try {
      setLinkTargets(await adminListCompanies());
      setLinkKey("");
    } catch (err) {
      console.error("adminListCompanies failed", err);
      setMessage({ ok: false, text: adminActionErrorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  function linkToCompany() {
    const target = linkOptions.find((c) => c.companyKey === linkKey);
    if (!target) return;
    const targetName = companyPrimaryName(target);
    const confirmed = window.confirm(
      `هل تريد ربط حساب "${primaryName}" بشركة "${targetName}" (${target.memberCount} حساب)؟ سيشترك الحساب معها في حد وظائف شهري واحد، وستظهر الشركة للزوار مرة واحدة.` +
        (target.banned ? " هذه الشركة محظورة، وسيتم حظر الحساب معها." : "")
    );
    if (!confirmed) return;
    void runAction("link", async () => {
      const res = await adminLinkEmployers(target.companyKey, [uid]);
      applySummary(res);
      setLinkTargets(null);
      onEvent?.({ kind: res.membersBanned > 0 ? "ban" : "summary", summary: res });
      return (
        `تم ربط الحساب بشركة "${targetName}" (${res.memberCount} حساب).` +
        (res.membersBanned > 0 ? ` الشركة محظورة، فتم حظر ${res.membersBanned} حساب معها.` : "")
      );
    });
  }

  const primaryHasOthers = s.memberCount > 1;

  return (
    <div style={panelStyle}>
      {solo && (
        <div style={{ fontSize: 13, color: "#4A5568", marginBottom: 8 }}>
          هذا الحساب غير مرتبط بحسابات أخرى. يمكن تحويله إلى وكالة أو تعيين حد مخصص له، والحظر يتم من أزرار الحساب نفسه.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, fontSize: 13 }}>
        <Info label="الحساب الرئيسي" value={primaryName} />
        <Info label="عدد الحسابات المرتبطة" value={String(s.memberCount)} />
        <Info label="الباقة" value={companyPlanLabel(s)} />
        <Info label="الحد الشهري / المستخدم هذا الشهر" value={`${s.limit} / ${s.usedThisMonth}`} />
        <Info label="وكالة توظيف" value={s.agency ? "نعم" : "لا"} />
        <Info label="الحد المخصص" value={s.monthlyJobsOverride !== null ? String(s.monthlyJobsOverride) : "افتراضي"} />
        <Info label="الشركة محظورة" value={s.banned ? "نعم" : "لا"} danger={s.banned} />
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#14213D", marginBottom: 6 }}>حسابات الشركة</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {s.members.map((m) => {
            const name = m.companyName.trim() || "(بدون اسم)";
            const blocked = m.isPrimary && primaryHasOthers;
            return (
              <div key={m.employerId} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
                <span>
                  {name}
                  {m.isPrimary ? " (الحساب الرئيسي)" : ""} · {m.plan === "premium" ? "مدفوعة" : "مجانية"}
                </span>
                {primaryHasOthers && (
                  <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    {blocked && <span style={{ fontSize: 11.5, color: "#4A5568" }}>لا يمكن فك ربط الحساب الرئيسي قبل فك ربط باقي الحسابات.</span>}
                    <button
                      type="button"
                      disabled={disabled || blocked}
                      title={blocked ? "لا يمكن فك ربط الحساب الرئيسي قبل فك ربط باقي الحسابات." : undefined}
                      onClick={() => unlink(m.employerId, name)}
                      style={{ ...toolBtnStyle, padding: "4px 10px", fontSize: 12, ...(blocked ? { opacity: 0.5, cursor: "not-allowed" } : {}) }}
                    >
                      {busy === `unlink-${m.employerId}` ? "جارٍ التنفيذ..." : "فك ربط هذا الحساب"}
                    </button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
        <button type="button" disabled={disabled} onClick={toggleAgency} style={toolBtnStyle}>
          {busy === "agency" ? "جارٍ التنفيذ..." : s.agency ? "إلغاء صفة الوكالة" : "تحويل إلى وكالة توظيف"}
        </button>
        <input
          type="text"
          inputMode="numeric"
          value={limitInput}
          onChange={(e) => setLimitInput(e.target.value)}
          disabled={disabled}
          placeholder="افتراضي"
          aria-label="الحد المخصص"
          style={{ width: 90, padding: "7px 8px", border: `1px solid ${parsedLimit.ok ? "#14213D33" : "#B03A14"}`, borderRadius: 8, fontSize: 13 }}
        />
        <button type="button" disabled={disabled || limitUnchanged} onClick={saveLimit} style={{ ...toolBtnStyle, ...(limitUnchanged ? { opacity: 0.5 } : {}) }}>
          {busy === "limit" ? "جارٍ الحفظ..." : "حفظ الحد المخصص"}
        </button>
        {/* «حظر الشركة» للحسابات المرتبطة بس؛ «فك حظر الشركة» دايمًا لو الشركة محظورة (حتى لو فاضل فيها حساب واحد) */}
        {(s.banned || !solo) && (
          <button type="button" disabled={disabled} onClick={toggleCompanyBan} style={s.banned ? toolBtnStyle : dangerToolBtnStyle}>
            {busy === "ban" ? "جارٍ التنفيذ..." : s.banned ? "فك حظر الشركة" : "حظر الشركة"}
          </button>
        )}
      </div>
      {canLink && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
          {!linkTargets ? (
            <button type="button" disabled={disabled} onClick={() => void openLink()} style={toolBtnStyle}>
              {busy === "link-list" ? "جارٍ تحميل الشركات..." : "ربط بشركة موجودة"}
            </button>
          ) : (
            <>
              {linkOptions.length === 0 ? (
                <span style={{ fontSize: 13, color: "#4A5568" }}>لا توجد شركات أخرى للربط بها.</span>
              ) : (
                <>
                  <select
                    value={linkKey}
                    onChange={(e) => setLinkKey(e.target.value)}
                    disabled={disabled}
                    aria-label="الشركة المراد الربط بها"
                    style={{ padding: "7px 8px", border: "1px solid #14213D33", borderRadius: 8, fontSize: 13, maxWidth: "100%" }}
                  >
                    <option value="">اختر الشركة</option>
                    {linkOptions.map((c) => (
                      <option key={c.companyKey} value={c.companyKey}>
                        {companyPrimaryName(c)} ({c.memberCount} حساب){c.banned ? " - محظورة" : ""}
                      </option>
                    ))}
                  </select>
                  <button type="button" disabled={disabled || !linkKey} onClick={linkToCompany} style={{ ...toolBtnStyle, ...(linkKey ? {} : { opacity: 0.5 }) }}>
                    {busy === "link" ? "جارٍ الربط..." : "تأكيد الربط"}
                  </button>
                </>
              )}
              <button type="button" disabled={disabled} onClick={() => setLinkTargets(null)} style={toolBtnStyle}>
                إلغاء
              </button>
              {linkTargets.truncated && (
                <span style={{ fontSize: 12, color: "#4A5568" }}>يتم عرض أول {linkTargets.companies.length} شركة فقط.</span>
              )}
            </>
          )}
        </div>
      )}
      {!parsedLimit.ok && (
        <div style={{ fontSize: 12, color: "#B03A14", marginTop: 6 }}>
          الحد المخصص يجب أن يكون رقمًا صحيحًا من 0 إلى {MAX_MONTHLY_JOBS_OVERRIDE}، أو فارغًا للعودة إلى الحد الافتراضي.
        </div>
      )}

      {message && (
        <div
          style={{
            marginTop: 10,
            fontSize: 13,
            borderRadius: 8,
            padding: "8px 12px",
            color: message.ok ? "#2F6F4E" : "#B03A14",
            background: message.ok ? "rgba(47,111,78,0.1)" : "#FBEAE3",
          }}
        >
          {message.text}
        </div>
      )}
    </div>
  );
}

function Info({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div style={{ background: danger ? "#FBEAE3" : "#F8F6F0", borderRadius: 8, padding: "6px 10px" }}>
      <div style={{ fontSize: 11.5, color: "#4A5568" }}>{label}</div>
      <div style={{ fontWeight: 700, color: danger ? "#B03A14" : "#14213D" }}>{value}</div>
    </div>
  );
}

const panelStyle: React.CSSProperties = { marginTop: 10, borderTop: "1px solid #14213D1A", paddingTop: 10 };
