/// <reference lib="webworker" />

import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry } from "serwist";
import { Serwist, NetworkFirst, CacheFirst } from "serwist";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (string | PrecacheEntry)[] | undefined;
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [

    // API GET routes (Groups, Books, Readings, Readers) -> NetworkFirst with fallback to cache
    {
      matcher: ({ url }) => url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/media/"),
      handler: new NetworkFirst({
        cacheName: "api-data-v1",
        plugins: [
          {
            cacheWillUpdate: async ({ response }) => {
              if (response && response.status === 200) return response;
              return null;
            },
          },
        ],
        networkTimeoutSeconds: 5,
      }),
    },
    // Media files -> CacheFirst (populated explicitly via Offline Store download manager)
    {
      matcher: ({ url }) => url.pathname.startsWith("/api/media/"),
      handler: new NetworkFirst({
        cacheName: "offline-media-v1",
        networkTimeoutSeconds: 10,
        plugins: [
          {
            // Don't auto-cache network responses — only the download manager
            // populates this cache via Cache.put(). Prevents un-tracked
            // storage growth from casual browsing.
            cacheWillUpdate: async () => {
              return null;
            },
          },
        ],
      }),
    },
    ...defaultCache,
  ],
});

serwist.addEventListeners();
