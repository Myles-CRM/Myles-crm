import { createClient } from '@supabase/supabase-js';
import { $, logo, icon, esc } from './ui.js';
const params = new URLSearchParams(location.hash.slice(1));
let recovery = params.get('type') === 'recovery';
const invalid = params.has('error');
if (invalid) history.replaceState(null, '', location.pathname);
export const client = createClient(SUPABASE_URL, SUPABASE_KEY);
export async function start(render) {
  const auth = client.auth;
  const root = $('#app');
  let owner;
  auth.onAuthStateChange((type, session) => {
    if (type === 'PASSWORD_RECOVERY') recovery = true;
    if (owner && session?.user.id !== owner) {
      root.replaceChildren();
      $('dialog')?.close();
      $('dialog')?.replaceChildren();
      location.replace('/');
    }
  });
  function open(user) {
    if (owner) return;
    owner = user.id;
    render(user);
  }
  const {
    data: { session },
  } = await auth.getSession();
  if (session && !recovery && !location.search.includes('change-password'))
    return open(session.user);
  const reset = !!session;
  root.innerHTML = `<main class="login"><form>${logo}<h1>${reset ? 'Set a new password' : 'Myles CRM'}</h1>
 <p>${reset ? esc(session.user.email) : 'Sign in to your personal workspace.'}</p>
 ${reset ? '' : '<label>Email<input name="email" type="email" autocomplete="username" required autofocus></label>'}
 <label>${reset ? 'New password' : 'Password'}<input name="password" type="password" autocomplete="${reset ? 'new-password' : 'current-password'}" ${reset ? 'minlength="12" placeholder="At least 12 characters"' : ''} required></label>
 ${reset ? '<label>Confirm password<input name="confirm" type="password" autocomplete="new-password" required></label>' : ''}
 <button class="primary">${reset ? 'Save password' : 'Sign in'}</button>
 <div role="status">${invalid || (!session && recovery) ? 'This link has expired. Request another reset email.' : ''}</div>
 ${reset ? '<a href="/">Back to CRM</a>' : '<button class="forgot" type="button">Forgot password?</button>'}</form></main>`;
  const f = $('.login form'),
    s = f.querySelector('[role=status]');
  function wait(on) {
    f.querySelectorAll('button').forEach((b) => (b.disabled = on));
  }
  if (!reset)
    f.querySelector('.forgot').onclick = async () => {
      if (!f.elements.email.reportValidity()) return;
      wait(true);
      try {
        const { error } = await auth.resetPasswordForEmail(
          f.elements.email.value.trim(),
          { redirectTo: location.origin + '/' },
        );
        s.textContent = error
          ? 'Could not request a reset. Try again later.'
          : 'If registered, check your email for a reset link.';
      } finally {
        wait(false);
      }
    };
  f.onsubmit = async (e) => {
    e.preventDefault();
    wait(true);
    s.textContent = 'Please wait…';
    try {
      const password = f.elements.password.value;
      if (reset) {
        if (password !== f.elements.confirm.value) {
          s.textContent = 'The passwords must match.';
          return;
        }
        if ((await auth.getUser()).data.user?.id !== session.user.id)
          throw Error();
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        location.replace('/');
      } else {
        const { data, error } = await auth.signInWithPassword({
          email: f.elements.email.value.trim(),
          password,
        });
        if (error || !data.session) throw Error();
        open(data.session.user);
      }
    } catch {
      s.textContent = reset
        ? 'Could not update. Try a stronger password or a fresh link.'
        : 'Check your email, password and connection.';
    } finally {
      wait(false);
    }
  };
}
