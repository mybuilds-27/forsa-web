// Start of the current month in Cairo time (Africa/Cairo), whatever the user's device time zone.
// Uses Intl.DateTimeFormat.formatToParts instead of parsing a date string, because string parsing differs between browsers (e.g. Safari).
function cairoParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute"), s: get("second") };
}

function cairoOffsetMs(date: Date): number {
  const p = cairoParts(date);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function startOfCairoMonth(now: Date = new Date()): Date {
  const p = cairoParts(now);
  const monthStartAsUtc = Date.UTC(p.y, p.m - 1, 1);
  const firstGuess = monthStartAsUtc - cairoOffsetMs(now);
  return new Date(monthStartAsUtc - cairoOffsetMs(new Date(firstGuess)));
}
