"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { BottomSheet } from "./overlays";
import { CTAButton } from "./ui";
import { Num, Banner } from "./forms";
import { toEnDigits } from "@/lib/persian";
import { t } from "@/lib/strings";

/**
 * Parent gate (B0): a one-digit + one-digit sum the parent must answer to enter parent mode.
 * A casual guard to keep a child out of edit mode — NOT a security boundary (that's the sign-in).
 * On success, navigate to /parent.
 */
export function ParentGate({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [challenge, setChallenge] = useState({ a: 3, b: 5 });
  const [answer, setAnswer] = useState("");
  const [wrong, setWrong] = useState(false);

  const newChallenge = () =>
    setChallenge({ a: 1 + Math.floor(Math.random() * 8), b: 1 + Math.floor(Math.random() * 8) });

  // Fresh challenge each time the sheet opens.
  useEffect(() => {
    if (open) {
      newChallenge();
      setAnswer("");
      setWrong(false);
    }
  }, [open]);

  const expected = useMemo(() => challenge.a + challenge.b, [challenge]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseInt(toEnDigits(answer.trim()), 10);
    if (value === expected) {
      onClose();
      router.push("/parent");
    } else {
      setWrong(true);
      setAnswer("");
      newChallenge();
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col items-center gap-4 pb-2 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-full bg-fill-2 text-accent-2">
          <ShieldCheck className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold text-ink">{t.enterParentMode}</h2>

        <div className="flex items-center justify-center gap-2 font-display text-3xl font-extrabold text-ink">
          <Num>{challenge.a}</Num>
          <span>+</span>
          <Num>{challenge.b}</Num>
          <span>{t.gateEquals}</span>
          <span className="text-accent-2">{t.gateQuestionMark}</span>
        </div>

        <input
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          inputMode="numeric"
          autoFocus
          aria-label={t.answer}
          className="h-14 w-28 rounded-[16px] border-2 border-field-border bg-cream/40 text-center font-display text-2xl font-bold text-ink outline-none focus:border-accent"
        />

        {wrong && <Banner>{t.gateWrong}</Banner>}

        <CTAButton type="submit" className="mt-1">
          {t.confirm}
        </CTAButton>
      </form>
    </BottomSheet>
  );
}
