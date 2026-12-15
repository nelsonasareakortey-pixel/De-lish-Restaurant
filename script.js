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
   FOOD IMAGE FALLBACKS
========================================= */

const fallbackImages = {
  'assorted-jollof-standard':
    'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=900&q=85',

  'assorted-fried-rice-standard':
    'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=900&q=85',

  'assorted-fried-rice-jumbo':
    'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=900&q=85',

  'jollof-grilled-chicken':
    'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85',

  'banku-tilapia':
    'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=900&q=85',

  'yam-chips-wings':
    'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=900&q=85',

  'chicken-shawarma':
    'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?auto=format&fit=crop&w=900&q=85',

  'mixed-shawarma':
    'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?auto=format&fit=crop&w=900&q=85',

  'beef-kebab':
    'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=900&q=85',

  'pineapple-ginger-juice':
    'https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=85'
};

const generalFoodImage =
  'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85';

function getDishImage(item) {
  const savedImage = safeImage(item.image_url);

  if (savedImage) return savedImage;

  return fallbackImages[item.id] || generalFoodImage;
}

/* =========================================
   DE'LISH 2.0 — INTRO ANIMATION CONTROLLER
========================================= */

function hideIntro() {
  const intro = $('intro-screen');
  if (!intro) return;

  intro.style.opacity = '0';
  intro.style.visibility = 'hidden';
  intro.style.pointerEvents = 'none';

  setTimeout(() => {
    intro.style.display = 'none';
  }, 900);
}

function startDelishIntro() {
  const intro = $('intro-screen');
  if (!intro) return;

  intro.style.display = 'flex';
  intro.style.opacity = '1';
  intro.style.visibility = 'visible';
  intro.style.pointerEvents = 'auto';

  // Allow the scooter and branding animation to finish.
  setTimeout(hideIntro, 6100);
}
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

