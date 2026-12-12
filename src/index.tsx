"use client";
import { useSyncExternalStore } from "react";
import { ReviewLauncher } from "./launcher.js";
import type { MacInput } from "./local-mic.js";
import type { Review } from "./delivery.js";
export type { Review } from "./delivery.js";
export type PointReviewProps = {
  pathname?: string;
  macInput?: MacInput;
  harnesses?: boolean;
  onSubmit?: (review: Review) => void;
};
function isLocalDev() {
  try {
    return (
      (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
      window.top === window.self &&
      ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
    );
  } catch {
    return false;
  }
}
const subscribe = () => () => {};
const serverSnapshot = () => false;
export function PointReview(props: PointReviewProps) {
  const enabled = useSyncExternalStore(subscribe, isLocalDev, serverSnapshot);
  return enabled ? <ReviewLauncher {...props} /> : null;
}
