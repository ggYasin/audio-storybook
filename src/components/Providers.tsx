"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ImpersonationBanner } from "@/components/admin/ImpersonationBanner";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (failureCount) => {
              if (typeof navigator !== "undefined" && !navigator.onLine) return false;
              return failureCount < 1;
            },
            refetchOnWindowFocus: true,
            networkMode: "offlineFirst",
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <ImpersonationBanner />
      {children}
    </QueryClientProvider>
  );
}
