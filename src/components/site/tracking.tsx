import type { Dictionary, Locale } from "@/lib/i18n";
import { osmEmbed } from "@/lib/tracking";

type Ev = { id: string; ref: string; mode: string | null; status: string; location: string | null; lat: number | null; lon: number | null; eta: Date | null; note: string | null; source: string; createdAt: Date };

/** Cargo timeline, newest first, with the last known position on a map. */
export function TrackingView({ events, lang, dict }: { events: Ev[]; lang: Locale; dict: Dictionary }) {
  const x = dict.bx.track;
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "medium" });
  const sorted = [...events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const pts = [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).filter((e) => e.lat != null && e.lon != null).map((e) => ({ lat: e.lat!, lon: e.lon! }));
  const map = osmEmbed(pts);
  const eta = sorted.find((e) => e.eta)?.eta;
  const last = sorted[0];
  return (
    <div className="space-y-3" data-testid="tracking-view">
      {last && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span><span className="text-muted">{x.now}:</span> <b data-testid="tracking-status">{x.statuses[last.status as keyof typeof x.statuses] ?? last.status}</b>{last.location ? ` · ${last.location}` : ""}</span>
          {eta && <span><span className="text-muted">ETA:</span> <b data-testid="tracking-eta">{day.format(eta)}</b></span>}
        </div>
      )}
      {map && <iframe src={map} title={x.map} className="h-64 w-full border border-line" loading="lazy" data-testid="tracking-map" />}
      <ol className="space-y-2 border-s-2 border-brand/40 ps-4">
        {sorted.map((e) => (
          <li key={e.id} className="text-sm">
            <div className="font-medium">{x.statuses[e.status as keyof typeof x.statuses] ?? e.status}{e.location ? ` · ${e.location}` : ""}</div>
            <div className="text-xs text-muted">
              {when.format(e.createdAt)} · {e.ref}{e.mode ? ` · ${dict.bx.track.modes[e.mode as keyof typeof dict.bx.track.modes] ?? e.mode}` : ""} · {x.sources[e.source as keyof typeof x.sources] ?? e.source}
              {e.eta ? ` · ETA ${day.format(e.eta)}` : ""}
            </div>
            {e.note && <div className="text-xs text-slate-600">{e.note}</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}
