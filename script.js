/* =========================================
   DE'LISH RESTAURANT — CUSTOMER WEBSITE
   Supabase-powered menu and ordering
========================================= */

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

const $ = id => document.getElementById(id);

let menuItems = [];
let categories = [];
let restaurantTables = [];
let activeCategory = 'all';
let searchTerm = '';
let liveLocation = null;
let selectedDish = null;
let selectedOptions = new Map();

const cart = new Map();

/* =========================================
   INTRO SCREEN FAILSAFE
========================================= */

function hideIntro() {
  const intro = $('intro-screen');
  if (!intro) return;

  intro.classList.add('intro-hidden');
  intro.style.opacity = '0';
  intro.style.visibility = 'hidden';
  intro.style.pointerEvents = 'none';

  setTimeout(() => {
    intro.style.display = 'none';
  }, 700);
}

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(hideIntro, 900);
});

window.addEventListener('load', hideIntro);
setTimeout(hideIntro, 5000);

/* =========================================
   GENERAL HELPERS
========================================= */

function money(value) {
  return 'GH₵' + Number(value || 0).toFixed(2);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

function safeImage(url) {
  if (!url) return '';

  try {
    const parsed = new URL(url, location.href);

    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return '';
    }

    return parsed.href;
  } catch {
    return '';
  }
}

/* =========================================
   NAVIGATION
========================================= */

const toggle = document.querySelector('.nav-toggle');
const nav = document.querySelector('.nav');

toggle?.addEventListener('click', () => {
  if (!nav) return;

  const open = nav.classList.toggle('open');

  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? '×' : '☰';
});

document.querySelectorAll('.nav a').forEach(link => {
  link.addEventListener('click', () => {
    nav?.classList.remove('open');
    toggle?.setAttribute('aria-expanded', 'false');

    if (toggle) toggle.textContent = '☰';
  });
});

if ($('year')) {
  $('year').textContent = new Date().getFullYear();
}

/* =========================================
   LOAD LIVE MENU
========================================= */

async function loadMenu() {
  const grid = $('menu-grid');

  if (!grid) return;

  if (!db) {
    grid.innerHTML =
      '<p>Online ordering is not configured. Please contact the restaurant.</p>';
    return;
  }

  grid.innerHTML = '<p>Loading the De\'lish menu...</p>';

  try {
    const { data, error } = await db.rpc(
      'get_delish_public_menu'
    );

    if (error) throw error;

    categories = data?.categories || [];
    menuItems = data?.items || [];
    restaurantTables = data?.tables || [];

    renderCategories();
    renderTables();
    renderMenu();

  } catch (error) {
    console.error('Menu loading error:', error);

    grid.innerHTML = `
      <p>We couldn't load the menu.
      Please refresh the page or try again shortly.</p>
    `;
  }
}

/* =========================================
   CATEGORY FILTERS
========================================= */

function renderCategories() {
  const holder = $('menu-filters');
  if (!holder) return;

  holder.innerHTML = `
    <button class="filter active" type="button" data-filter="all">
      ALL
    </button>
  `;

  categories.forEach(category => {
    const button = document.createElement('button');

    button.type = 'button';
    button.className = 'filter';
    button.dataset.filter = category.id;
    button.textContent = category.name;

    holder.appendChild(button);
  });

  holder.querySelectorAll('.filter').forEach(button => {
    button.addEventListener('click', () => {
      activeCategory = button.dataset.filter;

      holder.querySelectorAll('.filter').forEach(item => {
        item.classList.toggle(
          'active',
          item.dataset.filter === activeCategory
        );
      });

      renderMenu();
    });
  });
}

/* =========================================
   MENU SEARCH
========================================= */

$('menu-search')?.addEventListener('input', event => {
  searchTerm = event.target.value.trim().toLowerCase();
  renderMenu();
});

/* =========================================
   RENDER MENU
========================================= */

