import { TIME_ZONE } from "./business.ts";

const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, ...options });
const TIME = format({ hour: "numeric", minute: "2-digit" });
const EXACT = format({ hour: "numeric", minute: "2-digit", second: "2-digit" });
const DAY = format({ month: "short", day: "numeric" });
const DATE = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const NOW = format({ weekday: "long", hour: "numeric", minute: "2-digit" });
const small = (text: string) =>
  text.replace(" AM", " am").replace(" PM", " pm").replace(/\s/g, " ");

/** All times are shown as they are in Denver. */
export const clock = (date: Date) => small(TIME.format(date));
export const exactClock = (date: Date) => small(EXACT.format(date));
export const weekdayClock = (date: Date) => small(NOW.format(date)).replace(" at ", ", ");

/** "Today, 8:12 am", "Yesterday, 8:47 pm" or "Dec 22, 9:03 pm". */
export function when(date: Date, now = new Date()): string {
  const day = DATE.format(date);
  if (day === DATE.format(now)) return `Today, ${clock(date)}`;
  if (day === DATE.format(now.getTime() - 86_400_000)) return `Yesterday, ${clock(date)}`;
  return `${DAY.format(date)}, ${clock(date)}`;
}
export const took = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} seconds`);
