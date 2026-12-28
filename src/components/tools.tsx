"use client";

import { useState } from "react";
import type { Dictionary } from "@/lib/i18n";

type T = Dictionary["bx"]["tools"];
const box = "border border-line bg-white p-5";
const inp = "mt-1 w-full border border-line px-2 py-1.5 text-sm";
const n = (s: string) => { const v = Number(String(s).replace(",", ".")); return Number.isFinite(v) ? v : 0; };

function useNum(init: string) {
  const [v, set] = useState(init);
  return [v, n(v), (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value)] as const;
}

function Field({ label, v, on, step = "any" }: { label: string; v: string; on: (e: React.ChangeEvent<HTMLInputElement>) => void; step?: string }) {
  return <label className="block text-xs text-muted">{label}<input type="number" min="0" step={step} value={v} onChange={on} className={inp} /></label>;
}

/** Inside dimensions in cm, door-limited payload (kg) and usable volume (m³). */
const BOXES = [
  { id: "20", l: 589, w: 235, h: 239, kg: 28200, m3: 33.2 },
  { id: "40", l: 1203, w: 235, h: 239, kg: 26700, m3: 67.7 },
  { id: "40HC", l: 1203, w: 235, h: 269, kg: 26500, m3: 76.4 },
];

export function ContainerCalc({ t, lang }: { t: T; lang: string }) {
  const [l, L, sl] = useNum("120"), [w, W, sw] = useNum("80"), [h, H, sh] = useNum("100"), [kg, KG, sk] = useNum("400"), [q, Q, sq] = useNum("40");
  const fit = (b: (typeof BOXES)[number]) => {
    const orient = [[L, W, H], [W, L, H]].map(([a, c, d]) => Math.floor(b.l / (a || 1)) * Math.floor(b.w / (c || 1)) * Math.floor(b.h / (d || 1)));
    const byDims = Math.max(...orient);
    const byKg = KG > 0 ? Math.floor(b.kg / KG) : byDims;
    return Math.max(0, Math.min(byDims, byKg));
  };
  const f = new Intl.NumberFormat(lang);
  return (
    <section className={box} id="container" data-testid="tool-container">
      <h2 className="mb-1 font-semibold">{t.container}</h2>
      <p className="mb-3 text-xs text-muted">{t.containerHint}</p>
      <div className="grid grid-cols-5 gap-2">
        <Field label={t.lengthCm} v={l} on={sl} /><Field label={t.widthCm} v={w} on={sw} /><Field label={t.heightCm} v={h} on={sh} /><Field label={t.weightKg} v={kg} on={sk} /><Field label={t.qty} v={q} on={sq} step="1" />
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="text-xs text-muted"><tr><th className="text-start">{t.box}</th><th className="text-end">{t.fits}</th><th className="text-end">{t.needed}</th></tr></thead>
        <tbody>{BOXES.map((b) => { const k = fit(b); return <tr key={b.id} className="border-t border-line"><td className="py-1">{b.id}&apos; ({f.format(b.m3)} m³, {f.format(b.kg / 1000)} t)</td><td className="text-end">{f.format(k)}</td><td className="text-end font-medium">{k > 0 ? f.format(Math.ceil(Q / k)) : "—"}</td></tr>; })}</tbody>
      </table>
      <p className="mt-2 text-xs text-muted">{t.containerNote}</p>
    </section>
  );
}

export function VolumeCalc({ t, lang }: { t: T; lang: string }) {
  const [l, L, sl] = useNum("120"), [w, W, sw] = useNum("80"), [h, H, sh] = useNum("100"), [kg, KG, sk] = useNum("150"), [q, Q, sq] = useNum("1");
  const m3 = (L * W * H * Q) / 1e6;
  const real = KG * Q;
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const rows = [[t.air, m3 * 1e6 / 6000], [t.express, m3 * 1e6 / 5000], [t.road, m3 * 333], [t.seaLcl, m3 * 1000]] as const;
  return (
    <section className={box} id="volume" data-testid="tool-volume">
      <h2 className="mb-1 font-semibold">{t.volume}</h2>
      <p className="mb-3 text-xs text-muted">{t.volumeHint}</p>
      <div className="grid grid-cols-5 gap-2">
        <Field label={t.lengthCm} v={l} on={sl} /><Field label={t.widthCm} v={w} on={sw} /><Field label={t.heightCm} v={h} on={sh} /><Field label={t.weightKg} v={kg} on={sk} /><Field label={t.qty} v={q} on={sq} step="1" />
      </div>
      <p className="mt-3 text-sm">{t.totalVolume}: <b>{f.format(m3)} m³</b> · {t.realWeight}: <b>{f.format(real)} kg</b></p>
      <table className="mt-2 w-full text-sm"><tbody>{rows.map(([k, v]) => <tr key={k} className="border-t border-line"><td className="py-1">{k}</td><td className="text-end">{f.format(v)} kg</td><td className="text-end font-medium">{t.chargeable}: {f.format(Math.max(v, real))} kg</td></tr>)}</tbody></table>
    </section>
  );
}

/** g CO₂e per tonne-km, well-to-wheel defaults close to GLEC averages. */
const CO2 = { SEA: 16, RAIL: 22, ROAD: 80, AIR: 600 } as const;