function renderMenu() {
  const grid = $('menu-grid');
  if (!grid) return;

  const filtered = menuItems.filter(item => {
    const categoryMatches =
      activeCategory === 'all' ||
      String(item.category_id) === String(activeCategory);

    const searchMatches = [
      item.name,
      item.description
    ].join(' ').toLowerCase().includes(searchTerm);

    return categoryMatches && searchMatches;
  });

  if (!filtered.length) {
    grid.innerHTML = `
      <p class="empty-cart">
        No dishes found. Try another search or category.
      </p>
    `;
    return;
  }

  grid.innerHTML = '';

  filtered.forEach(item => {
    const card = document.createElement('article');
    card.className = 'dish';
    card.dataset.menuId = item.id;

    const image = safeImage(item.image_url);

    card.innerHTML = `
      ${
        image
          ? `<img src="${escapeHtml(image)}"
               alt="${escapeHtml(item.name)}"
               loading="lazy">`
          : '<div class="dish-placeholder">DE\'LISH</div>'
      }

      <div class="dish-info">
        <div>
          <h3>${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.description || '')}</p>
        </div>

        <b>${money(item.price)}</b>

        <button class="add-to-cart" type="button">
          ${
            item.option_groups?.length
              ? 'CUSTOMIZE & ADD +'
              : 'ADD TO ORDER +'
          }
        </button>
      </div>
    `;

    card.querySelector('.add-to-cart').addEventListener(
      'click',
      () => openCustomization(item)
    );

    grid.appendChild(card);
  });
}

/* =========================================
   RESTAURANT TABLES
========================================= */

function renderTables() {
  const select = $('table-select');
  if (!select) return;

  select.innerHTML = `
    <option value="">Choose a table</option>
  `;

  restaurantTables.forEach(table => {
    const option = document.createElement('option');

    option.value = table.id;
    option.textContent =
      `Table ${table.table_number} · ${table.capacity} seats`;

    select.appendChild(option);
  });
}

/* =========================================
   CUSTOMIZATION DIALOG
========================================= */

function openCustomization(item) {
  selectedDish = item;
  selectedOptions = new Map();

  $('custom-dish-name').textContent = item.name;
  $('custom-dish-description').textContent =
    item.description || '';

  $('customization-message').textContent = '';

  const holder = $('customization-groups');
  if (!holder) return;

  holder.innerHTML = '';

  const groups = item.option_groups || [];

  if (!groups.length) {
    addToCart(item, []);
    return;
  }

  groups.forEach(group => {
    const section = document.createElement('section');
    section.className = 'customization-group';

    section.innerHTML = `
      <h3>${escapeHtml(group.name)}</h3>

      ${
        group.description
          ? `<p>${escapeHtml(group.description)}</p>`
          : ''
      }

      <small>
        ${
          group.required
            ? 'Required selection'
            : 'Optional — your dish price stays unchanged unless you add extras'
        }
      </small>

      <div class="customization-options"></div>
    `;

    const optionsHolder =
      section.querySelector('.customization-options');

    (group.options || []).forEach(option => {
      const row = document.createElement('div');
      row.className = 'customization-option';

      row.innerHTML = `
        <label>
          <input
            type="checkbox"
            class="custom-option"
            data-option-id="${escapeHtml(option.id)}">

          <span>${escapeHtml(option.name)}</span>

          <b>
            ${
              Number(option.price_adjustment) > 0
                ? '+' + money(option.price_adjustment)
                : money(option.price_adjustment)
            }
          </b>
        </label>

        <input
          type="number"
          class="custom-option-quantity"
          min="${Number(option.minimum_quantity || 0)}"
          max="${Number(option.maximum_quantity || 20)}"
          value="1"
          aria-label="Quantity of ${escapeHtml(option.name)}"
          disabled>
      `;

      const checkbox = row.querySelector('.custom-option');
      const quantity = row.querySelector('.custom-option-quantity');

      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          const max = Number(option.maximum_quantity || 20);
          const min = Number(option.minimum_quantity || 0);

          quantity.disabled = option.allows_quantity === false;
          quantity.value = Math.max(1, min || 1);
          quantity.max = max;

          selectedOptions.set(option.id, {
            option_id: option.id,
            quantity: 1,
            option,
            group
          });

          enforceSingleSelection(group, option, checkbox);

        } else {
          quantity.disabled = true;
          selectedOptions.delete(option.id);
        }

        updateCustomizationTotal();
      });

      quantity.addEventListener('input', () => {
        const selected = selectedOptions.get(option.id);
        if (!selected) return;

        const min = Number(option.minimum_quantity || 0);
        const max = Number(option.maximum_quantity || 20);

        let value = parseInt(quantity.value, 10);

        if (!Number.isFinite(value)) value = 1;

        value = Math.max(1, Math.min(max, value));

        if (min > 0) value = Math.max(min, value);

        quantity.value = value;
        selected.quantity = value;

        updateCustomizationTotal();
      });

      optionsHolder.appendChild(row);
    });

    holder.appendChild(section);
  });

  updateCustomizationTotal();

  $('customization-dialog').showModal();
}

