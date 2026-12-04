// Dates travel as ISO strings (YYYY-MM-DD) in the school's own calendar, never as JS Date midnight UTC.

export const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

export const monthStart = (day: string) => day.slice(0, 8) + "01";

export function monthEnd(day: string) {
  const [y, m] = parts(day);
  return iso(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());
}

export function addMonths(day: string, n: number) {
  const [y, m] = parts(day);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

export function addDays(day: string, n: number) {
  const [y, m, d] = parts(day);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** ISO weekday: Monday = 1 … Sunday = 7 (same as Postgres isodow, used by the weekly_offs setting). */
export function isoDow(day: string) {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

export function fmt(day: string, lang: string, opts: Intl.DateTimeFormatOptions) {
  const [y, m, d] = parts(day);
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { ...opts, timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** "greet.morning" | "greet.afternoon" | "greet.evening" for the current hour in the school's timezone. */
export function greetingKey(timeZone: string) {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  return hour < 12 ? "greet.morning" : hour < 17 ? "greet.afternoon" : "greet.evening";
}
