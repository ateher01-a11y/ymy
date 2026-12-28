"use client";

import { useEffect } from "react";

/** Remembers the product in the "recently viewed" cookie (newest first, 12 at most). */
export function SeenTracker({ id }: { id: string }) {
  useEffect(() => {
    const m = /(?:^|; )ymy_seen=([^;]*)/.exec(document.cookie);
    const ids = (m ? decodeURIComponent(m[1]) : "").split(".").filter((x) => x && x !== id);
    document.cookie = `ymy_seen=${[id, ...ids].slice(0, 12).join(".")}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
  }, [id]);
  return null;
}