function enforceSingleSelection(group, currentOption, checkbox) {
  if (
    group.selection_type !== 'single' &&
    group.allows_multiple !== false
  ) {
    return;
  }

  if (!checkbox.checked) return;

  (group.options || []).forEach(option => {
    if (option.id === currentOption.id) return;

    const input = document.querySelector(
      `.custom-option[data-option-id="${CSS.escape(option.id)}"]`
    );

    if (input) {
      input.checked = false;
      selectedOptions.delete(option.id);

      const row = input.closest('.customization-option');
      const quantity = row?.querySelector('.custom-option-quantity');

      if (quantity) quantity.disabled = true;
    }
  });
}

function updateCustomizationTotal() {
  if (!selectedDish) return;

  let total = Number(selectedDish.price || 0);

  selectedOptions.forEach(selection => {
    total +=
      Number(selection.option.price_adjustment || 0) *
      Number(selection.quantity || 1);
  });

  $('custom-dish-total').textContent = money(total);
}

/* =========================================
   VALIDATE CUSTOMIZATIONS
========================================= */

function validateCustomizations() {
  for (const group of selectedDish.option_groups || []) {
    const selections = [...selectedOptions.values()]
      .filter(selection => selection.group.id === group.id);

    const count = selections.length;

    const totalQuantity = selections.reduce(
      (sum, selection) => sum + selection.quantity,
      0
    );

    if (group.required && count < Number(group.min_select || 1)) {
      return `Please choose an option from ${group.name}.`;
    }

    if (count < Number(group.min_select || 0)) {
      return `Please select at least ${group.min_select} option(s) for ${group.name}.`;
    }

    if (count > Number(group.max_select ?? 999)) {
      return `You selected too many options for ${group.name}.`;
    }

    if (
      totalQuantity >
      Number(group.max_total_quantity || 50)
    ) {
      return `The maximum quantity for ${group.name} is ${group.max_total_quantity}.`;
    }
  }

  return null;
}

/* =========================================
   CONFIRM CUSTOMIZATION
========================================= */

$('confirm-customization')?.addEventListener('click', () => {
  if (!selectedDish) return;

  const error = validateCustomizations();

  if (error) {
    $('customization-message').textContent = error;
    return;
  }

  const options = [...selectedOptions.values()].map(selection => ({
    option_id: selection.option_id,
    quantity: selection.quantity
  }));

  addToCart(selectedDish, options);

  $('customization-dialog').close();
});

$('close-customization')?.addEventListener('click', () => {
  $('customization-dialog')?.close();
});

/* =========================================
   BASKET
========================================= */

