const cfg = window.DELISH_CONFIG || {};

const db = (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
  : null;

let refreshTimer = null;

const loginCard = document.getElementById('login-card');
const dashboard = document.getElementById('dashboard');
const loginMessage = document.getElementById('login-message');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  }[c]));
}

function money(v) {
  return 'GH₵' + Number(v).toFixed(2);
}

async function checkSession() {
  if (!db) {
    loginMessage.textContent = 'Set your Supabase URL and anon key in config.js first.';
    return;
  }

  const { data } = await db.auth.getSession();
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

  const d = new FormData(e.currentTarget);
  loginMessage.textContent = 'Signing in…';

  const { error } = await db.auth.signInWithPassword({
    email: d.get('email'),
    password: d.get('password')
  });

  if (error) {
    loginMessage.textContent = error.message;
    return;
  }

  loginMessage.textContent = '';
  showDashboard();
});

document.getElementById('logout').addEventListener('click', async () => {
  await db.auth.signOut();

  dashboard.hidden = true;
  loginCard.hidden = false;
  document.getElementById('logout').hidden = true;

  if (refreshTimer) clearInterval(refreshTimer);
});

document.getElementById('refresh-orders').addEventListener('click', loadOrders);

async function updateOrder(id, patch) {
  const { error } = await db
    .from('delish_orders')
    .update(patch)
    .eq('id', id);

  if (error) {
    alert(error.message);
    return false;
  }

  await loadOrders();
  return true;
}

async function loadOrders() {
  if (!db) return;

  const list = document.getElementById('orders-list');

  const { data, error } = await db
    .from('delish_orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    list.innerHTML = <p class="error-text">${esc(error.message)}. Confirm that this login is added to restaurant_staff in Supabase.</p>;
    return;
  }

  const rows = data || [];

  document.getElementById('pending-count').textContent =
    rows.filter(o => o.status === 'pending').length;

  document.getElementById('payment-count').textContent =
    rows.filter(o => o.status === 'payment_submitted').length;

  document.getElementById('active-count').textContent =
    rows.filter(o => [
      'accepted',
      'payment_confirmed',
      'preparing',
      'ready',
      'out_for_delivery'
    ].includes(o.status)).length;

  if (!rows.length) {
    list.innerHTML = '<p class="empty-cart">No orders have been placed yet.</p>';
    return;
  }

  list.innerHTML = rows.map(o => {
    const items = (o.items || []).map(i =>
      <li>${esc(i.name)} × ${i.qty} — ${money(i.line_total)}</li>
    ).join('');

    const loc = o.latitude && o.longitude
      ? <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${o.latitude},${o.longitude}">Open customer delivery address ↗️</a>
      : 'No GPS location shared';

    let actions = '';

    if (o.status === 'pending') {
      actions = `
        <button data-action="accept" class="button green-button">ACCEPT ORDER</button>
        <button data-action="reject" class="button danger-button">REJECT</button>`;
    }

    if (o.status === 'payment_submitted') {
      actions = `
        <button data-action="paid" class="button green-button">CONFIRM PAYMENT</button>
        <button data-action="payment-issue" class="button outline-button">PAYMENT ISSUE</button>`;
    }

    if (o.status === 'accepted') {
      actions = <span class="action-hint">Waiting for customer payment reference.</span>;
    }

    if (o.status === 'payment_confirmed') {
      actions = <button data-action="preparing" class="button green-button">START PREPARING</button>;
    }

    if (o.status === 'preparing') {
      actions = <button data-action="ready" class="button green-button">MARK READY</button>;
    }

    if (o.status === 'ready' && o.fulfilment === 'Delivery') {
      actions = <button data-action="out" class="button green-button">OUT FOR DELIVERY</button>;
    }

    if (o.status === 'ready' && o.fulfilment === 'Pickup') {
      actions = <button data-action="complete" class="button green-button">COLLECTED / COMPLETE</button>;
    }

    if (o.status === 'out_for_delivery') {
      actions = `
        <p class="action-hint">Delivery tracking is active for this order.</p>
        <button data-action="complete" class="button green-button">DELIVERED / COMPLETE</button>`;
    }

    return `
      <article class="staff-order" data-id="${o.id}">
        <div class="staff-order-head">
          <div>
            <span class="muted-label">${new Date(o.created_at).toLocaleString()}</span>
            <h3>${esc(o.customer_name)} <small>#${String(o.id).slice(0, 8).toUpperCase()}</small></h3>
          </div>
          <span class="status-pill ${esc(o.status)}">${esc(o.status.replaceAll('_', ' ')).toUpperCase()}</span>
        </div>

        <div class="staff-grid">
          <div>
            <b>Customer</b>
            <p>${esc(o.customer_phone)}</p>
            <b>${esc(o.fulfilment)}</b>
            <p>${esc(o.delivery_address || '')}</p>
            <p>${loc}</p>
          </div>

          <div>
            <b>Items</b>
            <ul>${items}</ul>
            <strong class="staff-total">${money(o.total)}</strong>
          </div>
        </div>

        ${o.notes ? <p class="staff-note"><b>Customer note:</b> ${esc(o.notes)}</p> : ''}
        ${o.payment_reference ? <p class="staff-note"><b>MoMo reference:</b> ${esc(o.payment_reference)}</p> : ''}

        <label class="staff-note-input">
          Internal note for customer
          <textarea class="staff-note-field" rows="2">${esc(o.staff_note || '')}</textarea>
        </label>

        <div class="staff-actions">${actions}
          <button data-action="save-note" class="button outline-button">SAVE NOTE</button>
        </div>
      </article>`;
  }).join('');

  list.querySelectorAll('.staff-order').forEach(card => {
    card.querySelectorAll('button[data-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = card.dataset.id;
        const action = btn.dataset.action;
        const note = card.querySelector('.staff-note-field').value.trim();

        const patches = {
          accept: { status: 'accepted' },
          reject: { status: 'rejected' },
          paid: { status: 'payment_confirmed' },
          'payment-issue': {
            status: 'accepted',
            payment_reference: null,
            staff_note: 'We could not verify that payment reference. Please check your MoMo message and submit the correct reference.'
          },
          preparing: { status: 'preparing' },
          ready: { status: 'ready' },
          out: { status: 'out_for_delivery' },
          complete: { status: 'completed' },
          'save-note': { staff_note: note }
        };

        if (action === 'reject' && !confirm('Reject this order?')) return;

        if (action === 'out' && !confirm('Mark this order as out for delivery?')) return;

        btn.disabled = true;

        const success = await updateOrder(id, {
          ...patches[action],
          updated_at: new Date().toISOString()
        });

        if (!success) btn.disabled = false;
      });
    });
  });
}

checkSession();
