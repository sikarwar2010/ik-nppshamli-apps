"use client"

import { useSyncExternalStore } from "react"

const noopSubscribe = () => () => {}

function readTaxQuery(): string {
  const tax = new URLSearchParams(window.location.search).get("tax")
  return tax === "water" || tax === "property" ? `?tax=${tax}` : ""
}

/**
 * Keeps a "pay only this tax" choice (?tax=water | ?tax=property) while the
 * citizen moves search → dues → pay. Read from the URL on the client (empty on
 * the server), so static pages need no Suspense boundary. Returns "" or "?tax=…".
 */
export function useTaxChoiceQuery(): string {
  return useSyncExternalStore(noopSubscribe, readTaxQuery, () => "")
}
