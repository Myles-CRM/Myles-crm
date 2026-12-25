export const appendTitle = category => 'buddy-append:' + category;
export const removalTitle = category => 'buddy-remove:' + category;
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));

export function parseChecklist(content, today, newId = () => crypto.randomUUID()) {
  content = content || '';
  try {
    const parsed = JSON.parse(content);
    if (parsed && Array.isArray(parsed.items)) return {
      version: 1, day: parsed.day || today,
      items: parsed.items.map(item => ({ id: item.id || newId(), text: String(item.text || '').trim(), done: Boolean(item.done) })).filter(item => item.text),
      handledAppendIds: Array.isArray(parsed.handledAppendIds) ? [...new Set(parsed.handledAppendIds.filter(uuid))] : []
    };
  } catch { /* Legacy plain-text notes remain readable. */ }
  return { version: 1, day: today, items: content.split('\n').map(line => line.replace(/^\s*(?:•|-|\*)\s*/, '').trim()).filter(Boolean).map(text => ({ id: newId(), text, done: false })), handledAppendIds: [] };
}

export function mergeChecklistAppends(model, rows, category) {
  const result = { ...model, items: model.items.map(item => ({ ...item })), handledAppendIds: [...(model.handledAppendIds || [])] };
  const removed = new Set(rows.filter(row => row.title === removalTitle(category) && uuid(String(row.body || '').trim())).map(row => String(row.body).trim()));
  result.items = result.items.filter(item => !String(item.id).startsWith('buddy:') || !removed.has(String(item.id).slice(6)));
  const handled = new Set(result.handledAppendIds);
  const itemIds = new Set(result.items.map(item => item.id));
  let added = 0;
  for (const row of rows) {
    if (row.title !== appendTitle(category) || !uuid(row.id) || handled.has(row.id)) continue;
    if (removed.has(row.id)) { handled.add(row.id); result.handledAppendIds.push(row.id); continue; }
    const text = String(row.body || '').trim();
    if (!text) continue;
    const id = 'buddy:' + row.id;
    if (!itemIds.has(id)) { result.items.push({ id, text, done: false }); itemIds.add(id); added++; }
    handled.add(row.id); result.handledAppendIds.push(row.id);
  }
  return { model: result, added };
}
