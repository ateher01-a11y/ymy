"use client";

import { useEffect, useState } from "react";
import type { CityGroup } from "@/lib/city-groups";

const loaded = new Map<string, CityGroup[]>();
const loading = new Map<string, Promise<CityGroup[] | null>>();

/** One request per language for all pickers on the page; a failed one is retried by the next picker or focus. */
function load(lang: string) {
  let p = loading.get(lang);
  if (!p) {
    p = fetch(`/api/cities/${lang}`)
      .then((r) => (r.ok ? (r.json() as Promise<CityGroup[]>) : Promise.reject(new Error(String(r.status)))))
      .then((g) => (loaded.set(lang, g), g))
      .catch(() => (loading.delete(lang), null));
    loading.set(lang, p);
  }
  return p;
}

/**
 * Options of a city picker. The page's HTML holds only the chosen city; the full list (180+ cities) comes from
 * /api/cities once the browser is idle, or at once when the visitor reaches for a picker.
 */
export function CityList({ lang, selected }: { lang: string; selected: { id: string; label: string } | null }) {
  const [groups, setGroups] = useState<CityGroup[] | null>(null);

  useEffect(() => {
    let alive = true;
    const start = () => {
      const ready = loaded.get(lang);
      if (ready) return setGroups(ready);
      load(lang).then((g) => {
        if (!alive || !g) return;
        setGroups(g);
        stop();
      });
    };
    const touch = (e: Event) => {
      if (e.target instanceof HTMLSelectElement) start();
    };
    const stop = () => {
      document.removeEventListener("pointerover", touch);
      document.removeEventListener("focusin", touch);
    };
    document.addEventListener("pointerover", touch);
    document.addEventListener("focusin", touch);
    // Safari has no requestIdleCallback.
    const idle = typeof window.requestIdleCallback === "function";
    const timer = idle ? window.requestIdleCallback(start, { timeout: 3000 }) : window.setTimeout(start, 1000);
    return () => {
      alive = false;
      stop();
      if (idle) window.cancelIdleCallback(timer);
      else window.clearTimeout(timer);
    };
  }, [lang]);

  // The chosen city stays as its own first option, so the select keeps its value when the list arrives.
  return (
    <>
      {selected && <option value={selected.id}>{selected.label}</option>}
      {groups?.map((g) => (
        <optgroup key={g.name} label={g.name}>
          {g.cities.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </optgroup>
      ))}
    </>
  );
}
