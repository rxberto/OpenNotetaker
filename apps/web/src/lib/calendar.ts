/**
 * Calendar exports for deadlines and tasks (all-day events). Pure functions, safe on client and
 * server: an .ics file (RFC 5545) or a Google Calendar "add event" link the user confirms.
 * Nothing is ever created in anyone's calendar without them opening and saving it.
 */

export interface CalendarItem {
  /** Stable id, so re-importing or a subscribed feed updates instead of duplicating. */
  uid: string;
  title: string;
  /** YYYY-MM-DD (all-day unless `time` is set). */
  date: string;
  /** HH:MM local time: a timed event (a meeting) instead of an all-day one. */
  time?: string;
  /** Length of a timed event (default 60). */
  durationMin?: number;
  description?: string;
  url?: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "YYYY-MM-DD" + "HH:MM" + minutes → local "YYYYMMDDTHHMMSS" start and end (floating time). */
export function timedRange(date: string, time: string, minutes = 60): [string, string] | null {
  if (!ISO_DAY.test(date) || !HH_MM.test(time)) return null;
  const start = new Date(`${date}T${time}:00Z`);
  const end = new Date(start.getTime() + minutes * 60_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 19).replace(/[-:]/g, "");
  return [fmt(start), fmt(end)];
}

const compactDay = (date: string) => date.replaceAll("-", "");
function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** RFC 5545 text escaping (backslash, ; , and newlines). */
export function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Folds content lines at 75 octets (UTF-8 safe), continuation lines start with a space. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines carry the leading space
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function buildIcs(
  items: CalendarItem[],
  opts: { name: string; now?: Date; refreshHours?: number },
): string {
  const stamp = (opts.now ?? new Date())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OpenNotetaker//Deadlines//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(opts.name)}`,
    ...(opts.refreshHours
      ? [
          `REFRESH-INTERVAL;VALUE=DURATION:PT${opts.refreshHours}H`,
          `X-PUBLISHED-TTL:PT${opts.refreshHours}H`,
        ]
      : []),
  ];
  for (const item of items) {
    if (!ISO_DAY.test(item.date)) continue;
    const description = [item.description, item.url].filter(Boolean).join("\n");
    const timed = item.time ? timedRange(item.date, item.time, item.durationMin) : null;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.uid.replace(/[^\w.@-]/g, "")}@opennotetaker`,
      `DTSTAMP:${stamp}`,
      ...(timed
        ? [`DTSTART:${timed[0]}`, `DTEND:${timed[1]}`]
        : [
            `DTSTART;VALUE=DATE:${compactDay(item.date)}`,
            `DTEND;VALUE=DATE:${compactDay(nextDay(item.date))}`,
          ]),
      `SUMMARY:${icsEscape(item.title)}`,
      ...(description ? [`DESCRIPTION:${icsEscape(description)}`] : []),
      ...(item.url ? [`URL:${item.url}`] : []),
      timed ? "TRANSP:OPAQUE" : "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(icsFold).join("\r\n")}\r\n`;
}

/** "Add to Google Calendar" link (opens a pre-filled event the user saves or discards). */
export function googleCalendarUrl(item: CalendarItem): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: item.title,
    dates: (() => {
      const timed = item.time ? timedRange(item.date, item.time, item.durationMin) : null;
      return timed
        ? `${timed[0]}/${timed[1]}`
        : `${compactDay(item.date)}/${compactDay(nextDay(item.date))}`;
    })(),
    details: [item.description, item.url].filter(Boolean).join("\n\n"),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Calendar uid of a follow-up meeting, from its content (title, date, time), never its position:
 * a re-analysis that reorders the list can't make "Add" create a different meeting than the one
 * the user confirmed. FNV-1a, 8 hex chars. Pure.
 */
export function meetingUid(
  recordingId: string,
  m: { title: string; date: string | null; time: string | null },
): string {
  let h = 0x811c9dc5;
  for (const ch of `${m.title}|${m.date ?? ""}|${m.time ?? ""}`) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `meeting-${recordingId}-${h.toString(16).padStart(8, "0")}`;
}
