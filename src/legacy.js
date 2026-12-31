import { lists, entries } from './model.js';
// An explicit restore is the only path that reads older device records.
// Save an ID before each write, so retries cannot duplicate records.
export function legacy(owner) {
  const prefix = 'crm:' + owner + ':',
    keys = [
      'calendar-events',
      'contacts',
      'calendar-feeds',
      ...Object.keys(lists).map((x) => 'notes-cache-dirty-' + x),
    ];
  const sources = [];
  for (const scope of [prefix, '']) {
    for (const key of keys) {
      const full = scope + 'myles-crm-' + key;
      const value = localStorage.getItem(full);
      if (
        !value ||
        value === '[]' ||
        value === 'false' ||
        localStorage.getItem(prefix + 'restored:' + full)
      )
        continue;
      sources.push({ key, full, scope });
    }
  }
  return sources;
}
export async function restore(owner, store, scoped) {
  const prefix = 'crm:' + owner + ':';
  const sources = legacy(owner).filter((x) => !!x.scope === scoped);
  function uuid(key) {
    const k = prefix + 'restore-id:' + key;
    if (!localStorage.getItem(k)) localStorage.setItem(k, crypto.randomUUID());
    return localStorage.getItem(k);
  }
  async function add(table, key, fields) {
    const id = uuid(key);
    if (!store.records[table].some((x) => x.id === id))
      await store.save(table, fields, null, id);
  }
  for (const { key, full, scope } of sources.sort(
    (a, b) => Number(b.key === 'contacts') - Number(a.key === 'contacts'),
  )) {
    const rows = JSON.parse(localStorage.getItem(full));
    if (key === 'contacts')
      for (const c of rows) {
        const values = {
          first_name: c.first_name,
          last_name: c.last_name || '',
          profession: c.profession || c.professions?.join('\n') || '',
          notes: c.notes || '',
        };
        for (const k of ['phone', 'email', 'address']) {
          const items = entries(
            c[k === 'address' ? 'addresses' : k + 's'] || c[k],
            k,
          );
          values[k] =
            k === 'phone'
              ? JSON.stringify(items)
              : items.map((e) => e.label + '|' + e.value).join('\n');
        }
        await add('contacts', scope + 'contact:' + c.id, values);
      }
    if (key === 'calendar-events')
      for (const e of rows) {
        const fields = {
          end_date: e.endDate || e.date,
          end_time: e.endTime || '',
          all_day: !!e.allDay,
          repeat_rule: e.repeat || 'never',
          reminder_minutes: e.reminderEnabled
            ? Number(e.reminderMinutes ?? 15)
            : null,
          contact_ids: (e.linkedContactIds || []).map((x) =>
            store.records.contacts.some((c) => c.id === x)
              ? x
              : uuid(scope + 'contact:' + x),
          ),
        };
        const old = store.records.events.find((x) => x.id === e.cloudEventId);
        if (e.isCloudMeta) {
          if (old && !old.end_date) await store.save('events', fields, old);
        } else
          await add('events', full + e.id, {
            ...fields,
            title: e.title,
            date: e.date,
            time: e.time || '',
            location: e.location || '',
          });
      }
    if (key === 'calendar-feeds')
      for (const f of rows) {
        if (!store.records.calendar_feeds.some((x) => x.url === f.url))
          await add('calendar_feeds', full + f.id, {
            name: f.name || 'Calendar',
            url: f.url,
            events: (f.events || []).map((e) => ({
              ...e,
              end_date: e.endDate || e.date,
              end_time: e.endTime || '',
              all_day: !!e.allDay,
              repeat_rule: e.repeat || 'never',
            })),
          });
      }
    if (key.startsWith('notes-')) {
      const list = key.slice('notes-cache-dirty-'.length);
      const model = rows;
      for (const [i, item] of model.items.entries())
        if (
          !store.records.notes.some(
            (n) => n.list === list && n.title === item.text,
          )
        )
          await add('notes', full + (item.id || i), {
            title: item.text,
            daily: true,
            list,
            completed_on: item.done ? model.day : null,
          });
    }
    localStorage.setItem(prefix + 'restored:' + full, '1');
  }
}
