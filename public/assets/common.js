// Minimal shared helpers
console.log('Myles CRM loaded');

if (window.supabase?.createClient && window.SUPABASE_URL && window.SUPABASE_ANON) {
  window.supabase = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((error) => {
      console.warn('Offline app cache could not start:', error);
    });
  });
}

// Keep device caches separate when switching Supabase accounts.
function accountStorage(id) {
  const key = name => 'crm:' + id + ':' + name;
  return {
    getItem: name => localStorage.getItem(key(name)),
    setItem: (name, value) => localStorage.setItem(key(name), value),
    removeItem: name => localStorage.removeItem(key(name))
  };
}

async function startCRM(render) {
  const main = document.querySelector('main');
  const header = document.querySelector('header');
  const login = document.createElement('form');
  login.className = 'card crm-login';
  login.innerHTML = `
    <p class="eyebrow">Myles CRM</p><h2>Sign in to your workspace</h2>
    <label>Email<input type="email" name="email" autocomplete="username" required></label>
    <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button disabled>Sign in</button><span role="status">Checking your session…</span>`;
  main.before(login);
  const status = login.querySelector('span');
  const button = login.querySelector('button');
  const auth = window.supabase?.auth;
  if (!auth?.getSession) {
    status.textContent = 'Cannot connect to Supabase. Check your connection and site configuration, then reload.';
    return;
  }
  function openWorkspace(user) {
    login.remove();
    const logout = document.createElement('button');
    logout.className = 'secondary-button';
    logout.textContent = 'Sign out';
    logout.title = user.email;
    logout.onclick = async () => {
      const { error } = await auth.signOut({ scope: 'local' });
      if (error) logout.textContent = 'Retry sign out';
    };
    header.append(logout);
    auth.onAuthStateChange((event, session) => {
      if (session?.user.id !== user.id) location.reload();
    });
    main.hidden = false;
    const storage = accountStorage(user.id);
    if (document.querySelector(".home-dashboard-page")) offerDeviceImport(storage, user);
    render(storage);
    const target = document.getElementById(location.hash.slice(1));
    target?.scrollIntoView();
    target?.focus();
  }
  let session;
  try {
    session = (await auth.getSession()).data.session;
  } catch {
    status.textContent = 'Could not restore your session. Please sign in again.';
  }
  if (session) return openWorkspace(session.user);
  button.disabled = false;
  status.textContent = '';
  login.onsubmit = async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = 'Signing in…';
    let result;
    try {
      result = await auth.signInWithPassword({
        email: login.elements.email.value.trim(), password: login.elements.password.value
      });
    } catch {}
    if (result?.data?.session) return openWorkspace(result.data.session.user);
    status.textContent = 'Sign-in failed. Check your email, password and connection.';
    button.disabled = false;
  };
}

// Legacy data predates accounts. Copy only at the device owner's request.
function offerDeviceImport(storage, user) {
  const keys = Object.keys(localStorage).filter(key =>
    ['myles-crm-calendar-events', 'myles-crm-calendar-feeds', 'myles-crm-contacts'].includes(key)
    || key.startsWith('myles-crm-notes-cache-')
  ).filter(key => !storage.getItem(key) && !['[]', ''].includes(localStorage.getItem(key)));
  if (!keys.length || storage.getItem('legacy-import')) return;
  const panel = document.createElement('section');
  panel.className = 'card';
  const description = document.createElement('p');
  description.textContent = 'Older data was found on this browser. Only restore your own records. Events, calendar feeds, contacts and checklists will be copied to this account on this device. Pending checklist changes may sync to Supabase.';
  const restore = document.createElement('button');
  restore.textContent = 'Restore device data';
  restore.onclick = () => {
    if (!confirm('Copy your device data to ' + user.email + '? Pending checklists may replace the latest cloud version.')) return;
    try {
      for (const key of keys) {
        if (storage.getItem(key) === null) storage.setItem(key, localStorage.getItem(key));
      }
      storage.setItem('legacy-import', 'done');
      location.reload();
    } catch {
      description.textContent = 'Could not finish restoring. Free up browser storage and retry.';
    }
  };
  panel.append(description, restore);
  document.querySelector('main').prepend(panel);
}
