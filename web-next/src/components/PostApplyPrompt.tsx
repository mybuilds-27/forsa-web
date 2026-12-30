"use client";

import type { PostApplyPromptState } from "@/lib/profileNudge";
import ApplyDetailsModal from "./ApplyDetailsModal";
import PostApplyProfileNudge from "./PostApplyProfileNudge";

type Props = { prompt: PostApplyPromptState | null; onClose: () => void; onSaved?: () => void };

// اللي بيظهر بعد التقديم: خانات ناقصة من الأربعة → ApplyDetailsModal، وإلا تنبيه الاكتمال العادي (postApplyPrompt)
export default function PostApplyPrompt({ prompt, onClose, onSaved }: Props) {
  if (!prompt) return null;
  if (prompt.type === "nudge") return <PostApplyProfileNudge percent={prompt.percent} onClose={onClose} />;
  return <ApplyDetailsModal missing={prompt.missing} alreadyShared={prompt.alreadyShared} onClose={onClose} onSaved={onSaved} />;
}
