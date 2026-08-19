/// <reference lib="webworker" />

import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry } from "serwist";
import { CacheFirst, Serwist, NetworkFirst } from "serwist";
import { offlineApiCacheKind } from "@/lib/offline-routes";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (string | PrecacheEntry)[] | undefined;
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [

    // Stable story-detail URLs fall back to the explicitly published atomic package. Successful
    // browsing responses are deliberately not written here: doing so could pair a new DTO with
    // the previous revision's media.
    {
      matcher: ({ url, request }) =>
        request.method === "GET" && offlineApiCacheKind(url.pathname) === "package",
      handler: new NetworkFirst({
        cacheName: "api-data-v3",
        plugins: [
          {
            cacheWillUpdate: async () => null,
          },
        ],
        networkTimeoutSeconds: 5,
      }),
    },
    // Only explicitly approved child-library data may use ordinary runtime caching.
    {
      matcher: ({ url, request }) =>
        request.method === "GET" && offlineApiCacheKind(url.pathname) === "library",
      handler: new NetworkFirst({
        cacheName: "api-runtime-v3",
        plugins: [
          {
            cacheWillUpdate: async ({ response }) =>
              response?.status === 200 ? response : null,
          },
        ],
        networkTimeoutSeconds: 5,
      }),
    },
    // Explicitly downloaded assets stay pinned to their package revision. A cache miss still
    // reaches the network, but ordinary browsing is never added to this managed cache.
    {
      matcher: ({ url, request }) =>
        request.method === "GET" && url.pathname.startsWith("/api/media/"),
      handler: new CacheFirst({
        cacheName: "offline-media-v3",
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

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all(
      [
        "offline-media-v1",
        "api-data-v1",
        "offline-media-v2",
        "api-data-v2",
        "api-runtime-v2",
      ].map((name) => caches.delete(name)),
    ).then(() => undefined),
  );
});

serwist.addEventListeners();
