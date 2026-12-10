"use client"

import * as React from "react"

const SIZES = [
  { value: "normal", label: "A", name: "Normal text size" },
  { value: "large", label: "A+", name: "Larger text" },
  { value: "larger", label: "A++", name: "Largest text" },
] as const
type Size = (typeof SIZES)[number]["value"]
const KEY = "site-text-size"
const EVENT = "site-text-size-change"

function readSize(): Size {
  try {
    const saved = window.localStorage.getItem(KEY)
    return SIZES.some((s) => s.value === saved) ? (saved as Size) : "normal"
  } catch {
    return "normal" // storage blocked: default size
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener("storage", onChange)
  }
}

/**
 * Text size for readers who need larger type (GIGW / WCAG 1.4.4). The choice
 * is a per-browser convenience kept in localStorage when available.
 */
export function TextSizeControl() {
  const size = React.useSyncExternalStore(subscribe, readSize, () => "normal" as Size)

  React.useEffect(() => {
    if (size === "normal") document.documentElement.removeAttribute("data-text-size")
    else document.documentElement.setAttribute("data-text-size", size)
  }, [size])

  const choose = (next: Size) => {
    try {
      window.localStorage.setItem(KEY, next)
    } catch {
      /* ignore: the size still changes for this page view below */
      document.documentElement.setAttribute("data-text-size", next)
    }
    window.dispatchEvent(new Event(EVENT))
  }

  return (
    <div role="group" aria-label="Text size" className="flex items-center gap-0.5">
      {SIZES.map((s) => (
        <button
          key={s.value}
          type="button"
          onClick={() => choose(s.value)}
          aria-pressed={size === s.value}
          aria-label={s.name}
          className="inline-flex min-h-8 min-w-8 items-center justify-center rounded px-1.5 text-xs font-semibold text-white/85 hover:bg-white/10 hover:text-white aria-pressed:bg-white/15 aria-pressed:text-white"
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}
