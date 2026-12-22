"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { WORLD_LAND } from "@/data/world-land";
import { MAP_H, MAP_W, ROUTES, fleetAt, project, routePaths, type ShipPosition, type ShipType } from "@/lib/fleet";

export type VesselMapText = {
  title: string; text: string; demo: string; atSea: string; pick: string; speed: string; knots: string; route: string;
  cargo: string; eta: string; hours: string; days: string; flag: string; homePort: string; toFreight: string;
  types: Record<ShipType, string>;
};

const COLOR: Record<ShipType, string> = {
  container: "#5fb2ff", tanker: "#ff9f43", bulk: "#ffd166", roro: "#c792ea", lng: "#4ee6b5", general: "#ffffff",
};

const flagEmoji = (cc: string) => String.fromCodePoint(...[...cc.toUpperCase()].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

/** World map with the demo fleet moving along shipping lanes; click a ship for its card. */
export function VesselMap({ lang, tx }: { lang: string; tx: VesselMapText }) {
  const box = useRef<HTMLElement>(null);
  const [now, setNow] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      if (t - last > 50) {
        last = t;
        setNow(Date.now());
      }
      raf = requestAnimationFrame(tick);
    };
    // Ships move only while the map is on screen; with "reduce motion" on they stand where they are.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const watch = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (!e.isIntersecting) return;
      if (still) setNow(Date.now());
      else raf = requestAnimationFrame(tick);
    });
    if (box.current) watch.observe(box.current);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, []);

  const fleet = useMemo(() => (now === null ? [] : fleetAt(now)), [now]);
  const routePathsById = useMemo(() => new Map(ROUTES.map((r) => [r.id, routePaths(r)])), []);
  const activeName = hover ?? picked;
  const active = fleet.find((f) => f.ship.name === activeName) ?? null;
  const card = fleet.find((f) => f.ship.name === picked) ?? fleet.find((f) => f.ship.name === hover) ?? null;
  const types = Object.keys(COLOR) as ShipType[];

  return (
    <section ref={box} className="relative mt-14 overflow-hidden border border-black bg-[radial-gradient(ellipse_at_30%_20%,#1d3a78_0%,#0e1f48_55%,#081534_100%)] text-white">
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6 sm:px-10 sm:pt-8">
        <div>
          <h2 className="font-hull font-bold text-[34px] uppercase leading-none tracking-[0.08em] sm:text-[48px]">{tx.title}</h2>
          <p className="mt-2 max-w-3xl text-[15px] text-white/75">{tx.text}</p>
        </div>
        <div className="sm:text-right">
          <div className="font-hull font-bold text-[40px] leading-none">{fleet.length || "—"}</div>
          <div className="text-xs uppercase tracking-widest text-white/60">{tx.atSea}</div>
        </div>
      </div>

      <div className="relative mt-4">
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="block h-auto w-full" role="img" aria-label={tx.title} onClick={() => setPicked(null)}>
          <defs>
            <filter id="vm-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.2" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          {/* graticule */}
          <g stroke="#ffffff" strokeOpacity="0.06" strokeWidth="0.6">
            {Array.from({ length: 11 }, (_, i) => -150 + i * 30).map((lon) => <line key={`m${lon}`} x1={project(0, lon)[0]} x2={project(0, lon)[0]} y1="0" y2={MAP_H} />)}
            {[-45, -30, -15, 0, 15, 30, 45, 60, 75].map((lat) => <line key={`p${lat}`} x1="0" x2={MAP_W} y1={project(lat, 0)[1]} y2={project(lat, 0)[1]} />)}
          </g>
          <path d={WORLD_LAND} fill="#2c4482" stroke="#6f8fd6" strokeOpacity="0.55" strokeWidth="0.6" />
          {/* lanes */}
          <g fill="none" strokeLinecap="round">
            {ROUTES.map((r) => {
              const on = active?.route.id === r.id;
              return routePathsById.get(r.id)!.map((d, i) => (
                <path key={`${r.id}${i}`} d={d} stroke={on ? COLOR[active!.ship.type] : "#9cc8ff"} strokeOpacity={on ? 0.95 : 0.22} strokeWidth={on ? 1.8 : 0.9} strokeDasharray={on ? undefined : "3 3"} />
              ));
            })}
          </g>
          {/* ships */}
          {fleet.map((f) => <ShipMark key={f.ship.name} f={f} on={f.ship.name === activeName} onPick={setPicked} onHover={setHover} />)}
        </svg>

        {card && <ShipCard f={card} lang={lang} tx={tx} onClose={() => setPicked(null)} />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 px-6 py-4 sm:px-10">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs uppercase tracking-wider text-white/80">
          {types.map((t) => (
            <li key={t} className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR[t], boxShadow: `0 0 6px ${COLOR[t]}` }} />{tx.types[t]}</li>
          ))}
        </ul>
        <p className="text-xs text-white/55">{tx.pick} · {tx.demo}</p>
      </div>
    </section>
  );
}

