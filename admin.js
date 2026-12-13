const cfg = window.DELISH_CONFIG || {};
const db = window.supabase
  ? window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    )
  : null;

let refreshTimer = null;

const loginCard = document.getElementById('login-card');
const dashboard = document.getElementById('dashboard');
const loginMessage = document.getElementById('login-message');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function money(v) {
  return 'GH₵' + Number(v).toFixed(2);
}

async function checkSession() {
  if (!db) {
    loginMessage.textContent = 'Supabase is not configured.';
    return;
  }

  const { data, error } = await db.auth.getSession();

  if (error) {
    loginMessage.textContent = error.message;
    return;
  }

  if (data.session) showDashboard();
}

function showDashboard() {
  loginCard.hidden = true;
  dashboard.hidden = false;
  document.getElementById('logout').hidden = false;

  loadOrders();

  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(loadOrders, 8000);
}

document.getElementById('login-form').addEventListener('submit', async e => {
  e.preventDefault();

  if (!db) {
    loginMessage.textContent = 'Supabase is not configured.';
    return;
  }

  const button = e.currentTarget.querySelector('button');
  const d = new FormData(e.currentTarget);

  button.disabled = true;
  loginMessage.textContent = 'Signing in…';

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email: d.get('email'),
      password: d.get('password')
    });

    if (error) throw error;

    if (!data.session) throw new Error('No login session created.');

    loginMessage.textContent = '';
    showDashboard();

  } catch (error) {
    loginMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.getElementById('logout').addEventListener('click', async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  dashboard.hidden = true;
  loginCard.hidden = false;
  document.getElementById('logout').hidden = true;

  if (refreshTimer) clearInterval(refreshTimer);
});

document.getElementById('refresh-orders').addEventListener('click', loadOrders);
