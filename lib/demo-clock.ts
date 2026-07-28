export const DEMO_NOW = "2026-07-27T09:00:00+03:00";
export const DEMO_TIME_ZONE = "Europe/Minsk";

export function getDemoNow(): Date {
  return new Date(DEMO_NOW);
}
