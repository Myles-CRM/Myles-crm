import ICAL from 'ical.js';
import { shift, today, zone } from './model.js';
function datetime(dt) {
  if (!dt) return {};
  if (dt.isDate || dt.zone.tzid === 'floating' || dt.zone.tzid === zone)
    return {
      date: dt.toString().slice(0, 10),
      time: dt.isDate ? '' : dt.toString().slice(11, 16),
    };
  const stamp = dt.toJSDate();
  return {
    date: today(stamp),
    time: stamp.toLocaleTimeString('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}
export function parseFeed(raw, id, previous = []) {
  if (!raw.includes('BEGIN:VCALENDAR'))
    throw Error('The link did not return a calendar.');
  const root = new ICAL.Component(ICAL.parse(raw));
  const hidden = new Set(previous.filter((e) => e.hidden).map((e) => e.id)),
    rows = [];
  const entries = root
    .getAllSubcomponents('vevent')
    .map((c) => new ICAL.Event(c));
  const exceptions = entries.filter((e) => e.isRecurrenceException());
  for (const ev of entries) {
    if (
      ev.isRecurrenceException() ||
      ev.component.getFirstPropertyValue('status') === 'CANCELLED'
    )
      continue;
    function push(item, start, end, suffix = '') {
      const from = datetime(start),
        to = datetime(end);
      if (!from.date) return;
      const key =
        'import-' +
        id +
        '-' +
        (ev.uid || ev.summary + from.date + from.time) +
        suffix;
      rows.push({
        id: key,
        title: item.summary || 'Untitled event',
        date: from.date,
        time: from.time,
        all_day: start.isDate,
        end_date:
          start.isDate && to.date > from.date
            ? shift(to.date, -1)
            : to.date || from.date,
        end_time: to.time || '',
        location: item.location || '',
        hidden: hidden.has(key),
      });
      if (rows.length > 5000)
        throw Error('This calendar is too large. Choose a smaller date range.');
    }
    if (!ev.isRecurring()) {
      push(ev, ev.startDate, ev.endDate);
      continue;
    }
    exceptions
      .filter((ex) => ex.uid === ev.uid)
      .forEach((ex) => ev.relateException(ex));
    const it = ev.iterator(),
      first = shift(today(), -366),
      last = shift(today(), 730);
    for (let i = 0; i < 15000; i++) {
      const date = it.next();
      if (!date || date.toString().slice(0, 10) > last) break;
      if (i === 14999) throw Error('This recurrence rule is too frequent.');
      if (date.toString().slice(0, 10) < first) continue;
      const x = ev.getOccurrenceDetails(date);
      if (x.item.component.getFirstPropertyValue('status') !== 'CANCELLED')
        push(x.item, x.startDate, x.endDate, '-' + date.toString());
    }
  }
  return rows;
}
export async function refreshFeed(client, save, feed) {
  const id = feed.id || crypto.randomUUID();
  const { data } = await client.auth.getSession();
  const res = await fetch('/api/calendar-import', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + data.session.access_token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: feed.url }),
    cache: 'no-store',
  });
  if (!res.ok)
    throw Error(
      'Calendar unavailable. Use a direct HTTPS Daymap or iCal link.',
    );
  const events = parseFeed(await res.text(), id, feed.events);
  return save(
    'calendar_feeds',
    {
      url: feed.url,
      name: feed.name,
      events,
      refreshed_at: new Date().toISOString(),
    },
    feed.id ? feed : null,
    id,
  );
}
