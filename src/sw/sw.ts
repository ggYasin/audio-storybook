/// <reference lib="webworker" />

import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry } from "serwist";
import { CacheFirst, Serwist, NetworkFirst } from "serwist";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (string | PrecacheEntry)[] | undefined;
};

const isOfflinePackageApi = (pathname: string) =>
  /^\/api\/(?:books|readings)\/[^/]+$/.test(pathname);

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
        request.method === "GET" && isOfflinePackageApi(url.pathname),
      handler: new NetworkFirst({
        cacheName: "api-data-v2",
        plugins: [
          {
            cacheWillUpdate: async () => null,
          },
        ],
        networkTimeoutSeconds: 5,
      }),
    },
    // Non-package API data may use ordinary runtime caching without weakening story atomicity.
    {
      matcher: ({ url, request }) =>
        request.method === "GET" &&
        url.pathname.startsWith("/api/") &&
        !url.pathname.startsWith("/api/media/") &&
        !isOfflinePackageApi(url.pathname),
      handler: new NetworkFirst({
        cacheName: "api-runtime-v2",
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
        cacheName: "offline-media-v2",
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
    Promise.all(["offline-media-v1", "api-data-v1"].map((name) => caches.delete(name))).then(
      () => undefined,
    ),
  );
});

serwist.addEventListeners();
