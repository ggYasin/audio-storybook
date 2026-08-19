"use client";

import { useCallback, useEffect, useState } from "react";

export type AppOrientation = "portrait" | "landscape";
export type OrientationLockState = "idle" | "locking" | "locked" | "unsupported";

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: "landscape-primary") => Promise<void>;
  unlock?: () => void;
};

const viewportOrientation = (): AppOrientation =>
  window.matchMedia("(orientation: landscape)").matches ? "landscape" : "portrait";

// Module scope deliberately survives route-level Screen unmounts so the following parent Screen
// can undo fullscreen entered by the child gate without touching fullscreen the user entered.
let childEnteredFullscreen = false;

export function shouldExitChildFullscreen(
  ownedByChild: boolean,
  fullscreenElement: unknown,
  appRoot: unknown,
): boolean {
  return ownedByChild && fullscreenElement === appRoot;
}

/**
 * Kept as a small pure helper for older callers and tests. Child mode no longer uses device
 * attitude to offer competing orientations: landscape is now the product contract.
 */
export function attitudeFrom(
  event: Pick<DeviceOrientationEvent, "gamma" | "beta">,
  current: AppOrientation,
): AppOrientation | null {
  const gamma = event.gamma;
  const beta = event.beta;
  if (gamma == null || beta == null) return null;
  const sideways = Math.abs(gamma);
  const upright = Math.abs(beta);
  if (sideways > 55 && upright < 35) return "landscape";
  if (upright > 55 && sideways < 35) return "portrait";
  return current === "landscape" && sideways > 35 ? "landscape" : null;
}

async function lockLandscape(): Promise<OrientationLockState> {
  const orientation = window.screen?.orientation as LockableOrientation | undefined;
  if (typeof orientation?.lock !== "function") return "unsupported";
  try {
    await orientation.lock("landscape-primary");
    return "locked";
  } catch {
    // Safari and ordinary browser tabs commonly reject this unless the app is installed or is
    // already fullscreen. The portrait gate remains the reliable fallback.
    return "unsupported";
  }
}

/**
 * Tracks the real viewport and enforces the child landscape contract where the platform permits.
 * No CSS transform is used: pointer coordinates, safe areas, and assistive technology therefore
 * agree with what is on screen.
 */
export function useOrientation({ landscapeOnly }: { landscapeOnly: boolean }) {
  const [orientation, setOrientation] = useState<AppOrientation>("portrait");
  const [lockState, setLockState] = useState<OrientationLockState>("idle");

  useEffect(() => {
    const query = window.matchMedia("(orientation: landscape)");
    const sync = () => setOrientation(viewportOrientation());
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    const screenOrientation = window.screen?.orientation as LockableOrientation | undefined;
    if (!landscapeOnly) {
      screenOrientation?.unlock?.();
      if (
        shouldExitChildFullscreen(
          childEnteredFullscreen,
          document.fullscreenElement,
          document.documentElement,
        ) &&
        typeof document.exitFullscreen === "function"
      ) {
        childEnteredFullscreen = false;
        void document.exitFullscreen().catch(() => undefined);
      } else if (!document.fullscreenElement) {
        childEnteredFullscreen = false;
      }
      setLockState("idle");
      return;
    }

    let cancelled = false;
    setLockState("locking");
    void lockLandscape().then((next) => {
      if (!cancelled) setLockState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [landscapeOnly]);

  const requestLandscape = useCallback(async () => {
    setLockState("locking");
    let next = await lockLandscape();

    // Browsers often require fullscreen and orientation locking in the same user gesture.
    if (next !== "locked" && document.fullscreenEnabled && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen({ navigationUI: "hide" });
        childEnteredFullscreen = document.fullscreenElement === document.documentElement;
        next = await lockLandscape();
      } catch {
        // The device can still be turned physically; the gate deliberately remains visible.
      }
    }
    setLockState(next);
  }, []);

  useEffect(() => {
    const releaseOwnership = () => {
      if (!document.fullscreenElement) childEnteredFullscreen = false;
    };
    document.addEventListener("fullscreenchange", releaseOwnership);
    return () => document.removeEventListener("fullscreenchange", releaseOwnership);
  }, []);

  return {
    orientation,
    lockState,
    requestLandscape,
    blocked: landscapeOnly && orientation === "portrait",
  };
}
