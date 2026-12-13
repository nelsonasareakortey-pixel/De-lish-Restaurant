const cfg = window.DELISH_CONFIG || {};

const db = (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
  : null;

const params = new URLSearchParams(location.search);
const orderId = params.get('id');
const token = params.get('token');

let currentOrder = null;
let deliveryMap = null;
let riderMarker = null;
let mapReady = false;
let lastLocation = null;

const statusText = {
  pending: 'Waiting for the receptionist to review your order.',
  accepted: 'Your order has been accepted. You can now pay by Mobile Money.',
  rejected: 'Sorry, the restaurant could not accept this order. Please contact the team.',
  payment_submitted: 'Your payment reference has been sent. The receptionist will verify it.',
  payment_confirmed: 'Payment confirmed. The kitchen will begin preparing your order.',
  preparing: 'Your food is being prepared.',
  ready: 'Your order is ready for collection.',
  out_for_delivery: 'Your order is on its way! Follow your rider on the map below.',
  completed: 'Order completed. Thank you for choosing De\'lish!'
};

function money(v) {
  return 'GH₵' + Number(v).toFixed(2);
}

function setStatus(status) {
  const pill = document.getElementById('order-status');

  pill.textContent = (status || 'unknown')
    .replaceAll('_', ' ')
    .toUpperCase();

  pill.className = 'status-pill ' + status;

  document.getElementById('status-message').textContent =
    statusText[status] || 'Your order status is being updated.';
}

function initializeMap() {
  const section = document.getElementById('delivery-tracking');

  if (!section || !window.L) return;

  section.hidden = false;

  if (mapReady) {
    setTimeout(() => deliveryMap.invalidateSize(), 100);
    return;
  }

  deliveryMap = L.map('delivery-map').setView([5.6037, -0.1870], 13);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(deliveryMap);

  mapReady = true;
}

function hideMap() {
  document.getElementById('delivery-tracking').hidden = true;
}

async function refreshRiderLocation() {
  if (!db || !orderId || !token) return;

  const { data, error } = await db.rpc(
    'get_delish_delivery_location',
    {
      p_order_id: orderId,
      p_tracking_token: token
    }
  );

  if (error) {
    console.error('Rider location error:', error);
    document.getElementById('rider-update').textContent =
      'Unable to retrieve rider location. Retrying...';
    return;
  }

  const riderStatus = document.getElementById('rider-status');
  const riderUpdate = document.getElementById('rider-update');

  if (!data || !data.is_sharing) {
    riderStatus.textContent = 'WAITING FOR RIDER LOCATION';
    riderUpdate.textContent = 'The rider has not started sharing GPS yet.';
    return;
  }

  const lat = Number(data.latitude);
  const lng = Number(data.longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;

  const position = [lat, lng];

  initializeMap();

  if (!mapReady) {
    riderUpdate.textContent = 'Map is loading. Retrying...';
    return;
  }

  if (!riderMarker) {
    riderMarker = L.marker(position)
      .addTo(deliveryMap)
      .bindPopup('Your De\'lish delivery rider');
  } else {
    riderMarker.setLatLng(position);
  }

  if (!lastLocation ||
      lastLocation[0] !== lat ||
      lastLocation[1] !== lng) {
    deliveryMap.setView(position, 16);
    lastLocation = position;
  }

  riderStatus.textContent = 'RIDER LOCATION IS LIVE';

  riderUpdate.textContent =
    'Last updated: ' + new Date(data.updated_at).toLocaleTimeString();
}

function showDeliveryFinished() {
  const section = document.getElementById('delivery-tracking');

  if (section) section.hidden = true;
}

async function refresh() {
  if (!db || !orderId || !token) {
    document.getElementById('status-message').textContent =
      'This tracking link is incomplete. Please use the link provided after submitting your order.';
    return;
  }

  const { data, error } = await db.rpc(
    'get_delish_order_status',
    {
      p_order_id: orderId,
      p_tracking_token: token
    }
  );

  if (error) {
    console.error(error);
    document.getElementById('status-message').textContent =
      'Unable to load your order. Please refresh or contact the restaurant.';
    return;
  }

  if (!data) {
    document.getElementById('status-message').textContent =
      'Order not found. Check the tracking link.';
    return;
  }

  currentOrder = data;

  document.getElementById('order-number').textContent =
    String(orderId).slice(0, 8).toUpperCase();

  setStatus(data.status);

  document.getElementById('order-summary').innerHTML = `
    <h3>Order summary</h3>
    ${(data.items || []).map(i => `
      <div class="summary-line">
        <span>${String(i.name).replace(/[&<>]/g, c => ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;'
        }[c]))} × ${i.qty}</span>
        <b>${money(i.line_total)}</b>
      </div>
    `).join('')}
    <div class="summary-line total-line">
      <span>Total</span>
      <b>${money(data.total)}</b>
    </div>
    <p class="summary-meta">
      ${data.fulfilment === 'Delivery' ? 'Delivery' : 'Collection'}
      · ${new Date(data.created_at).toLocaleString()}
    </p>
  `;

  const pay = document.getElementById('payment-area');

  pay.hidden = ![
    'accepted',
    'payment_submitted',
    'payment_confirmed',
    'preparing',
    'ready',
    'out_for_delivery',
    'completed'
  ].includes(data.status);

  document.getElementById('payment-total').textContent =
    money(data.total);

  const refInput =
    document.querySelector('#payment-form input[name="reference"]');

  const refButton =
    document.querySelector('#payment-form button');

  if (data.payment_reference) {
    refInput.value = data.payment_reference;
    refInput.disabled = true;
    refButton.disabled = true;

    document.getElementById('payment-message').textContent =
      'Payment reference received. Waiting for restaurant verification.';
  } else {
    refInput.value = '';
    refInput.disabled = false;
    refButton.disabled = false;

    document.getElementById('payment-message').textContent = '';
  }

  document.getElementById('progress-area').textContent =
    data.staff_note ? Message from De'lish: ${data.staff_note} : '';

  const tracking = document.getElementById('delivery-tracking');

  if (data.status === 'out_for_delivery' &&
      data.fulfilment === 'Delivery') {
    tracking.hidden = false;
    initializeMap();
    await refreshRiderLocation();
  } else {
    hideMap();
  }

  if (data.status === 'completed') {
    showDeliveryFinished();
  }
}

document.getElementById('payment-form').addEventListener(
  'submit',
  async e => {
    e.preventDefault();

    const message = document.getElementById('payment-message');
    const button = e.currentTarget.querySelector('button');

    button.disabled = true;
    message.textContent = 'Submitting reference…';

    try {
      const reference =
        new FormData(e.currentTarget).get('reference');

      const { error } = await db.rpc(
        'submit_delish_payment_reference',
        {
          p_order_id: orderId,
          p_tracking_token: token,
          p_reference: reference
        }
      );

      if (error) throw error;

      message.textContent =
        'Reference submitted. The receptionist will verify your payment.';

      await refresh();

    } catch (err) {
      message.textContent =
        err.message || 'Could not submit the reference.';

      button.disabled = false;
    }
  }
);

refresh();

setInterval(refresh, 7000);
