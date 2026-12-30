// Minimal shared helpers
console.log('Myles CRM loaded');

// Capture the flow before Supabase consumes the fragment and stores the session.
const recovering = new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery';
const invalidLink = new URLSearchParams(location.hash.slice(1)).has('error');
if (invalidLink) history.replaceState(null, '', location.pathname);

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
    const change = document.createElement('button');
    change.className = 'secondary-button';
    change.textContent = 'Change password';
    change.onclick = () => location.assign('/?change-password');
    header.append(change, logout);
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
  if (session && (recovering || new URLSearchParams(location.search).has('change-password'))) {
    return showPasswordForm(login, auth, session.user);
  }
  if (session) return openWorkspace(session.user);
  button.disabled = false;
  status.textContent = invalidLink || recovering ? 'This link is invalid or expired. Request a new email below.' : '';
  const forgot = document.createElement('button');
  forgot.type = 'button';
  forgot.className = 'secondary-button';
  forgot.textContent = 'Forgot password?';
  login.append(forgot);
  forgot.onclick = async () => {
    const email = login.elements.email;
    if (!email.reportValidity()) return;
    forgot.disabled = button.disabled = true;
    status.textContent = 'Requesting a reset link…';
    try {
      const { error } = await auth.resetPasswordForEmail(email.value.trim(), {
        redirectTo: location.origin + '/'
      });
      if (error) throw error;
      status.textContent = 'If this email is registered, check your inbox and spam folder for a reset link.';
    } catch {
      status.textContent = 'Could not request a reset link. Wait a minute and try again.';
    } finally {
      forgot.disabled = button.disabled = false;
    }
  };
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

function showPasswordForm(form, auth, user) {
  form.innerHTML = `
    <h2>Set a new password</h2>
    <p></p>
    <label>New password (8 or more characters)
      <input name="password" type="password" autocomplete="new-password" minlength="8" required>
    </label>
    <label>Confirm password
      <input name="confirmation" type="password" autocomplete="new-password" required>
    </label>
    <button>Save password</button>
    <span role="status"></span>
    <a class="secondary-link" href="/">Back to CRM</a>`;
  form.querySelector('p').textContent = user.email;
  const status = form.querySelector('span');
  const button = form.querySelector('button');
  form.onsubmit = async event => {
    event.preventDefault();
    const password = form.elements.password.value;
    if (password !== form.elements.confirmation.value) {
      status.textContent = 'Passwords do not match.';
      form.elements.confirmation.focus();
      return;
    }
    button.disabled = true;
    status.textContent = 'Saving…';
    try {
      const { data } = await auth.getSession();
      if (data.session?.user.id !== user.id) {
        status.textContent = 'Session changed. Return to the CRM and request a fresh link.';
        return;
      }
      const { error } = await auth.updateUser({ password });
      if (error) throw error;
      form.reset();
      form.querySelectorAll('label, button').forEach(node => node.remove());
      form.querySelector('h2').textContent = 'Password updated';
      status.textContent = 'Use your new password next time you sign in.';
      history.replaceState(null, '', '/');
    } catch (error) {
      status.textContent = error.code === 'same_password'
        ? 'Choose a password different from your previous one.'
        : 'Could not update your password. Try a stronger password or request a fresh link.';
    } finally {
      button.disabled = false;
    }
  };
}
