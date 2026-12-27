import type { CSSProperties } from "react";
import { onColor } from "./theme";
// Fixed accent colours for cards across the app; they sit beside the institution theme
// to break up plain white surfaces. Course colours are a subset, so a course maps to a tone.
export const TONES = {
  red: "#b3261e",
  orange: "#b4520a",
  yellow: "#e0a800",
  green: "#17794f",
  teal: "#0b7a75",
  blue: "#1c63b8",
  purple: "#6a3d9a",
  pink: "#b8306f",
  brown: "#6f4527",
  slate: "#37474f",
} as const;
export type Tone = keyof typeof TONES;
export const isTone = (value: unknown): value is Tone =>
  typeof value === "string" && value in TONES;
// CSS variables a card reads: the tone, and readable text on top of it.
export function toneStyle(tone: Tone) {
  const color = TONES[tone] ?? TONES.blue;
  return {
    "--tone": color,
    "--on-tone": onColor(color),
  } as CSSProperties;
}
