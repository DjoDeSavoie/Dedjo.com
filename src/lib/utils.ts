import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Défilement doux, sauf si la personne a demandé à réduire les animations. */
export const defilement = (): ScrollBehavior =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/**
 * Marges latérales des pages publiques : 16 px sur téléphone, 32 px à partir de 768 px.
 * Mêmes valeurs que le padding de « container » (tailwind.config.ts) : à modifier aux deux endroits.
 */
export const MARGES_PAGE = "px-4 md:px-8";
