import {
  CalendarDays,
  CalendarCheck,
  UsersRound,
  ListChecks,
  Inbox,
  Settings2,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  CloudCheck,
  Check,
  Clock3,
  MapPin,
  RotateCw,
  Trash2,
  PenLine,
  Phone,
  Mail,
  Link2,
  LockKeyhole,
  LogOut,
  ArrowUpRight,
  UserRound,
  Sun,
  CalendarPlus,
  Folder,
  Menu,
  X,
  Bell,
} from 'lucide';
const icons = {
  today: CalendarCheck,
  calendar: CalendarDays,
  contacts: UsersRound,
  notes: ListChecks,
  inbox: Inbox,
  settings: Settings2,
  add: Plus,
  search: Search,
  left: ChevronLeft,
  right: ChevronRight,
  down: ChevronDown,
  refresh: RefreshCw,
  cloud: CloudCheck,
  check: Check,
  clock: Clock3,
  pin: MapPin,
  repeat: RotateCw,
  trash: Trash2,
  edit: PenLine,
  phone: Phone,
  mail: Mail,
  link: Link2,
  lock: LockKeyhole,
  logout: LogOut,
  go: ArrowUpRight,
  user: UserRound,
  sun: Sun,
  newEvent: CalendarPlus,
  folder: Folder,
  menu: Menu,
  close: X,
  bell: Bell,
};
export const icon = (key, size = 19) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[
    key
  ]
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(' ')}/>`,
    )
    .join('')}</svg>`;
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
export const $ = (s) => document.querySelector(s);
export const button = (action, caption, symbol = '', cls = '', id = '') =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${symbol ? icon(symbol) : ''}${esc(caption)}</button>`;
export const tool = (action, label, symbol, id = '') =>
  `<button type="button" title="${esc(label)}" aria-label="${esc(label)}" data-action="${action}" data-id="${esc(id)}" class="tool">${icon(symbol)}</button>`;
export const options = (items, chosen) =>
  Object.entries(items)
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${v === chosen ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
export const empty = (symbol, label, detail = '') =>
  `<div class="empty">${icon(symbol, 30)}<strong>${esc(label)}</strong><span>${esc(detail)}</span></div>`;
export const logo = `<span class="logo">${icon('today', 26)}</span>`;
export const search = (label) =>
  `<label class="search">${icon('search', 17)}<input aria-label="${label}" type="search" placeholder="${label}" autocomplete="off"></label>`;
export function message(value, bad = false) {
  const el = $('#notice');
  clearTimeout(message.timer);
  el.textContent = value;
  el.className = bad ? 'error' : '';
  if (!bad) message.timer = setTimeout(() => (el.textContent = ''), 3000);
}
export function modal(title, body, submit, remove, caption = 'Save') {
  const d = $('dialog');
  d.innerHTML = `<form><div class="toolbar"><h2 id="dialogTitle">${esc(title)}</h2>${tool('dismiss', 'Close', 'close')}</div>
 <fieldset>${body}</fieldset><div class="error" role="alert"></div>
 <footer>${remove ? button('remove', 'Delete', 'trash', 'danger') : ''}<span></span>${button('dismiss', submit ? 'Cancel' : 'Done', '', 'quiet')}${submit ? `<button class="primary">${esc(caption)}</button>` : ''}</footer></form>`;
  const f = d.querySelector('form'),
    fields = f.querySelector('fieldset');
  let dirty = false,
    busy = false;
  f.oninput = () => {
    dirty = true;
    f.dataset.dirty = '1';
  };
  const close = () => {
    if (!busy && (!dirty || confirm('Discard unsaved changes?'))) d.close();
  };
  d.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  f.querySelectorAll('[data-action="dismiss"]').forEach(
    (b) => (b.onclick = close),
  );
  async function run(fn) {
    if (busy) return;
    busy = true;
    const data = new FormData(f);
    fields.disabled = true;
    f.querySelectorAll('footer button').forEach((b) => (b.disabled = true));
    try {
      await fn(data, f);
      d.close();
    } catch (err) {
      f.querySelector('.error').textContent = err.message;
    } finally {
      busy = false;
      fields.disabled = false;
      f.querySelectorAll('footer button').forEach((b) => (b.disabled = false));
    }
  }
  f.onsubmit = (e) => {
    e.preventDefault();
    if (submit) run(submit);
  };
  if (remove)
    f.querySelector('[data-action="remove"]').onclick = () => {
      if (
        confirm(
          title === 'Edit series'
            ? 'Delete every occurrence of this event?'
            : 'Delete this ' + title.replace(/^Edit /, '').toLowerCase() + '?',
        )
      )
        run(remove);
    };
  d.showModal();
  return f;
}
