/**
 * Icons of the site header, drawn after the old PNG files (/img/lupa, star1, cart, accaunt, bars, m1–m3, star2).
 * Inline, so the browser doesn't preload nine small pictures before the page's own content.
 */
type Props = { className?: string; label?: string };
const a11y = (label?: string) => (label ? { role: "img", "aria-label": label } : { "aria-hidden": true });

export function SearchIcon({ className, label }: Props) {
  return (
    <svg viewBox="0 0 19 19" fill="none" stroke="#8893b8" strokeWidth="1.2" className={className} {...a11y(label)}>
      <circle cx="10.5" cy="8.5" r="7.7" /><path d="M5 14 .6 18.4" />
    </svg>
  );
}

export function StarIcon({ className, label }: Props) {
  return (
    <svg viewBox="0 0 28 26.5" fill="#9fafda" stroke="#000" strokeWidth="1" className={className} {...a11y(label)}>
      <path d="m14 1.3 3.9 8.2 9 1.1-6.6 6.2 1.7 8.9L14 21.3l-8 4.4 1.7-8.9L1.1 10.6l9-1.1z" />
    </svg>
  );
}

export function CartIcon({ className, label }: Props) {
  return (
    <svg viewBox="0 0 27 25.5" fill="none" stroke="#15181f" strokeWidth="1.2" className={className} {...a11y(label)}>
      <path d="M0 .9h1.6c1.3 0 2.3.8 2.6 2.100l2.7 11.600c.3 1.3 1.3 2.1 2.6 2.100h12.300c1.2 0 2.2-.8 2.5-1.900L26.3 6H5" /><circle cx="8.8" cy="22" r="2.7" /><circle cx="21.2" cy="22" r="2.7" />
    </svg>
  );
}

export function AccountIcon({ className, label }: Props) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="#000" strokeWidth="2" className={className} {...a11y(label)}>
      <circle cx="24" cy="24" r="23" fill="#9fafda" /><circle cx="24" cy="21" r="9.5" /><path d="M10.5 42.500C11.5 34 17 30.5 24 30.500S36.5 34 37.5 42.5" />
    </svg>
  );
}

export function BarsIcon({ className }: Props) {
  return (
    <svg viewBox="0 0 40 28" stroke="#fff" strokeWidth="4" className={className} aria-hidden>
      <path d="M0 2h40M0 14h40M0 26h40" />
    </svg>
  );
}

/** Outline of a round seal with `n` teeth, in a 24×24 box. */
function seal(n: number, inner: number) {
  return Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? inner : 12;
    const a = (Math.PI * i) / n - Math.PI / 2;
    return `${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}
const SEAL_ROUND = seal(16, 10.8);
const SEAL_SHARP = seal(14, 9.6);

export function HitIcon({ className }: Props) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#f75934" /><path fill="#fff" d="M12 18.200C8 15 5.9 13 5.9 10.600c0-1.9 1.4-3.3 3.2-3.3 1.2 0 2.3.6 2.9 1.6.6-1 1.7-1.6 2.9-1.6 1.8 0 3.2 1.4 3.2 3.3 0 2.4-2.1 4.4-6.1 7.600z" />
    </svg>
  );
}

export function PromoIcon({ className }: Props) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <polygon points={SEAL_ROUND} fill="#3cb06c" />
      <g fill="none" stroke="#fff" strokeWidth="1.3"><circle cx="9" cy="9.3" r="1.9" /><circle cx="15" cy="14.7" r="1.9" /><path d="m15.6 7-7.2 10" /></g>
    </svg>
  );
}

export function NewIcon({ className, tilted = false }: Props & { tilted?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <polygon points={tilted ? SEAL_SHARP : SEAL_ROUND} fill={tilted ? "#0095ff" : "#5aafff"} />
      <text x="12" y="14.6" textAnchor="middle" fontSize="8" fill="#fff" transform={tilted ? "rotate(-28 12 12)" : undefined}>new</text>
    </svg>
  );
}
