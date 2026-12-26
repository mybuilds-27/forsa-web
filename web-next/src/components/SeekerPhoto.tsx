"use client";

import { useState } from "react";

type Props = {
  src: string | null | undefined;
  alt: string;
  style: React.CSSProperties;
};

// صورة الباحث في لوحة صاحب العمل والأدمن. لو اللينك مبيفتحش (الباحث غيّر صورته فالملف القديم اتمسح) مبيتعرضش حاجة، نفس
// الشكل من غير صورة. الفشل متسجّل على اللينك نفسه، فأول ما يوصل لينك جديد (البروفايل الحي) الصورة بتتعرض تاني.
export default function SeekerPhoto({ src, alt, style }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || src === failedSrc) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- روابط Firebase Storage خام، زي باقي الصور في الموقع
    <img src={src} alt={alt} onError={() => setFailedSrc(src)} style={style} />
  );
}