function showStatus(message, isError = false) {
  const status = $('checkout-status');
  if (!status) return;

  status.textContent = message;
  status.style.color = isError ? '#e35d5d' : '';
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
   NORMALIZE SUPABASE RESPONSE
========================================= */

function normalizeMenuResponse(data) {
  let result = data;

  if (typeof result === 'string') {
    try {
      result = JSON.parse(result);
    } catch {
      throw new Error('The menu response could not be read.');
    }
  }

  if (Array.isArray(result)) {
    result = result[0] || {};
  }

  if (result?.data && !result.items) {
    result = result.data;
  }

  return {
    items: Array.isArray(result?.items)
      ? result.items
      : [],

    categories: Array.isArray(result?.categories)
      ? result.categories
      : [],

    tables: Array.isArray(result?.tables)
      ? result.tables
      : []
  };
}

/* =========================================
   LOAD LIVE MENU
========================================= */

async function loadMenu() {
  const grid = $('menu-grid');

  if (!grid) {
    console.error('Menu container #menu-grid was not found.');
    return;
  }

  if (!db) {
    grid.innerHTML = `
      <p class="menu-error">
        Online ordering is not configured.
        Please contact the restaurant.
      </p>
    `;
    return;
  }

  grid.innerHTML = '<p>Loading the De\'lish menu...</p>';

  try {
    const { data, error } = await db.rpc(
      'get_delish_public_menu'
    );

    if (error) throw error;

    const result = normalizeMenuResponse(data);

    categories = result.categories;
    menuItems = result.items;
    restaurantTables = result.tables;

    console.log('De\'lish menu loaded:', {
      items: menuItems.length,
      categories: categories.length,
      tables: restaurantTables.length
    });

    renderCategories();
    renderTables();
    renderMenu();

  } catch (error) {
    console.error('Menu loading error:', error);

    grid.innerHTML = `
      <div class="menu-error">
        <h3>Menu temporarily unavailable</h3>
        <p>${escapeHtml(error.message || 'Please try again.')}</p>
        <button type="button" id="retry-menu">TRY AGAIN</button>
      </div>
    `;

    $('retry-menu')?.addEventListener('click', loadMenu);
  }
}

/* =========================================
   CATEGORY FILTERS
========================================= */

function renderCategories() {
  const holder = $('menu-filters');
  if (!holder) return;

  holder.innerHTML = `
    <button
      class="filter active"
      type="button"
      data-filter="all">
      ALL
    </button>
  `;

  categories.forEach(category => {
    const button = document.createElement('button');

    button.type = 'button';
    button.className = 'filter';
    button.dataset.filter = String(category.id);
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

    const image = getDishImage(item);

    card.innerHTML = `
      <div class="dish-image-wrap">
        <img
          class="dish-image"
          src="${escapeHtml(image)}"
          alt="${escapeHtml(item.name)}"
          loading="lazy">

        <span class="dish-image-label">DE'LISH</span>
      </div>

      <div class="dish-info">
        <div class="dish-description">
          <h3>${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.description || 'Freshly prepared with care.')}</p>
        </div>

        <b class="dish-price">${money(item.price)}</b>

        <button class="add-to-cart" type="button">
          ${
            item.option_groups?.length
              ? 'CUSTOMIZE & ADD +'
              : 'ADD TO ORDER +'
          }
        </button>
      </div>
    `;

    const img = card.querySelector('.dish-image');

    img.addEventListener('error', () => {
      if (img.dataset.fallbackUsed !== 'yes') {
        img.dataset.fallbackUsed = 'yes';
        img.src = generalFoodImage;
      } else {
        img.style.display = 'none';
      }
    });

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

  if ($('custom-dish-name')) {
    $('custom-dish-name').textContent = item.name;
  }

  if ($('custom-dish-description')) {
    $('custom-dish-description').textContent =
      item.description || '';
  }

  if ($('customization-message')) {
    $('customization-message').textContent = '';
  }

  const holder = $('customization-groups');
  if (!holder) {
    addToCart(item, []);
    return;
  }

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
          min="${Math.max(1, Number(option.minimum_quantity || 0))}"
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

  const dialog = $('customization-dialog');

  if (dialog && typeof dialog.showModal === 'function') {
    dialog.showModal();
  }
}

function enforceSingleSelection(group, currentOption, checkbox) {
  if (
    group.selection_type !== 'single' &&
    group.allows_multiple !== false
  ) {
    return;
  }

  if (!checkbox.checked) return;

  const holder = $('customization-groups');
  if (!holder) return;

  holder.querySelectorAll('.customization-option').forEach(row => {
    const input = row.querySelector('.custom-option');
    if (!input) return;

    if (input.dataset.optionId === String(currentOption.id)) return;

    const option = (group.options || []).find(
      item => String(item.id) === input.dataset.optionId
    );

    if (!option) return;

    input.checked = false;
    selectedOptions.delete(option.id);

    const quantity = row.querySelector('.custom-option-quantity');
    if (quantity) quantity.disabled = true;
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

  if ($('custom-dish-total')) {
    $('custom-dish-total').textContent = money(total);
  }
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
    if ($('customization-message')) {
      $('customization-message').textContent = error;
    }
    return;
  }

  const options = [...selectedOptions.values()].map(selection => ({
    option_id: selection.option_id,
    quantity: selection.quantity
  }));

  addToCart(selectedDish, options);

  $('customization-dialog')?.close();
});

$('close-customization')?.addEventListener('click', () => {
  $('customization-dialog')?.close();
});

/* =========================================
   BASKET — DE'LISH 2.0
========================================= */

function addToCart(item, options = []) {
  const signature = JSON.stringify(
    [...options].sort((a, b) =>
      String(a.option_id).localeCompare(String(b.option_id))
    )
  );

  const key = item.id + '|' + signature;
  const existing = cart.get(key);

  if (existing) {
    existing.qty += 1;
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

function findOption(itemId, optionId) {
  const item = menuItems.find(menu => menu.id === itemId);

  for (const group of item?.option_groups || []) {
    const option = (group.options || []).find(
      option => String(option.id) === String(optionId)
    );

    if (option) return option;
  }

  return null;
}

function cartLineTotal(item) {
  const extras = (item.options || []).reduce((sum, selection) => {
    const option = findOption(item.id, selection.option_id);

    return sum +
      Number(option?.price_adjustment || 0) *
      Number(selection.quantity || 1);
  }, 0);

  return (Number(item.price) + extras) * Number(item.qty);
}

/* BASKET DESIGN */

(function addBasketStyles() {
  if (document.getElementById('delish-basket-styles')) return;

  const style = document.createElement('style');
  style.id = 'delish-basket-styles';

  style.textContent = `
    #cart-items {
      display: grid;
      gap: 14px;
    }

    #cart-items .cart-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      padding: 17px;
      background: linear-gradient(135deg, #10251a, #09150e);
      border: 1px solid rgba(53,220,136,.2);
      border-radius: 17px;
      animation: delishCartIn .35s ease both;
      transition: border-color .25s, transform .25s;
    }

    #cart-items .cart-row:hover {
      border-color: #35dc88;
      transform: translateY(-2px);
    }

    #cart-items .cart-item-details {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }

    #cart-items .cart-item-details strong {
      color: #fff;
      font-size: 15px;
    }

    #cart-items .cart-item-details small {
      color: #b6c9bb;
      font-size: 12px;
    }

    #cart-items .cart-item-details span {
      color: #9baa9f;
      font-size: 12px;
    }

    #cart-items .cart-line-price {
      grid-column: 1;
      color: #35dc88;
      font-size: 16px;
      font-weight: 800;
    }

    #cart-items .qty-controls {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 6px;
      border: 1px solid rgba(53,220,136,.25);
      border-radius: 30px;
      background: #07130d;
      position: relative;
      z-index: 2;
    }

    #cart-items .qty-controls button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: #16a765;
      color: white;
      font-size: 22px;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
      pointer-events: auto;
      transition: transform .2s, background .2s;
    }

    #cart-items .qty-controls button:hover {
      background: #35dc88;
      color: #07130d;
      transform: scale(1.1);
    }

    #cart-items .qty-controls button:active {
      transform: scale(.9);
    }

    #cart-items .qty-controls b {
      min-width: 18px;
      text-align: center;
      color: #fff;
      font-size: 15px;
    }

    #cart-items .remove-item {
      grid-column: 2;
      justify-self: end;
      border: 0;
      background: transparent;
      color: #e6a17d;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 1px;
      cursor: pointer;
      padding: 8px;
    }

    #cart-items .remove-item:hover {
      color: #ff6b6b;
    }

    #cart-items .empty-cart {
      padding: 28px 18px;
      text-align: center;
      border: 1px dashed rgba(53,220,136,.35);
      border-radius: 16px;
      color: #a9b8ad;
      background: rgba(22,167,101,.05);
    }

    #cart-total {
      color: #35dc88;
      font-weight: 900;
      transition: transform .2s;
    }

    @keyframes delishCartIn {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @media(max-width:480px) {
      #cart-items .cart-row {
        padding: 13px;
        gap: 9px;
      }

      #cart-items .qty-controls {
        gap: 7px;
      }

      #cart-items .qty-controls button {
        width: 32px;
        height: 32px;
      }
    }
  `;

  document.head.appendChild(style);
})();

/* RENDER BASKET */

function renderCart() {
  const holder = $('cart-items');
  if (!holder) return;

  // Attach ONE reliable click handler to the basket container.
  if (!holder.dataset.eventsBound) {
    holder.dataset.eventsBound = 'true';

    holder.addEventListener('click', event => {
      const button = event.target.closest('[data-cart-action]');
      if (!button || !holder.contains(button)) return;

      event.preventDefault();
      event.stopPropagation();

      const action = button.dataset.cartAction;
      const key = decodeURIComponent(button.dataset.cartKey || '');

      if (!cart.has(key)) return;

      if (action === 'increase') {
        changeQty(key, 1);
      }

      if (action === 'decrease') {
        changeQty(key, -1);
      }

      if (action === 'remove') {
        cart.delete(key);
        renderCart();
      }
    });
  }

  let count = 0;
  let total = 0;

  if (!cart.size) {
    holder.innerHTML = `
      <div class="empty-cart">
        <div style="font-size:35px;margin-bottom:10px">🛍️</div>
        <strong>Your basket is empty</strong>
        <p>Explore our menu and add something delicious.</p>
      </div>
    `;
  } else {
    holder.innerHTML = '';

    cart.forEach((item, key) => {
      count += Number(item.qty);

      const lineTotal = cartLineTotal(item);
      total += lineTotal;

      const row = document.createElement('div');
      row.className = 'cart-row';

      const extras = (item.options || []).map(selection => {
        const option = findOption(item.id, selection.option_id);

        return option
          ? `<small>${escapeHtml(option.name)} × ${Number(selection.quantity || 1)}</small>`
          : '';
      }).join('');

      const safeKey = encodeURIComponent(key);

      row.innerHTML = `
        <div class="cart-item-details">
          <strong>${escapeHtml(item.name)}</strong>
          ${extras}
          <span>${money(item.price)} base price</span>
        </div>

        <div class="qty-controls">
          <button
            type="button"
            data-cart-action="decrease"
            data-cart-key="${safeKey}"
            aria-label="Decrease quantity"
          >−</button>

          <b>${item.qty}</b>

          <button
            type="button"
            data-cart-action="increase"
            data-cart-key="${safeKey}"
            aria-label="Increase quantity"
          >+</button>
        </div>

        <strong class="cart-line-price">${money(lineTotal)}</strong>

        <button
          type="button"
          class="remove-item"
          data-cart-action="remove"
          data-cart-key="${safeKey}"
        >REMOVE ×</button>
      `;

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

/* CHANGE QUANTITY */

function changeQty(key, change) {
  const item = cart.get(key);
  if (!item) return;

  item.qty = Number(item.qty) + Number(change);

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
    if (status) {
      status.textContent =
        'Please add at least one dish to your basket.';
    }
    return;
  }

  if (!db) {
    if (status) {
      status.textContent =
        'Online ordering is not configured.';
    }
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

/* =========================================
   INITIALISE WEBSITE
========================================= */

renderCart();
loadMenu();

document.querySelectorAll('input[name="fulfilment"]').forEach(input => {
  if (input.checked) {
    input.dispatchEvent(new Event('change'));
  }
});

startDelishIntro();
