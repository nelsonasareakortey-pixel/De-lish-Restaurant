const cfg = window.DELISH_CONFIG || {};

const db = (
  cfg.SUPABASE_URL &&
  cfg.SUPABASE_ANON_KEY &&
  window.supabase
)
  ? window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    )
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
  accepted: 'Your order has been accepted. Please pay by Mobile Money.',
  rejected: 'Sorry, the restaurant could not accept this order.',
  payment_submitted: 'Your payment reference has been submitted. Waiting for verification.',
  payment_confirmed: 'Payment confirmed! Your order will now be prepared.',
  preparing: 'Your food is being prepared.',
  ready: 'Your order is ready.',
  out_for_delivery: 'Your order is on its way! Follow your rider below.',
  completed: 'Your order is complete. Thank you for choosing De\'lish!'
};

function money(value) {
  return 'GH₵' + Number(value || 0).toFixed(2);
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
  const section = document.getElementById('delivery-tracking');

  if (section) section.hidden = true;
}

async function refreshRiderLocation() {
  if (!db || !orderId || !token) return;

  const result = await db.rpc(
    'get_delish_delivery_location',
    {
      p_order_id: orderId,
      p_tracking_token: token
    }
  );

  if (result.error) {
    console.error('Rider location error:', result.error);
    document.getElementById('rider-update').textContent =
      'Unable to retrieve rider location. Retrying...';
    return;
  }

  const data = result.data;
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

  if (
    !lastLocation ||
    lastLocation[0] !== lat ||
    lastLocation[1] !== lng
  ) {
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
      'This tracking link is incomplete. Please check your order link.';
    return;
  }

  const result = await db.rpc(
    'get_delish_order_status',
    {
      p_order_id: orderId,
      p_tracking_token: token
    }
  );

  if (result.error) {
    console.error(result.error);

    document.getElementById('status-message').textContent =
      'Unable to load your order. Please refresh or contact the restaurant.';
    return;
  }

  const data = result.data;

  if (!data) {
    document.getElementById('status-message').textContent =
      'Order not found. Please check your tracking link.';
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

  const paymentAllowed = [
    'accepted',
    'payment_submitted'
  ].includes(data.status);

  pay.hidden = !paymentAllowed;

  document.getElementById('payment-total').textContent =
    money(data.total);

  const refInput =
    document.querySelector('#payment-form input[name="reference"]');

  const refButton =
    document.querySelector('#payment-form button');

  if (data.status === 'payment_submitted') {
    refInput.value = data.payment_reference || '';
    refInput.disabled = true;
    refButton.disabled = true;

    document.getElementById('payment-message').textContent =
      'Your payment reference has been submitted. Waiting for receptionist confirmation.';

  } else if (data.status === 'accepted') {
    refInput.value = '';
    refInput.disabled = false;
    refButton.disabled = false;

    document.getElementById('payment-message').textContent =
      'Please complete your Mobile Money payment and enter your reference number.';

  } else {
    refInput.disabled = true;
    refButton.disabled = true;
  }

  document.getElementById('progress-area').textContent =
    data.staff_note
      ? 'Message from De\'lish: ' + data.staff_note
      : '';

  const tracking = document.getElementById('delivery-tracking');

  if (
    data.status === 'out_for_delivery' &&
    data.fulfilment === 'Delivery'
  ) {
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
document.getElementById('payment-form').addEventListener('submit', async event => {
  event.preventDefault();

  const form = event.currentTarget;
  const message = document.getElementById('payment-message');
  const button = form.querySelector('button');

  if (!db || !orderId || !token) {
    message.textContent = 'Invalid order link. Please contact the restaurant.';
    return;
  }

  const data = new FormData(form);
  const reference = String(data.get('reference') || '').trim();

  if (!reference) {
    message.textContent = 'Please enter your Mobile Money reference.';
    return;
  }

  button.disabled = true;
  message.textContent = 'Submitting your payment reference...';

  try {
    const result = await db.rpc(
      'submit_delish_payment_reference',
      {
        p_order_id: orderId,
        p_tracking_token: token,
        p_payment_reference: reference
      }
    );

    if (result.error) throw result.error;

    message.textContent =
      'Reference submitted successfully. Waiting for the receptionist to confirm your payment.';

    await refresh();

  } catch (error) {
    console.error(error);
    message.textContent =
      error.message || 'Could not submit your reference. Please try again.';

    button.disabled = false;
  }
});

refresh();

setInterval(refresh, 7000);