function addToCart(item, options) {
  const signature = JSON.stringify(
    [...options].sort((a, b) =>
      a.option_id.localeCompare(b.option_id)
    )
  );

  const key = item.id + '|' + signature;
  const existing = cart.get(key);

  if (existing) {
    existing.qty++;
  } else {
    cart.set(key, {
      id: item.id,
      name: item.name,
      price: Number(item.price),
      qty: 1,
      options,
      signature
    });
  }

  renderCart();

  $('order-panel')?.scrollIntoView({
    behavior: 'smooth',
    block: 'nearest'
  });
}

function cartLineTotal(item) {
  const extras = item.options.reduce((sum, selection) => {
    const option = findOption(item.id, selection.option_id);

    return sum +
      Number(option?.price_adjustment || 0) *
      Number(selection.quantity || 1);
  }, 0);

  return (item.price + extras) * item.qty;
}

function findOption(itemId, optionId) {
  const item = menuItems.find(menu => menu.id === itemId);

  for (const group of item?.option_groups || []) {
    const option = (group.options || []).find(
      option => option.id === optionId
    );

    if (option) return option;
  }

  return null;
}

function renderCart() {
  const holder = $('cart-items');
  if (!holder) return;

  let count = 0;
  let total = 0;

  if (!cart.size) {
    holder.innerHTML = `
      <p class="empty-cart">
        Your basket is empty. Add something delicious from the menu.
      </p>
    `;
  } else {
    holder.innerHTML = '';

    cart.forEach((item, key) => {
      count += item.qty;

      const lineTotal = cartLineTotal(item);
      total += lineTotal;

      const row = document.createElement('div');
      row.className = 'cart-row';

      const extras = item.options.map(selection => {
        const option = findOption(item.id, selection.option_id);

        return option
          ? `<small>${escapeHtml(option.name)} × ${selection.quantity}</small>`
          : '';
      }).join('<br>');

      row.innerHTML = `
        <div class="cart-item-details">
          <strong>${escapeHtml(item.name)}</strong>
          ${extras}
          <span>${money(item.price)} base price</span>
        </div>

        <div class="qty-controls">
          <button type="button" class="decrease">−</button>
          <b>${item.qty}</b>
          <button type="button" class="increase">+</button>
        </div>

        <strong>${money(lineTotal)}</strong>

        <button type="button" class="remove-item">REMOVE</button>
      `;

      row.querySelector('.decrease').addEventListener(
        'click',
        () => changeQty(key, -1)
      );

      row.querySelector('.increase').addEventListener(
        'click',
        () => changeQty(key, 1)
      );

      row.querySelector('.remove-item').addEventListener(
        'click',
        () => {
          cart.delete(key);
          renderCart();
        }
      );

      holder.appendChild(row);
    });
  }

  if ($('cart-count')) {
    $('cart-count').textContent =
      `${count} ITEM${count === 1 ? '' : 'S'}`;
  }

  if ($('cart-total')) {
    $('cart-total').textContent = money(total);
  }
}

function changeQty(key, change) {
  const item = cart.get(key);
  if (!item) return;

  item.qty += change;

  if (item.qty <= 0) {
    cart.delete(key);
  }

  renderCart();
}

/* =========================================
   FULFILMENT
========================================= */

document.querySelectorAll(
  'input[name="fulfilment"]'
).forEach(input => {
  input.addEventListener('change', () => {
    const delivery = input.value === 'Delivery' && input.checked;
    const dineIn = input.value === 'Dine-in' && input.checked;

    if ($('delivery-fields')) {
      $('delivery-fields').hidden = !delivery;
    }

    if ($('table-fields')) {
      $('table-fields').hidden = !dineIn;
    }

    if (!delivery) {
      liveLocation = null;

      if ($('location-status')) {
        $('location-status').textContent =
          'Your location has not been shared yet.';
      }
    }

    if (!dineIn && $('table-select')) {
      $('table-select').value = '';
    }
  });
});

/* =========================================
   LIVE LOCATION
========================================= */

