/** The complete API surface allowed to enter private offline Cache Storage. */
export type OfflineApiCacheKind = "package" | "library";

export function offlineApiCacheKind(pathname: string): OfflineApiCacheKind | null {
  if (/^\/api\/(?:books|readings)\/[^/]+$/.test(pathname)) return "package";
  if (
    pathname === "/api/books" ||
    pathname === "/api/groups" ||
    pathname === "/api/progress" ||
    /^\/api\/groups\/[^/]+$/.test(pathname)
  ) {
    return "library";
  }
  return null;
}
