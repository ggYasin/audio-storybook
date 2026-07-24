"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { Screen, Content, CTAButton, SecondaryButton } from "@/components/ui";
import { t } from "@/lib/strings";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log exception to client console
    console.error("Unhandled error caught by boundary:", error);
  }, [error]);

  return (
    <Screen mode="child">
      <Content className="flex flex-col items-center justify-center text-center py-16 px-6">
        <div className="mb-6 grid h-20 w-20 place-items-center rounded-full bg-danger-bg text-danger-text">
          <AlertCircle className="h-10 w-10" />
        </div>

        <h1 className="font-display text-2xl font-bold text-ink mb-2">
          {t.errorTitle}
        </h1>

        <p className="text-muted text-base max-w-xs mb-8">
          {t.errorHint}
        </p>

        <div className="flex flex-col gap-3 w-full max-w-xs">
          <CTAButton onClick={reset}>
            {t.retry}
          </CTAButton>

          <Link href="/" className="w-full">
            <SecondaryButton>
              {t.back}
            </SecondaryButton>
          </Link>
        </div>
      </Content>
    </Screen>
  );
}
