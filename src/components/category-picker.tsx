"use client";
import { useId, useMemo, useRef, useState } from "react";

export type CategoryOption = { id: string; name: string; /** "Section › Group" above it */ path: string; hs?: string; unit?: string; level: number };

const clean = (s: string) => s.toLowerCase().replace(/ё/g, "е");
const MAX = 60;

/**
 * Category field for about a thousand kinds of goods: type a word or an HS code and pick from the list.
 * The chosen id goes to the form as `name`; `onPick` lets the form fill the unit and the HS code.
 */
export function CategoryPicker({ name, options, defaultValue = "", required, placeholder, empty, className, onPick }: {
  name: string; options: CategoryOption[]; defaultValue?: string; required?: boolean; placeholder: string; empty: string; className?: string; onPick?: (o: CategoryOption, input: HTMLInputElement) => void;
}) {
  const start = options.find((o) => o.id === defaultValue);
  const [value, setValue] = useState(start?.id ?? "");
  const [text, setText] = useState(start?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const listId = useId();

  const found = useMemo(() => {
    // Nothing typed (or the field shows the current choice): the sections, as a starting point.
    const words = value ? [] : clean(text).split(/\s+/).filter(Boolean);
    if (!words.length) return options.filter((o) => o.level === 0);
    return options
      .flatMap((o) => {
        const n = clean(o.name);
        if (!words.every((w) => n.includes(w) || clean(o.path).includes(w) || (/^\d{4,}$/.test(w) && o.hs && (w.startsWith(o.hs) || o.hs.startsWith(w))))) return [];
        return [{ o, s: (n.startsWith(words[0]) ? 4 : n.includes(words[0]) ? 2 : 0) + (o.level === 2 ? 1 : 0) }];
      })
      .sort((a, b) => b.s - a.s)
      .slice(0, MAX)
      .map((x) => x.o);
  }, [options, text, value]);

  const pick = (o: CategoryOption) => {
    setValue(o.id);
    setText(o.name);
    setOpen(false);
    field.current?.setCustomValidity("");
    if (field.current) onPick?.(o, field.current);
  };
  const chosen = options.find((o) => o.id === value);

  return (
    <span className="relative block">
      <input type="hidden" name={name} value={value} />
      <input
        ref={field}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        required={required}
        value={text}
        placeholder={placeholder}
        className={className}
        data-testid="category-picker"
        onFocus={(e) => { setOpen(true); setActive(0); e.currentTarget.select(); }}
        onBlur={(e) => {
          setOpen(false);
          // Text without a choice is not a category: the browser says so before the form is sent.
          e.currentTarget.setCustomValidity(text && !value ? empty : "");
        }}
        onChange={(e) => { setText(e.target.value); setValue(""); setActive(0); setOpen(true); e.currentTarget.setCustomValidity(e.target.value ? empty : ""); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(Math.max(i + (e.key === "ArrowDown" ? 1 : -1), 0), Math.max(found.length - 1, 0)));
          } else if (e.key === "Enter" && open && found[active] && !value) {
            e.preventDefault();
            pick(found[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {chosen?.path && !open && <span className="mt-1 block text-xs font-normal text-slate-500">{chosen.path}</span>}
      {open && (
        <span id={listId} role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 block max-h-72 overflow-y-auto border border-slate-300 bg-white text-sm font-normal text-slate-900 shadow-xl">
          {found.length === 0 && <span className="block px-3 py-2 text-slate-500">{empty}</span>}
          {found.map((o, i) => (
            // mousedown: before the field loses focus and the list closes.
            <span key={o.id} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(o); }} className={`block cursor-pointer px-3 py-2 ${i === active ? "bg-slate-100" : "hover:bg-slate-50"}`}>
              {o.name}
              {(o.path || o.hs) && <span className="block text-xs text-slate-500">{[o.path, o.hs].filter(Boolean).join(" · ")}</span>}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
