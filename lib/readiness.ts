// Workout readiness: how I felt going into a session. Client-safe.
export const READINESS = ["green", "yellow", "red"] as const;
export type Readiness = (typeof READINESS)[number];

export const READINESS_META: Record<Readiness, { label: string; hint: string; color: string }> = {
  green: { label: "Green", hint: "Fresh, go heavy", color: "#5E8365" },
  yellow: { label: "Yellow", hint: "A bit tired, still have energy", color: "#C29A3E" },
  red: { label: "Red", hint: "Very sore", color: "#B4574B" },
};