function ShipMark({ f, on, onPick, onHover }: { f: ShipPosition; on: boolean; onPick: (n: string) => void; onHover: (n: string | null) => void }) {
  const [x, y] = project(f.lat, f.lon);
  const c = COLOR[f.ship.type];
  return (
    <g transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`} className="cursor-pointer"
      onClick={(e) => { e.stopPropagation(); onPick(f.ship.name); }}
      onMouseEnter={() => onHover(f.ship.name)} onMouseLeave={() => onHover(null)}>
      <circle r="9" fill="transparent" />
      {on && <circle r="7" fill="none" stroke={c} strokeWidth="1"><animate attributeName="r" values="4;11;4" dur="1.6s" repeatCount="indefinite" /><animate attributeName="opacity" values="1;0;1" dur="1.6s" repeatCount="indefinite" /></circle>}
      <path d="M5,0 L-3.5,-2.8 L-2,0 L-3.5,2.8 Z" fill={c} filter="url(#vm-glow)" transform={`rotate(${f.heading.toFixed(0)}) scale(${on ? 1.8 : 1.3})`} />
      {on && (
        <text x="8" y="-6" fill="#fff" fontSize="9" fontWeight="700" letterSpacing="0.08em" className="font-hull" style={{ paintOrder: "stroke" }} stroke="#081534" strokeWidth="2.5">{f.ship.name}</text>
      )}
    </g>
  );
}

function ShipCard({ f, lang, tx, onClose }: { f: ShipPosition; lang: string; tx: VesselMapText; onClose: () => void }) {
  const ru = lang === "ru";
  const from = ru ? f.route.fromRu : f.route.from, to = ru ? f.route.toRu : f.route.to;
  const [a, b] = f.outbound ? [from, to] : [to, from];
  const eta = f.etaHours >= 48 ? `${Math.round(f.etaHours / 24)} ${tx.days}` : `${f.etaHours} ${tx.hours}`;
  return (
    <div className="relative mx-3 mb-3 border border-white/25 bg-[#081534]/90 text-sm shadow-2xl backdrop-blur sm:absolute sm:right-6 sm:top-4 sm:mx-0 sm:mb-0 sm:w-[290px]">
      {/* hull: the ship's name painted in large white letters, home port below */}
      <div className="relative overflow-hidden px-4 pb-3 pt-4" style={{ background: "linear-gradient(180deg,#1b2b4d 0%,#14213d 68%,#8e1b1b 68%,#6d1414 100%)" }}>
        <div className="absolute inset-0 opacity-25" style={{ backgroundImage: "repeating-linear-gradient(90deg,transparent 0 58px,#000 58px 59px),repeating-linear-gradient(0deg,transparent 0 22px,#000 22px 23px)" }} />
        <button onClick={onClose} className="absolute right-2 top-1 text-lg text-white/70 hover:text-white" aria-label="×">×</button>
        <div className="relative font-hull font-bold text-[30px] uppercase leading-none tracking-[0.06em] text-white drop-shadow">{f.ship.name}</div>
        <div className="relative mt-1 text-[11px] font-bold uppercase tracking-[0.3em] text-white/90">{f.ship.port}</div>
        <div className="relative mt-5 text-[10px] text-white/80">{flagEmoji(f.ship.flag)} {tx.types[f.ship.type]}</div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 px-4 py-3 text-white/90">
        <dt className="text-white/55">{tx.route}</dt><dd>{a} → {b}</dd>
        <dt className="text-white/55">{tx.cargo}</dt><dd>{ru ? f.ship.cargo.ru : f.ship.cargo.en}</dd>
        <dt className="text-white/55">{tx.speed}</dt><dd>{f.ship.knots} {tx.knots}</dd>
        <dt className="text-white/55">{tx.eta}</dt><dd>{eta}</dd>
      </dl>
      <div className="h-1 bg-white/10"><div className="h-1" style={{ width: `${Math.round((f.outbound ? f.progress : 1 - f.progress) * 100)}%`, background: COLOR[f.ship.type] }} /></div>
      <Link href={`/${lang}/freight`} className="block bg-brand px-4 py-2 text-center text-white transition hover:bg-[#003eff]">{tx.toFreight}</Link>
    </div>
  );
}
