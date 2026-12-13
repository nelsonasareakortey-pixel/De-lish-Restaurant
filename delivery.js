import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let activeOrderId = null;
let watchId = null;
let lastUpdateTime = 0;

const statusElement = document.getElementById("status");

function showStatus(message) {
  if (statusElement) statusElement.textContent = message;
}

// Start sharing the delivery person's location
window.startDelivery = async function () {
  const orderInput = document.getElementById("orderId");
  const orderId = orderInput?.value.trim();

  // Validate that the order ID is a UUID
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!orderId || !uuidPattern.test(orderId)) {
    showStatus("Please enter a valid order UUID.");
    return;
  }

  if (!navigator.geolocation) {
    showStatus("Your browser does not support GPS location.");
    return;
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    showStatus("Please sign in to your De'lish staff account first.");
    return;
  }

  activeOrderId = orderId;
  lastUpdateTime = 0;

  showStatus("Requesting location permission...");

  watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const now = Date.now();

      // Send updates at most once every 5 seconds
      if (now - lastUpdateTime < 5000) return;
      lastUpdateTime = now;

      const { latitude, longitude, accuracy } = position.coords;

      const { error } = await supabase.rpc(
        "update_delish_delivery_location",
        {
          p_order_id: activeOrderId,
          p_latitude: latitude,
          p_longitude: longitude,
          p_accuracy: accuracy
        }
      );

      if (error) {
        showStatus("Location update failed: " + error.message);
        return;
      }

      showStatus(
        "Location sharing is active. Last update: " +
        new Date().toLocaleTimeString()
      );
    },
    (error) => {
      showStatus("GPS error: " + error.message);
    },
    {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 20000
    }
  );

  showStatus("GPS started. Waiting for your location...");
};

// Stop sharing the delivery person's location
window.stopDelivery = async function () {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  if (!activeOrderId) {
    showStatus("There is no active delivery.");
    return;
  }

  const { error } = await supabase.rpc(
    "stop_delish_delivery_location",
    {
      p_order_id: activeOrderId
    }
  );

  if (error) {
    showStatus("Could not stop sharing: " + error.message);
    return;
  }

  activeOrderId = null;
  showStatus("Location sharing has stopped.");
};
