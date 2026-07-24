import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Screen, Content, SecondaryButton } from "@/components/ui";
import { t } from "@/lib/strings";

export default function NotFoundPage() {
  return (
    <Screen mode="child">
      <Content className="flex flex-col items-center justify-center text-center py-16 px-6">
        <div className="mb-6 grid h-20 w-20 place-items-center rounded-full bg-fill-2 text-muted">
          <BookOpen className="h-10 w-10" />
        </div>

        <h1 className="font-display text-2xl font-bold text-ink mb-2">
          {t.pageNotFound}
        </h1>

        <p className="text-muted text-base max-w-xs mb-8">
          {t.pageNotFoundHint}
        </p>

        <div className="w-full max-w-xs">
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
