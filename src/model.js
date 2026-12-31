export const lists = {
  general: 'General',
  homework: 'Homework',
  guitar: 'Guitar',
  trumpet: 'Trumpet',
  bass: 'Bass Guitar',
  'double-bass': 'Double Bass',
  drums: 'Drums',
  piano: 'Piano',
};
export const zone = 'Australia/Adelaide';
const dayFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const today = (now = new Date()) => dayFormat.format(now);
export function dateOf(key) {
  return new Date(key + 'T12:00:00Z');
}
export const keyOf = (d) => d.toISOString().slice(0, 10);
export function shift(key, days) {
  return keyOf(new Date(+dateOf(key) + days * 86400000));
}
export const distance = (a, b) => (dateOf(b) - dateOf(a)) / 86400000;
export function monthShift(key, delta) {
  const d = dateOf(key),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + delta);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  d.setUTCDate(Math.min(day, last.getUTCDate()));
  return keyOf(d);
}
export const fmt = (key, options = { day: 'numeric', month: 'short' }) =>
  dateOf(key).toLocaleDateString('en-AU', { ...options, timeZone: 'UTC' });
export const time = (value) =>
  /^(?:[01]\d|2[0-3]):[0-5]\d/.test(value)
    ? (+value.slice(0, 2) % 12 || 12) +
      value.slice(2, 5) +
      (+value.slice(0, 2) < 12 ? ' am' : ' pm')
    : 'All day';
export function done(note, day = today()) {
  return !!note.completed_on && (!note.daily || note.completed_on === day);
}
export const nameOf = (c) =>
  [c.first_name, c.last_name].filter(Boolean).join(' ');
export function entries(value, kind) {
  const fallback = kind === 'phone' ? 'mobile' : 'home';
  let lines = value || '';
  if (typeof lines === 'string' && lines.startsWith('['))
    try {
      const a = JSON.parse(lines);
      if (Array.isArray(a)) lines = a;
    } catch {}
  if (!Array.isArray(lines)) lines = String(lines).split('\n');
  return lines
    .map((item) => {
      if (item?.value)
        return { label: item.label || fallback, value: String(item.value) };
      const m = String(item).match(
        /^(home|work|mobile|school|company|other)[:|]\s*(.*)$/i,
      );
      return m
        ? { label: m[1].toLowerCase(), value: m[2] }
        : { label: fallback, value: String(item || '') };
    })
    .filter((x) => x.value.trim());
}
// Work in calendar days, so DST cannot change the iteration count.
// Start at the nearest plausible occurrence instead of scanning from creation.
export function occurrences(event, from, until) {
  if (
    !event.date ||
    event.date > until ||
    !Number.isFinite(+dateOf(event.date))
  )
    return [];
  const result = [],
    start = event.date,
    span = Math.max(0, distance(start, event.end_date || start));
  const earliest = shift(from, -span),
    rule = event.repeat_rule;
  const days = rule === 'daily' ? 1 : rule === 'weekly' ? 7 : 0,
    months = rule === 'monthly' ? 1 : rule === 'yearly' ? 12 : 0;
  const diff =
    (+earliest.slice(0, 4) - +start.slice(0, 4)) * 12 +
    (+earliest.slice(5, 7) - +start.slice(5, 7));
  let n = Math.max(
    0,
    days
      ? Math.floor(distance(start, earliest) / days)
      : months
        ? Math.floor(diff / months)
        : 0,
  );
  for (let i = 0; i < 500; i++, n++) {
    const date = days
      ? shift(start, n * days)
      : months
        ? monthShift(start, n * months)
        : start;
    if (date > until) break;
    if (date >= earliest)
      result.push({ ...event, occurs: date, ends: shift(date, span) });
    if (!days && !months) break;
  }
  return result;
}
export function schedule(events, from, until) {
  const days = new Map();
  for (const event of events) {
    for (const occurrence of occurrences(event, from, until)) {
      for (
        let d = occurrence.occurs < from ? from : occurrence.occurs;
        d <= occurrence.ends && d <= until;
        d = shift(d, 1)
      ) {
        if (!days.has(d)) days.set(d, []);
        days.get(d).push(occurrence);
      }
    }
  }
  for (const list of days.values())
    list.sort(
      (a, b) =>
        (a.time || '').localeCompare(b.time || '') ||
        a.title.localeCompare(b.title),
    );
  return days;
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: zone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const localMinute = (stamp = new Date()) =>
  today(stamp) + 'T' + clock.format(stamp);
// Convert the occurrence's local start, then subtract elapsed minutes across DST.
export function alertMinute(event) {
  const clockTime = event.time?.slice(0, 5) || '06:30';
  const start = Date.parse(event.occurs + 'T' + clockTime + ':00Z');
  if (!Number.isFinite(start)) return '';
  let at = start;
  for (let i = 0; i < 3; i++) {
    const offset = start - Date.parse(localMinute(new Date(at)) + ':00Z');
    if (!offset) break;
    at += offset;
  }
  return localMinute(new Date(at - event.reminder_minutes * 60000));
}
