(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  const cfg = window.DELISH_CONFIG || {};

  const loginSection = $('login-section');
  const dashboard = $('dashboard');
  const loginForm = $('login-form');
  const loginMessage = $('login-message');

  if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
    loginMessage.textContent = 'System error: Supabase configuration is missing.';
    return;
  }

  const db = window.supabase.createClient(
    cfg.SUPABASE_URL,
    cfg.SUPABASE_ANON_KEY
  );

  let categories = [];
  let menuItems = [];

  function showMessage(message, error = false) {
    loginMessage.textContent = message;
    loginMessage.style.color = error ? '#b42318' : '#187044';
  }

  function showDashboard() {
    loginSection.style.display = 'none';
    dashboard.style.display = 'block';
  }

  function showLogin() {
    dashboard.style.display = 'none';
    loginSection.style.display = 'grid';
  }

  async function checkOwner() {
    const { data: { user }, error } = await db.auth.getUser();

    if (error || !user) {
      showLogin();
      return;
    }

    const { data, error: staffError } = await db
      .from('restaurant_staff')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'owner')
      .maybeSingle();

    if (staffError || !data) {
      await db.auth.signOut();
      showLogin();
      showMessage('Access denied. Owner account required.', true);
      return;
    }

    showDashboard();
    await loadCategories();
    await loadMenu();
  }

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();

    const button = $('login-btn');
    button.disabled = true;
    button.textContent = 'Signing in...';
    showMessage('Connecting to your account...');

    try {
      const { data, error } = await db.auth.signInWithPassword({
        email: $('email').value.trim(),
        password: $('password').value
      });

      if (error) throw error;

      if (!data.user) throw new Error('Login was unsuccessful.');

      await checkOwner();

    } catch (error) {
      showMessage(error.message || 'Login failed.', true);
    } finally {
      button.disabled = false;
      button.textContent = 'Sign In';
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    await db.auth.signOut();
    showLogin();
  });

  document.querySelectorAll('.nav[data-section]').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav[data-section]').forEach(nav => {
        nav.classList.remove('active');
      });

      button.classList.add('active');

      document.querySelectorAll('.section').forEach(section => {
        section.classList.remove('active');
      });

      $(button.dataset.section).classList.add('active');
      $('page-title').textContent = button.textContent;
    });
  });

  async function loadCategories() {
    const { data, error } = await db
      .from('delish_menu_categories')
      .select('id,name')
      .order('sort_order');

    if (error) {
      $('menu-message').textContent = 'Could not load categories: ' + error.message;
      return;
    }

    categories = data || [];

    $('dish-category').innerHTML =
      '<option value="">Choose category</option>' +
      categories.map(category =>
        <option value="${category.id}">${escapeHTML(category.name)}</option>
      ).join('');
  }

  async function loadMenu() {
    $('menu-list').textContent = 'Loading menu...';

    const { data, error } = await db
      .from('delish_menu_items')
      .select('*')
      .order('sort_order');

    if (error) {
      $('menu-list').textContent = 'Could not load menu: ' + error.message;
      return;
    }

    menuItems = data || [];

    $('total-dishes').textContent = menuItems.length;

    $('menu-list').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Dish</th>
            <th>Price</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${menuItems.map(item => `
            <tr>
              <td>${escapeHTML(item.name)}</td>
              <td>GH₵ ${Number(item.price).toFixed(2)}</td>
              <td>${item.active ? 'Available' : 'Unavailable'}</td>
              <td>
                <button class="secondary edit-btn" data-id="${item.id}">Edit</button>
                <button class="toggle-btn" data-id="${item.id}">
                  ${item.active ? 'Disable' : 'Enable'}
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    $('menu-list').querySelectorAll('.edit-btn').forEach(button => {
      button.addEventListener('click', () => editDish(button.dataset.id));
    });

    $('menu-list').querySelectorAll('.toggle-btn').forEach(button => {
      button.addEventListener('click', () => toggleDish(button.dataset.id));
    });
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]);
  }

  $('new-dish').addEventListener('click', () => {
    $('menu-form').reset();
    $('item-id').value = '';
    $('menu-form').style.display = 'block';
    $('menu-message').textContent = '';
  });

  $('cancel-edit').addEventListener('click', () => {
    $('menu-form').style.display = 'none';
  });

  function editDish(id) {
    const item = menuItems.find(dish => String(dish.id) === String(id));
    if (!item) return;

    $('item-id').value = item.id;
    $('dish-name').value = item.name || '';
    $('dish-description').value = item.description || '';
    $('dish-category').value = item.category_id || '';
    $('dish-price').value = item.price || '';
    $('dish-image').value = item.image_url || '';
    $('dish-order').value = item.sort_order || 0;

    $('menu-form').style.display = 'block';
  }

  $('menu-form').addEventListener('submit', async event => {
    event.preventDefault();

    const id = $('item-id').value;

    const item = {
      name: $('dish-name').value.trim(),
      description: $('dish-description').value.trim(),
      category_id: $('dish-category').value || null,
      price: Number($('dish-price').value),
      image_url: $('dish-image').value.trim() || null,
      sort_order: Number($('dish-order').value) || 0
    };

    if (!item.name || !Number.isFinite(item.price) || item.price < 0) {
      $('menu-message').textContent = 'Enter a valid dish name and price.';
      return;
    }

    $('save-dish').disabled = true;

    const result = id
      ? await db.from('delish_menu_items').update(item).eq('id', id)
      : await db.from('delish_menu_items').insert({
          ...item,
          active: true
        });

    $('save-dish').disabled = false;

    if (result.error) {
      $('menu-message').textContent = 'Error: ' + result.error.message;
      return;
    }

    $('menu-message').textContent = 'Dish saved successfully.';
    $('menu-form').style.display = 'none';

    await loadMenu();
  });

  async function toggleDish(id) {
    const item = menuItems.find(dish => String(dish.id) === String(id));
    if (!item) return;

    const action = item.active ? 'disable' : 'enable';

    if (!confirm(Are you sure you want to ${action} ${item.name}?)) return;

    const { error } = await db
      .from('delish_menu_items')
      .update({ active: !item.active })
      .eq('id', id);

    if (error) {
      alert(error.message);
      return;
    }

    await loadMenu();
  }

  $('refresh-menu').addEventListener('click', loadMenu);

  async function loadOverview() {
    const { count, error } = await db
      .from('delish_orders')
      .select('*', { count: 'exact', head: true });

    if (!error) $('total-orders').textContent = count ?? 0;

    const { count: stockCount, error: stockError } = await db
      .from('delish_inventory_items')
      .select('*', { count: 'exact', head: true });

    if (!stockError) $('total-stock').textContent = stockCount ?? 0;
  }

  db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') showLogin();
  });

  checkOwner().then(loadOverview).catch(error => {
    showLogin();
    showMessage(error.message || 'Unable to load dashboard.', true);
  });

})();