$('share-location')?.addEventListener('click', () => {
  const status = $('location-status');
  if (!status) return;

  if (!navigator.geolocation) {
    status.textContent =
      'Location sharing is not supported by this browser.';
    return;
  }

  status.textContent = 'Requesting location permission...';

  navigator.geolocation.getCurrentPosition(
    position => {
      liveLocation = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: Math.round(position.coords.accuracy)
      };

      status.innerHTML = `
        <strong>Location shared.</strong>
        Accuracy about ${liveLocation.accuracy} metres.
        <a
          target="_blank"
          rel="noopener"
          href="https://www.google.com/maps?q=${liveLocation.lat},${liveLocation.lng}">
          Preview map ↗
        </a>
      `;
    },
    error => {
      liveLocation = null;

      status.textContent = error.code === 1
        ? 'Location permission denied. Allow location access in browser settings.'
        : 'Could not get your location. Check GPS and try again.';
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    }
  );
});

/* =========================================
   CHECKOUT
========================================= */

$('checkout-form')?.addEventListener('submit', async event => {
  event.preventDefault();

  const status = $('checkout-status');
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');

  if (!cart.size) {
    status.textContent =
      'Please add at least one dish to your basket.';
    return;
  }

  if (!db) {
    status.textContent =
      'Online ordering is not configured.';
    return;
  }

  const data = new FormData(form);
  const fulfilment = data.get('fulfilment');

  if (!fulfilment) {
    status.textContent = 'Please choose your order type.';
    return;
  }

  if (fulfilment === 'Delivery' && !liveLocation) {
    status.textContent =
      'Please share your live location before ordering delivery.';
    return;
  }

  if (fulfilment === 'Dine-in' && !$('table-select')?.value) {
    status.textContent = 'Please select your restaurant table.';
    return;
  }

  const items = [...cart.values()].map(item => ({
    id: item.id,
    qty: item.qty,
    options: item.options
  }));

  const payload = {
    customer_name: String(data.get('customerName') || '').trim(),
    customer_phone: String(data.get('customerPhone') || '').trim(),
    fulfilment,
    table_id: fulfilment === 'Dine-in'
      ? $('table-select').value
      : null,
    delivery_address: String(data.get('deliveryAddress') || '').trim(),
    latitude: liveLocation?.lat ?? null,
    longitude: liveLocation?.lng ?? null,
    notes: String(data.get('notes') || '').trim(),
    items
  };

  if (!payload.customer_name || !payload.customer_phone) {
    status.textContent = 'Please enter your name and phone number.';
    return;
  }

  if (fulfilment === 'Delivery' && !payload.delivery_address) {
    status.textContent = 'Please enter your delivery address.';
    return;
  }

  submit.disabled = true;
  submit.textContent = 'SUBMITTING...';
  status.textContent = 'Sending your order securely...';

  try {
    const { data: result, error } = await db.rpc(
      'create_delish_order',
      { p_order: payload }
    );

    if (error) throw error;

    const order = Array.isArray(result) ? result[0] : result;

    if (!order?.order_id || !order?.tracking_token) {
      throw new Error('Order tracking details were not returned.');
    }

    cart.clear();
    renderCart();

    status.textContent = 'Order received! Opening tracking page...';

    const trackingUrl = new URL('order.html', location.href);
    trackingUrl.searchParams.set('id', order.order_id);
    trackingUrl.searchParams.set('token', order.tracking_token);

    window.location.href = trackingUrl.href;

  } catch (error) {
    console.error('Checkout error:', error);
    status.textContent = error.message || 'Could not submit your order.';
    submit.disabled = false;
    submit.textContent = 'SUBMIT ORDER ↗️';
  }
});

/* INITIALISE WEBSITE */
renderCart();
loadMenu();

document.querySelectorAll('input[name="fulfilment"]').forEach(input => {
  if (input.checked) {
    input.dispatchEvent(new Event('change'));
  }
});

hideIntro();
