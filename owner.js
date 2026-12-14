document.getElementById('login-message').textContent =
  'Owner JavaScript is running.';
const cfg = window.DELISH_CONFIG || {};

const db = window.supabase.createClient(
  cfg.SUPABASE_URL,
  cfg.SUPABASE_ANON_KEY
);

const $ = id => document.getElementById(id);

let categories = [];
let menuItems = [];

const loginSection = $('login-section');
const dashboard = $('dashboard');
const logoutBtn = $('logout-btn');

function showMessage(id, message) {
  $(id).textContent = message;
}

function makeSlug(value) {
  return value.toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function checkOwner() {
  const { data: { user } } = await db.auth.getUser();

  if (!user) {
    showLogin();
    return;
  }

  const { data, error } = await db
    .from('restaurant_staff')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || data?.role !== 'owner') {
    await db.auth.signOut();
    showLogin();
    showMessage(
      'login-message',
      'Access denied. This account is not an owner account.'
    );
    return;
  }

  loginSection.classList.add('hidden');
  dashboard.classList.remove('hidden');
  logoutBtn.classList.remove('hidden');

  await loadCategories();
  await loadMenu();
}

function showLogin() {
  loginSection.classList.remove('hidden');
  dashboard.classList.add('hidden');
  logoutBtn.classList.add('hidden');
}

$('login-form').addEventListener('submit', async event => {
  event.preventDefault();

  const button = $('login-btn');
  button.disabled = true;
  showMessage('login-message', 'Signing in...');

  const { error } = await db.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('password').value
  });

  button.disabled = false;

  if (error) {
    showMessage('login-message', error.message);
    return;
  }

  await checkOwner();
});

logoutBtn.addEventListener('click', async () => {
  await db.auth.signOut();
  showLogin();
});

async function loadCategories() {
  const select = $('dish-category');
  select.innerHTML = '<option value="">Select category</option>';

  const { data, error } = await db
    .from('delish_menu_categories')
    .select('id, name')
    .eq('active', true)
    .order('sort_order');

  if (error) {
    showMessage('menu-message', error.message);
    return;
  }

  categories = data || [];

  categories.forEach(category => {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    select.appendChild(option);
  });
}

async function loadMenu() {
  const tbody = $('menu-list');
  tbody.replaceChildren();

  const { data, error } = await db
    .from('delish_menu_items')
    .select('*')
    .order('sort_order')
    .order('name');

  if (error) {
    showMessage('menu-message', error.message);
    return;
  }

  menuItems = data || [];

  if (!menuItems.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 5;
    cell.textContent = 'No menu items found.';
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  menuItems.forEach(item => {
    const row = document.createElement('tr');

    const imageCell = document.createElement('td');
    if (item.image_url) {
      const img = document.createElement('img');
      img.src = item.image_url;
      img.alt = item.name;
      img.className = 'food-img';
      img.onerror = () => img.remove();
      imageCell.appendChild(img);
    } else {
      imageCell.textContent = 'No image';
    }

    const nameCell = document.createElement('td');
    nameCell.textContent = item.name;

    const priceCell = document.createElement('td');
    priceCell.textContent =
      'GH₵ ' + Number(item.price).toFixed(2);

    const statusCell = document.createElement('td');
    statusCell.textContent =
      item.active ? 'Published' : 'Hidden';

    const actionCell = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'actions';

    const editBtn = document.createElement('button');
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => editDish(item.id));

    const toggleBtn = document.createElement('button');
    toggleBtn.textContent = item.active ? 'Hide' : 'Publish';
    toggleBtn.className = 'secondary';
    toggleBtn.addEventListener('click', () => toggleDish(item));

    actions.append(editBtn, toggleBtn);
    actionCell.appendChild(actions);

    row.append(
      imageCell,
      nameCell,
      priceCell,
      statusCell,
      actionCell
    );

    tbody.appendChild(row);
  });
}

$('menu-form').addEventListener('submit', async event => {
  event.preventDefault();

  const button = $('save-dish');
  button.disabled = true;
  showMessage('menu-message', 'Saving dish...');

  const id = $('item-id').value;
  const name = $('dish-name').value.trim();
  const price = Number($('dish-price').value);
  const categoryId = $('dish-category').value;
  const image = $('dish-image').value.trim();

  if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
    showMessage('menu-message', 'Please enter valid dish details.');
    button.disabled = false;
    return;
  }

  const dish = {
    name,
    description: $('dish-description').value.trim(),
    category_id: categoryId,
    price,
    image_url: image || null,
    sort_order: Number($('dish-order').value) || 0
  };

  let result;

  if (id) {
    result = await db
      .from('delish_menu_items')
      .update(dish)
      .eq('id', id);
  } else {
    dish.id = makeSlug(name) + '-' + Date.now();
    dish.active = false;

    result = await db
      .from('delish_menu_items')
      .insert(dish);
  }

  button.disabled = false;

  if (result.error) {
    showMessage('menu-message', result.error.message);
    return;
  }

  showMessage(
    'menu-message',
    id
      ? 'Dish updated successfully!'
      : 'Dish added successfully. It is hidden until published.'
  );

  resetForm();
  await loadMenu();
});

function editDish(id) {
  const item = menuItems.find(dish => dish.id === id);
  if (!item) return;

  $('item-id').value = item.id;
  $('dish-name').value = item.name || '';
  $('dish-description').value = item.description || '';
  $('dish-price').value = item.price;
  $('dish-category').value = item.category_id || '';
  $('dish-image').value = item.image_url || '';
  $('dish-order').value = item.sort_order || 0;

  $('save-dish').textContent = 'Save Changes';
  $('cancel-edit').classList.remove('hidden');

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function toggleDish(item) {
  const action = item.active ? 'hide' : 'publish';

  if (!confirm(Are you sure you want to ${action} ${item.name}?)) {
    return;
  }

  const { error } = await db
    .from('delish_menu_items')
    .update({ active: !item.active })
    .eq('id', item.id);

  if (error) {
    showMessage('menu-message', error.message);
    return;
  }

  showMessage('menu-message', 'Menu visibility updated.');
  await loadMenu();
}

function resetForm() {
  $('menu-form').reset();
  $('item-id').value = '';
  $('dish-order').value = 0;
  $('save-dish').textContent = 'Add Dish';
  $('cancel-edit').classList.add('hidden');
}

$('cancel-edit').addEventListener('click', resetForm);
$('refresh-menu').addEventListener('click', loadMenu);

checkOwner();