export function Co2Calc({ t, lang, modes }: { t: T; lang: string; modes: Record<string, string> }) {
  const [tn, TN, st] = useNum("20"), [km, KM, sk] = useNum("8000");
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  return (
    <section className={box} id="co2" data-testid="tool-co2">
      <h2 className="mb-1 font-semibold">{t.co2}</h2>
      <p className="mb-3 text-xs text-muted">{t.co2Hint}</p>
      <div className="grid grid-cols-2 gap-2"><Field label={t.tonnes} v={tn} on={st} /><Field label={t.km} v={km} on={sk} /></div>
      <table className="mt-3 w-full text-sm"><tbody>{(Object.keys(CO2) as (keyof typeof CO2)[]).map((m) => <tr key={m} className="border-t border-line"><td className="py-1">{modes[m]}</td><td className="text-end text-xs text-muted">{CO2[m]} g/t·km</td><td className="text-end font-medium">{f.format((TN * KM * CO2[m]) / 1e6)} t CO₂e</td></tr>)}</tbody></table>
    </section>
  );
}

export function DemurrageCalc({ t, lang }: { t: T; lang: string }) {
  const [d, D, sd] = useNum("14"), [fr, FR, sf] = useNum("7"), [r1, R1, s1] = useNum("75"), [r2, R2, s2] = useNum("150"), [c, C, sc] = useNum("2");
  const over = Math.max(0, D - FR);
  const first = Math.min(over, 7);
  const cost = (first * R1 + Math.max(0, over - 7) * R2) * C;
  const f = new Intl.NumberFormat(lang, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  return (
    <section className={box} id="demurrage" data-testid="tool-demurrage">
      <h2 className="mb-1 font-semibold">{t.demurrage}</h2>
      <p className="mb-3 text-xs text-muted">{t.demurrageHint}</p>
      <div className="grid grid-cols-5 gap-2">
        <Field label={t.daysAtPort} v={d} on={sd} step="1" /><Field label={t.freeDays} v={fr} on={sf} step="1" /><Field label={t.rate1} v={r1} on={s1} /><Field label={t.rate2} v={r2} on={s2} /><Field label={t.containers} v={c} on={sc} step="1" />
      </div>
      <p className="mt-3 text-sm">{t.overDays}: <b>{over}</b> · {t.cost}: <b data-testid="demurrage-cost">{f.format(cost)}</b></p>
    </section>
  );
}

export function CustomsCalc({ t, lang }: { t: T; lang: string }) {
  const [g, G, sg] = useNum("50000"), [fr, FR, sf] = useNum("3000"), [ins, INS, si] = useNum("200"), [du, DU, sd] = useNum("5"), [va, VA, sv] = useNum("22"), [fee, FEE, sfe] = useNum("100");
  const cv = G + FR + INS;
  const duty = (cv * DU) / 100;
  const vat = ((cv + duty) * VA) / 100;
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  return (
    <section className={box} id="customs" data-testid="tool-customs">
      <h2 className="mb-1 font-semibold">{t.customs}</h2>
      <p className="mb-3 text-xs text-muted">{t.customsHint}</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Field label={t.goodsValue} v={g} on={sg} /><Field label={t.freightToBorder} v={fr} on={sf} /><Field label={t.insurance} v={ins} on={si} /><Field label={t.dutyPct} v={du} on={sd} /><Field label={t.vatPct} v={va} on={sv} /><Field label={t.fee} v={fee} on={sfe} />
      </div>
      <table className="mt-3 w-full text-sm"><tbody>
        <tr className="border-t border-line"><td className="py-1">{t.customsValue}</td><td className="text-end">{f.format(cv)}</td></tr>
        <tr className="border-t border-line"><td className="py-1">{t.duty}</td><td className="text-end">{f.format(duty)}</td></tr>
        <tr className="border-t border-line"><td className="py-1">{t.vat}</td><td className="text-end">{f.format(vat)}</td></tr>
        <tr className="border-t border-line"><td className="py-1">{t.fee}</td><td className="text-end">{f.format(FEE)}</td></tr>
        <tr className="border-t border-line font-semibold"><td className="py-1">{t.totalPay}</td><td className="text-end" data-testid="customs-total">{f.format(duty + vat + FEE)}</td></tr>
      </tbody></table>
    </section>
  );
}

const UNITS = {
  mass: { kg: 1, t: 1000, lb: 0.45359237, short_ton: 907.18474, long_ton: 1016.0469 },
  volume: { m3: 1, l: 0.001, ft3: 0.0283168, bbl: 0.158987, gal: 0.00378541 },
  length: { km: 1, mi: 1.609344, nmi: 1.852 },
} as const;

export function UnitCalc({ t, lang }: { t: T; lang: string }) {
  const [kind, setKind] = useState<keyof typeof UNITS>("mass");
  const [v, V, sv] = useNum("1");
  const [from, setFrom] = useState<string>("t");
  const table = UNITS[kind] as Record<string, number>;
  const base = V * (table[from] ?? 1);
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: 4 });
  return (
    <section className={box} id="units" data-testid="tool-units">
      <h2 className="mb-1 font-semibold">{t.units}</h2>
      <div className="flex flex-wrap gap-2">
        <select value={kind} onChange={(e) => { const k = e.target.value as keyof typeof UNITS; setKind(k); setFrom(Object.keys(UNITS[k])[0]); }} className={inp + " w-auto"} aria-label={t.units}>{Object.keys(UNITS).map((k) => <option key={k} value={k}>{t.kinds[k as keyof typeof t.kinds]}</option>)}</select>
        <input type="number" value={v} onChange={sv} className={inp + " w-32"} aria-label={t.qty} />
        <select value={from} onChange={(e) => setFrom(e.target.value)} className={inp + " w-auto"} aria-label={t.units}>{Object.keys(table).map((u) => <option key={u} value={u}>{u}</option>)}</select>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-1 text-sm">{Object.entries(table).map(([u, k]) => <li key={u} className="border-b border-line py-1">{f.format(base / k)} <span className="text-muted">{u}</span></li>)}</ul>
      <p className="mt-2 text-xs text-muted">{t.teuNote}</p>
    </section>
  );
}
