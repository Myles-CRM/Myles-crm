export const tables = ['notes', 'contacts', 'events', 'calendar_feeds'];
export const stale =
  'This record changed on another device. Refresh before editing again.';
export function createStore(client, owner) {
  const records = { notes: [], contacts: [], events: [], calendar_feeds: [] };
  let pending = false,
    version = 0;
  async function fetchTable(table) {
    const rows = [];
    for (let offset = 0; ;) {
      let request = client.from(table).select('*').eq('owner_id', owner);
      if (table === 'contacts' || table === 'events')
        request = request.is('deleted_at', null);
      if (table === 'notes') request = request.eq('legacy_snapshot', false);
      const { data, error } = await request
        .order('id')
        .range(offset, offset + 249);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 250) return rows;
      offset += data.length;
    }
  }
  async function load(selected = tables) {
    if (pending) return false;
    const key = ++version;
    const result = await Promise.all(selected.map(fetchTable));
    if (key !== version) return false;
    selected.forEach((t, i) => (records[t] = result[i]));
    return true;
  }
  async function save(table, fields, row, id = crypto.randomUUID()) {
    if (pending)
      throw Error('A change is still saving. Try again in a moment.');
    pending = true;
    version++;
    try {
      const removing = fields === null;
      const soft = removing && ['contacts', 'events'].includes(table);
      const ref = client.from(table);
      let query;
      if (row) {
        query = (
          removing && !soft
            ? ref.delete()
            : ref.update(
                soft ? { deleted_at: new Date().toISOString() } : fields,
              )
        )
          .eq('owner_id', owner)
          .eq('id', row.id)
          .eq('updated_at', row.updated_at);
      } else query = ref.insert({ ...fields, id, owner_id: owner });
      const { data, error } = await query.select().single();
      if (error || !data) {
        if (error?.code === 'PGRST116' || error?.code === '23505')
          throw Error(stale);
        throw Error(
          'Save not confirmed. Check your connection and retry or refresh.',
        );
      }
      records[table] = records[table].filter((r) => r.id !== data.id);
      if (!removing) records[table].push(data);
      return data;
    } finally {
      pending = false;
    }
  }
  return {
    records,
    save,
    load,
    get busy() {
      return pending;
    },
  };
}
