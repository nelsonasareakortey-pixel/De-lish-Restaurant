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

const params = new URLSearchParams(window.location.search);
const deliveryToken = params.get('token');

let watchId = null;
let isSharing = false;

const statusBox = document.getElementById('status');
const startButton = document.getElementById('start-button');
const stopButton = document.getElementById('stop-button');

function showStatus(message) {
  statusBox.textContent = message;
}

function setButtons(sharing) {
  startButton.disabled = sharing;
  stopButton.disabled = !sharing;
}

function validatePage() {
  if (!db) {
    showStatus('Database connection failed. Please contact the restaurant.');
    startButton.disabled = true;
    return false;
  }

  if (!deliveryToken) {
    showStatus('Invalid delivery link. Please request a new link from the restaurant.');
    startButton.disabled = true;
    return false;
  }

  if (!navigator.geolocation) {
    showStatus('Your browser does not support GPS location sharing.');
    startButton.disabled = true;
    return false;
  }

  if (!window.isSecureContext) {
    showStatus('GPS requires a secure HTTPS connection.');
    startButton.disabled = true;
    return false;
  }

  showStatus('Your delivery link is ready. Press START GPS SHARING.');
  return true;
}

async function sendLocation(position) {
  const { latitude, longitude, accuracy } = position.coords;

  const { error } = await db.rpc(
    'update_delish_delivery_location_with_token',
    {
      p_delivery_token: deliveryToken,
      p_latitude: latitude,
      p_longitude: longitude,
      p_accuracy: accuracy
    }
  );

  if (error) {
    showStatus('Location update failed: ' + error.message);
    stopWatching();
    return;
  }

  showStatus(
    'GPS ACTIVE ✓\n' +
    'Your location is being shared with the customer.\n' +
    'Accuracy: approximately ' + Math.round(accuracy) + ' metres.\n' +
    'Last update: ' + new Date().toLocaleTimeString()
  );
}

function handleLocationError(error) {
  const messages = {
    1: 'Location permission denied. Allow location access in your browser settings.',
    2: 'Your location is currently unavailable. Check your GPS.',
    3: 'GPS request timed out. Please try again.'
  };

  showStatus(messages[error.code] || 'Unable to access GPS location.');
  stopWatching();
}

function startDelivery() {
  if (!validatePage()) return;

  if (isSharing) return;

  showStatus('Requesting GPS permission...');

  watchId = navigator.geolocation.watchPosition(
    position => {
      isSharing = true;
      setButtons(true);
      sendLocation(position);
    },
    handleLocationError,
    {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 20000
    }
  );
}

function stopWatching() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  isSharing = false;
  setButtons(false);
}

async function stopDelivery() {
  if (!isSharing) return;

  if (!confirm('Stop sharing your live delivery location?')) return;

  stopWatching();
  showStatus('Stopping GPS sharing...');

  const { error } = await db.rpc(
    'stop_delish_delivery_with_token',
    {
      p_delivery_token: deliveryToken
    }
  );

  if (error) {
    showStatus(
      'GPS stopped on this phone, but the server could not confirm revocation. Contact the restaurant.'
    );
    return;
  }

  showStatus('GPS sharing stopped successfully.');
}

window.startDelivery = startDelivery;
window.stopDelivery = stopDelivery;

setButtons(false);
validatePage();
