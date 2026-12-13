const cfg = window.DELISH_CONFIG || {};

const db = (
  window.supabase &&
  cfg.SUPABASE_URL &&
  cfg.SUPABASE_ANON_KEY
)
  ? window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    )
  : null;

let refreshTimer = null;

const loginCard = document.getElementById('login-card');
const dashboard = document.getElementById('dashboard');
const loginMessage = document.getElementById('login-message');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, function (c) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c];
  });
}

function money(value) {
  return 'GH₵' + Number(value || 0).toFixed(2);
}

async function checkSession() {
  if (!db) {
    loginMessage.textContent = 'Supabase configuration is missing.';
    return;
  }

  const result = await db.auth.getSession();

  if (result.error) {
    loginMessage.textContent = result.error.message;
    return;
  }

  if (result.data.session) {
    showDashboard();
  }
}

function showDashboard() {
  loginCard.hidden = true;
  dashboard.hidden = false;
  document.getElementById('logout').hidden = false;

  loadOrders();

  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  refreshTimer = setInterval(loadOrders, 8000);
}

document.getElementById('login-form').addEventListener('submit', async function (event) {
  event.preventDefault();

  if (!db) {
    loginMessage.textContent = 'Supabase is not configured.';
    return;
  }

  const button = event.currentTarget.querySelector('button');
  const formData = new FormData(event.currentTarget);

  button.disabled = true;
  loginMessage.textContent = 'Signing in...';

  try {
    const result = await db.auth.signInWithPassword({
      email: formData.get('email'),
      password: formData.get('password')
    });

    if (result.error) throw result.error;

    if (!result.data.session) {
      throw new Error('Login session could not be created.');
    }

    loginMessage.textContent = '';
    showDashboard();

  } catch (error) {
    loginMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.getElementById('logout').addEventListener('click', async function () {
  const result = await db.auth.signOut();

  if (result.error) {
    alert(result.error.message);
    return;
  }

  dashboard.hidden = true;
  loginCard.hidden = false;
  document.getElementById('logout').hidden = true;

  if (refreshTimer) {
    clearInterval(refreshTimer);
  }
});

document.getElementById('refresh-orders').addEventListener('click', loadOrders);
async function updateOrder(id, patch) {
  const result = await db
    .from('delish_orders')
    .update(patch)
    .eq('id', id);

  if (result.error) {
    alert(result.error.message);
    return false;
  }

  await loadOrders();
  return true;
}

async function startDelivery(id) {
  const result = await db.rpc('start_delish_delivery', {
    p_order_id: id
  });

  if (result.error) {
    alert('Could not start delivery: ' + result.error.message);
    return;
  }

  const token = result.data;

  if (!token) {
    alert('Delivery link could not be generated.');
    return;
  }

  const riderUrl = new URL('delivery.html', window.location.href);
  riderUrl.searchParams.set('token', token);

  const link = riderUrl.toString();

  try {
    await navigator.clipboard.writeText(link);

    alert(
      'DELIVERY STARTED!\n\n' +
      'Rider link copied successfully.\n\n' +
      link
    );
  } catch (error) {
    prompt('Copy this rider link and send it to your rider:', link);
  }

  await loadOrders();
}

async function completeDelivery(id) {
  if (!confirm('Confirm that this order has been delivered?')) {
    return;
  }

  const result = await db.rpc('complete_delish_delivery', {
    p_order_id: id
  });

  if (result.error) {
    alert('Could not complete delivery: ' + result.error.message);
    return;
  }

  alert('Delivery completed. Rider GPS access has been stopped.');

  await loadOrders();
}
async function loadOrders() {
  if (!db) return;

  const list = document.getElementById('orders-list');

  const result = await db
    .from('delish_orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (result.error) {
    list.textContent =
      result.error.message + '. Check staff access in Supabase.';
    return;
  }

  const rows = result.data || [];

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

  if (rows.length === 0) {
    list.textContent = 'No orders have been placed yet.';
    return;
  }

  list.innerHTML = rows.map(o => {

    const items = (o.items || []).map(i =>
      <li>${esc(i.name)} × ${Number(i.qty)} — ${money(i.line_total)}</li>
    ).join('');

    const loc = o.latitude && o.longitude
      ? <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${Number(o.latitude)},${Number(o.longitude)}">Open customer location</a>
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
      actions = '<span class="action-hint">Waiting for customer payment reference.</span>';
    }

    if (o.status === 'payment_confirmed') {
      actions = `
        <button data-action="preparing" class="button green-button">START PREPARING</button>`;
    }

    if (o.status === 'preparing') {
      actions = `
        <button data-action="ready" class="button green-button">MARK READY</button>`;
    }

    if (o.status === 'ready' && o.fulfilment === 'Delivery') {
      actions = `
        <button data-action="out" class="button green-button">OUT FOR DELIVERY</button>`;
    }

    if (o.status === 'ready' && o.fulfilment === 'Pickup') {
      actions = `
        <button data-action="complete-pickup" class="button green-button">COLLECTED / COMPLETE</button>`;
    }

    if (o.status === 'out_for_delivery') {
      actions = `
        <p class="action-hint">Delivery is active. Waiting for rider GPS sharing.</p>
        <button data-action="complete" class="button green-button">DELIVERED / COMPLETE</button>`;
    }

    return `
      <article class="staff-order" data-id="${esc(o.id)}">
        <div class="staff-order-head">
          <div>
            <span class="muted-label">${new Date(o.created_at).toLocaleString()}</span>
            <h3>${esc(o.customer_name)} <small>#${String(o.id).slice(0, 8).toUpperCase()}</small></h3>
          </div>

          <span class="status-pill ${esc(o.status)}">
            ${esc(o.status.replaceAll('_', ' ')).toUpperCase()}
          </span>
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
`;
  }).join('');
}
<label class="staff-note-input">
          Internal note for customer
          <textarea class="staff-note-field" rows="2">${esc(o.staff_note || '')}</textarea>
        </label>

        <div class="staff-actions">
          ${actions}
          <button data-action="save-note" class="button outline-button">SAVE NOTE</button>
        </div>
      </article>`;
  }).join('');

  list.querySelectorAll('.staff-order').forEach(card => {
    card.querySelectorAll('button[data-action]').forEach(btn => {
      btn.addEventListener('click', async function () {
        const id = card.dataset.id;
        const action = btn.dataset.action;
        const note = card.querySelector('.staff-note-field').value.trim();

        btn.disabled = true;

        const patches = {
          accept: { status: 'accepted' },
          reject: { status: 'rejected' },
          paid: { status: 'payment_confirmed' },

          'payment-issue': {
            status: 'accepted',
            payment_reference: null,
            staff_note: 'We could not verify your payment reference. Please check and submit the correct reference.'
          },

          preparing: { status: 'preparing' },
          ready: { status: 'ready' },
          'complete-pickup': { status: 'completed' },
          'save-note': { staff_note: note }
        };

        if (action === 'reject' && !confirm('Reject this order?')) {
          btn.disabled = false;
          return;
        }

        if (action === 'out') {
          await startDelivery(id);
          return;
        }

        if (action === 'complete') {
          await completeDelivery(id);
          return;
        }

        await updateOrder(id, {
          ...patches[action],
          updated_at: new Date().toISOString()
        });
      });
    });
  });
}

checkSession();
