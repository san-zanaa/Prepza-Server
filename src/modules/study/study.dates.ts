import { DAY_MS } from "./study.schemas.js";

export function dayFormatter(timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (instant: number) => {
    const parts = formatter.formatToParts(instant);
    const year = parts.find(({ type }) => type === "year")?.value.padStart(4, "0");
    const month = parts.find(({ type }) => type === "month")?.value;
    const day = parts.find(({ type }) => type === "day")?.value;
    return `${year}-${month}-${day}`;
  };
}

export function shiftDay(dateKey: string, days: number): string {
  return new Date(Date.parse(dateKey) + days * DAY_MS).toISOString().slice(0, 10);
}

export function splitSession(start: number, end: number, seconds: number, timezone: string) {
  const dateAt = dayFormatter(timezone);
  const elapsed = end - start;
  if (elapsed / DAY_MS > seconds) {
    // Sparse sessions can span years. Visit only instants that receive credit.
    const byDate = new Map<string, number>();
    for (let second = 0; second < seconds; second += 1) {
      const instant = start + Math.ceil((second + 0.5) * elapsed / seconds) - 1;
      const dateKey = dateAt(instant);
      byDate.set(dateKey, (byDate.get(dateKey) ?? 0) + 1);
    }
    return Array.from(byDate, ([dateKey, seconds]) => ({ dateKey, seconds }));
  }
  const days = [];
  let instant = start;
  let allocated = 0;
  while (instant < end) {
    const dateKey = dateAt(instant);
    let low = instant + 1;
    let high = Math.min(end, instant + 36 * 3600_000);
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (dateAt(middle) === dateKey) low = middle + 1;
      else high = middle;
    }
    instant = low;
    const cumulative = Math.round(seconds * (instant - start) / elapsed);
    if (cumulative > allocated) days.push({ dateKey, seconds: cumulative - allocated });
    allocated = cumulative;
  }
  return days;
}
