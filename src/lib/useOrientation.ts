"use client";

/**
 * Orientation for an installed app rather than a web page.
 *
 * The rule: **the viewport is the single source of truth for layout**. The app never rotates
 * itself with a transform and never keeps a layout that disagrees with the screen — the previous
 * build did both, which is why a "landscape" reader still laid out as a portrait column.
 *
 * Instead the screen orientation is locked (auto-rotate off). Turning the device therefore changes
 * nothing on its own; the motion sensor notices, and a rotate button appears in the corner. Press
 * it and the app locks to that orientation for real, so the viewport — and with it the layout —
 * follows. This is the pattern video players use.
 *
 * Where locking is unavailable (iOS Safari, desktop) there is nothing to opt into: the viewport
 * already follows the device, so no button is offered and layout simply tracks the viewport.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export type AppOrientation = "portrait" | "landscape";

const STORAGE_KEY = "qeseh-orientation";
/** How long the offer stays on screen before it stops nagging. */
const SUGGESTION_TIMEOUT_MS = 8000;
/** The device must rest in the new attitude this long, so a wobble is not a request to rotate. */
const TILT_HOLD_MS = 450;
/** Past this tilt the device is clearly being held the other way; between the two is ambiguous. */
const TILT_ON_DEG = 55;
const TILT_OFF_DEG = 35;

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: "portrait-primary" | "landscape-primary") => Promise<void>;
  unlock?: () => void;
};

const viewportOrientation = (): AppOrientation =>
  window.matchMedia("(orientation: landscape)").matches ? "landscape" : "portrait";

async function lockOrientation(orientation: AppOrientation): Promise<boolean> {
  const target = window.screen?.orientation as LockableOrientation | undefined;
  if (typeof target?.lock !== "function") return false;
  try {
    await target.lock(orientation === "portrait" ? "portrait-primary" : "landscape-primary");
    return true;
  } catch {
    // Browsers restrict locking to installed/fullscreen apps. Treat that as "not available".
    return false;
  }
}

const readStored = (): AppOrientation => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "landscape" ? "landscape" : "portrait";
  } catch {
    return "portrait";
  }
};

/**
 * Physical attitude from the accelerometer, independent of the (locked) screen orientation.
 * `gamma` is the left/right tilt and `beta` the front/back tilt; a device lying flat gives small
 * values for both, which is deliberately reported as "unknown" rather than guessed at.
 */
export function attitudeFrom(
  event: Pick<DeviceOrientationEvent, "gamma" | "beta">,
  current: AppOrientation,
): AppOrientation | null {
  const gamma = event.gamma ?? 0;
  const beta = event.beta ?? 0;
  const sideways = Math.abs(gamma);
  const upright = Math.abs(beta);
  // Hysteresis: leaving an orientation needs a bigger tilt than staying in it.
  if (sideways > TILT_ON_DEG && upright < TILT_OFF_DEG) return "landscape";
  if (upright > TILT_ON_DEG && sideways < TILT_OFF_DEG) return "portrait";
  return current === "landscape" && sideways > TILT_OFF_DEG ? "landscape" : null;
}

export function useOrientation({ rotatable }: { rotatable: boolean }) {
  const [orientation, setOrientation] = useState<AppOrientation>("portrait");
  const [suggestion, setSuggestion] = useState<AppOrientation | null>(null);
  const [lockAvailable, setLockAvailable] = useState(false);

  const orientationRef = useRef<AppOrientation>("portrait");
  const holdTimer = useRef<number | null>(null);
  const dismissTimer = useRef<number | null>(null);

  orientationRef.current = orientation;

  // Layout always tracks the real viewport.
  useEffect(() => {
    const query = window.matchMedia("(orientation: landscape)");
    const sync = () => setOrientation(viewportOrientation());
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const clearSuggestion = useCallback(() => {
    setSuggestion(null);
    if (dismissTimer.current) window.clearTimeout(dismissTimer.current);
    dismissTimer.current = null;
  }, []);

  // Apply the stored preference on entry. Whether that call succeeds also tells us whether this
  // context can lock at all, so we never offer a button that would do nothing.
  useEffect(() => {
    let cancelled = false;
    void lockOrientation(rotatable ? readStored() : "portrait").then((locked) => {
      if (!cancelled) setLockAvailable(locked);
    });
    return () => {
      cancelled = true;
    };
  }, [rotatable]);

  useEffect(() => {
    if (!rotatable || !lockAvailable) return;
    const onDeviceOrientation = (event: DeviceOrientationEvent) => {
      const attitude = attitudeFrom(event, orientationRef.current);
      if (!attitude || attitude === orientationRef.current) {
        if (holdTimer.current) {
          window.clearTimeout(holdTimer.current);
          holdTimer.current = null;
        }
        return;
      }
      if (holdTimer.current) return;
      holdTimer.current = window.setTimeout(() => {
        holdTimer.current = null;
        setSuggestion(attitude);
        if (dismissTimer.current) window.clearTimeout(dismissTimer.current);
        dismissTimer.current = window.setTimeout(() => setSuggestion(null), SUGGESTION_TIMEOUT_MS);
      }, TILT_HOLD_MS);
    };

    window.addEventListener("deviceorientation", onDeviceOrientation);
    return () => {
      window.removeEventListener("deviceorientation", onDeviceOrientation);
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
      if (dismissTimer.current) window.clearTimeout(dismissTimer.current);
      holdTimer.current = null;
      dismissTimer.current = null;
    };
  }, [lockAvailable, rotatable]);

  const apply = useCallback(() => {
    const target = suggestion;
    clearSuggestion();
    if (!target) return;
    void lockOrientation(target).then((locked) => {
      if (!locked) return;
      try {
        window.localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // A private-mode storage failure must not block the rotation itself.
      }
    });
  }, [clearSuggestion, suggestion]);

  return { orientation, suggestion, apply, dismiss: clearSuggestion };
}
