"use client";

import { useId, useMemo, useState } from "react";
import { X } from "lucide-react";

export type JelCodeOption = {
  code: string;
  label: string;
  level: number;
  parentCode: string | null;
};

export function JelCodeMultiselect({
  options,
  selected,
  onChange,
  error,
  loading = false,
}: {
  options: JelCodeOption[];
  selected: string[];
  onChange: (codes: string[]) => void;
  error?: string | null;
  loading?: boolean;
}) {
  const inputId = useId();
  const listId = useId();
  const errorId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const matches = useMemo(
    () => filterJelCodes(options, query, selected),
    [options, query, selected],
  );
  const selectedOptions = selected.map(
    (code) =>
      options.find((option) => option.code === code) ?? {
        code,
        label: "Loading description",
        level: 3,
        parentCode: code.slice(0, 2),
      },
  );

  const select = (option: JelCodeOption) => {
    const next = addJelSelection(selected, option.code);
    if (next === selected) return;
    onChange(next);
    setQuery("");
    setActiveIndex(0);
  };

  return (
    <div
      className="grid gap-2"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label className="text-sm font-medium text-stone-800" htmlFor={inputId}>
        JEL classifications
      </label>
      {selectedOptions.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Selected JEL codes">
          {selectedOptions.map((option) => (
            <li
              key={option.code}
              className="inline-flex min-h-8 items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-sm text-emerald-950"
            >
              <span>
                <strong>{option.code}</strong> — {option.label}
              </span>
              <button
                type="button"
                className="grid size-6 shrink-0 place-items-center rounded text-emerald-800 hover:bg-emerald-100"
                aria-label={`Remove ${option.code}`}
                title={`Remove ${option.code}`}
                onClick={() =>
                  onChange(selected.filter((code) => code !== option.code))
                }
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="relative">
        <input
          id={inputId}
          className={
            error
              ? "border-red-500 focus:border-red-600 focus:ring-red-600/20"
              : undefined
          }
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          value={query}
          placeholder={
            loading
              ? "Loading JEL classifications"
              : selected.length >= 5
                ? "Maximum of 5 selected"
                : "Search by code or description"
          }
          disabled={loading || selected.length >= 5}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((index) =>
                Math.min(index + 1, Math.max(matches.length - 1, 0)),
              );
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter" && open && matches[activeIndex]) {
              event.preventDefault();
              select(matches[activeIndex]);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {open && !loading && selected.length < 5 ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto border border-stone-300 bg-white py-1 shadow-lg"
          >
            {matches.length ? (
              matches.map((option, index) => (
                <li
                  id={`${listId}-${option.code}`}
                  key={option.code}
                  role="option"
                  aria-selected={index === activeIndex}
                >
                  <button
                    type="button"
                    className={`w-full px-3 py-2 text-left text-sm ${
                      index === activeIndex
                        ? "bg-stone-100 text-stone-950"
                        : "text-stone-700 hover:bg-stone-50"
                    }`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => select(option)}
                  >
                    <strong>{option.code}</strong> — {option.label}
                  </button>
                </li>
              ))
            ) : (
              <li className="px-3 py-3 text-sm text-stone-600">
                No matching level 3 JEL codes.
              </li>
            )}
          </ul>
        ) : null}
      </div>
      <p className="text-xs text-stone-600">{selected.length} of 5 selected</p>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function filterJelCodes(
  options: JelCodeOption[],
  query: string,
  selected: string[],
) {
  const needle = query.trim().toLowerCase();
  return options
    .filter(
      (option) =>
        option.level === 3 &&
        !selected.includes(option.code) &&
        (!needle ||
          option.code.toLowerCase().includes(needle) ||
          option.label.toLowerCase().includes(needle)),
    )
    .sort((left, right) => left.code.localeCompare(right.code))
    .slice(0, 40);
}

export function addJelSelection(selected: string[], code: string) {
  if (selected.length >= 5 || selected.includes(code)) return selected;
  return [...selected, code];
}
