"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GOVERNORATES, GOVERNORATE_CITIES, SPECIALIZATION_OPTIONS } from "@/lib/constants";
import { JOB_TYPE_LABELS } from "@/lib/jobCardStyles";

const inputStyle: React.CSSProperties = {
  flex: "2 1 220px",
  padding: 10,
  border: "1px solid #ccc",
  borderRadius: 8,
  fontSize: 14,
  fontFamily: "inherit",
};

const selectStyle: React.CSSProperties = { ...inputStyle, flex: "1 1 150px" };

export default function JobsFilterBar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get("q") || "");
  // اختيارات الموبايل (≤760px) اللي لسه متطبّقتش: بتتحفظ هنا لحد ما يدوس "بحث". null = مفيش حاجة معلّقة، والقيم
  // المعروضة هي اللي في الـURL. بتتصفّر مع كل تطبيق، فبعد التنقل القيم بترجع تيجي من الـURL الجديد.
  const [pending, setPending] = useState<Record<string, string> | null>(null);
  const valueOf = (key: string) => (pending && key in pending ? pending[key] : searchParams.get(key) || "");
  const governorate = valueOf("governorate");
  const cities = governorate ? GOVERNORATE_CITIES[governorate] || [] : [];

  // بنعدّل الـURL مباشرة (مش form عادي) عشان الصفحة تفضل قابلة للفهرسة والمشاركة — كل
  // فلترة بتبقى رابط مستقل بدل ما تتخزن في state داخلي بس. نفس الـquery params في الحالتين (موبايل وديسكتوب).
  // أي اختيارات معلّقة بتدخل مع التطبيق (لو الشاشة اتوسّعت فوق 760px وهي معلّقة، أول تغيير بيطبّقها كلها).
  function applyFilters(overrides: Record<string, string>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries({ ...pending, ...overrides })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    setPending(null);
    const qs = params.toString();
    router.push(qs ? `/jobs?${qs}` : "/jobs");
  }

  // على الموبايل كل قايمة كانت بتعمل تنقل أول ما تختار منها، فالمستخدم مكانش بيلحق يختار باقي الفلاتر.
  // تحت 760px (نفس breakpoint الـnavbar) الاختيار بيتحفظ في الفورم ويتطبّق مع "بحث"؛ فوقه بيتطبّق على طول زي الأول.
  function changeFilter(changes: Record<string, string>) {
    if (window.matchMedia("(max-width: 760px)").matches) setPending((prev) => ({ ...prev, ...changes }));
    else applyFilters(changes);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    applyFilters({ q });
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        padding: 16,
        background: "#fff",
        border: "1px solid #14213D22",
        borderRadius: 14,
        marginBottom: 20,
      }}
    >
      <input
        type="text"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="دوّر عن وظيفة (مثال: محاسب، مبيعات...)"
        style={inputStyle}
      />
      <select
        value={governorate}
        onChange={(e) => changeFilter({ governorate: e.target.value, city: "" })}
        style={selectStyle}
      >
        <option value="">كل المحافظات</option>
        {GOVERNORATES.map((g) => (
          <option key={g} value={g}>{g}</option>
        ))}
      </select>
      <select
        value={valueOf("city")}
        onChange={(e) => changeFilter({ city: e.target.value })}
        disabled={!governorate}
        style={selectStyle}
      >
        {governorate ? (
          <>
            <option value="">كل المدن/المناطق</option>
            {cities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </>
        ) : (
          <option value="">اختار محافظة الأول</option>
        )}
      </select>
      <select
        value={valueOf("jobType")}
        onChange={(e) => changeFilter({ jobType: e.target.value })}
        style={selectStyle}
      >
        <option value="">كل أنواع الدوام</option>
        {Object.entries(JOB_TYPE_LABELS).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <select
        value={valueOf("specialization")}
        onChange={(e) => changeFilter({ specialization: e.target.value })}
        style={selectStyle}
      >
        <option value="">كل التخصصات</option>
        {SPECIALIZATION_OPTIONS.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      <button
        type="submit"
        style={{
          flex: "1 1 100px",
          padding: 10,
          border: "none",
          borderRadius: 8,
          background: "#14213D",
          color: "#fff",
          fontSize: 14,
          fontWeight: 700,
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        🔍 بحث
      </button>
    </form>
  );
}
