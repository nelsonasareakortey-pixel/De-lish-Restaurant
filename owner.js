(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  const loginForm = $('login-form');
  const loginMessage = $('login-message');
  const menuMessage = $('menu-message');

  function message(element, text) {
    if (element) element.textContent = text;
  }

  try {
    const cfg = window.DELISH_CONFIG;

    if (!window.supabase || !cfg?.SUPABASE_URL || !cfg?.SUPABASE_ANON_KEY) {
      throw new Error('Supabase configuration is missing.');
    }

    const db = window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    );

    let menuItems = [];

    function showLogin() {
      $('login-section').classList.remove('hidden');
      $('dashboard').classList.add('hidden');
      $('logout-btn').classList.add('hidden');
    }

    async function checkOwner() {
      message(loginMessage, 'Checking owner account...');

      const { data: { user }, error: userError } =
        await db.auth.getUser();

      if (userError) throw userError;

      if (!user) {
        showLogin();
        message(loginMessage, 'Please sign in.');
        return;
      }

      const { data, error } = await db
        .from('restaurant_staff')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) throw error;

      if (data?.role !== 'owner') {
        await db.auth.signOut();
        showLogin();
        message(loginMessage, 'Access denied. Owner account required.');
        return;
      }

      $('login-section').classList.add('hidden');
      $('dashboard').classList.remove('hidden');
      $('logout-btn').classList.remove('hidden');

      message(loginMessage, '');

      await loadCategories();
      await loadMenu();
    }

    loginForm.addEventListener('submit', async event => {
      event.preventDefault();
      
loginMessage.textContent = 'LOGIN CODE IS RUNNING!';
  console.log('Login handler started');
      const button = $('login-btn');
      button.disabled = true;
      message(loginMessage, 'Signing in...');

      try {
        const { error } = await db.auth.signInWithPassword({
          email: $('email').value.trim(),
          password: $('password').value
        });

        if (error) throw error;

        await checkOwner();
      } catch (error) {
        message(loginMessage, 'Login error: ' + error.message);
      } finally {
        button.disabled = false;
      }
    });

    $('logout-btn').addEventListener('click', async () => {
      const { error } = await db.auth.signOut();

      if (error) {
        message(loginMessage, error.message);
        return;
      }

      showLogin();
      message(loginMessage, 'You have signed out.');
    });

    async function loadCategories() {
      const select = $('dish-category');
      select.innerHTML = '<option value="">Select category</option>';

      const { data, error } = await db
        .from('delish_menu_categories')
        .select('id, name')
        .eq('active', true)
        .order('sort_order');

      if (error) throw error;

      (data || []).forEach(category => {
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

      if (error) throw error;

      menuItems = data || [];

      if (!menuItems.length) {
        tbody.textContent = 'No dishes found.';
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
          imageCell.appendChild(img);
        } else {
          imageCell.textContent = 'No image';
        }

        const nameCell = document.createElement('td');
        nameCell.textContent = item.name;

        const priceCell = document.createElement('td');
        priceCell.textContent = 'GH₵ ' + Number(item.price).toFixed(2);

        const statusCell = document.createElement('td');
        statusCell.textContent = item.active ? 'Published' : 'Hidden';

        const actionCell = document.createElement('td');

        const edit = document.createElement('button');
        edit.textContent = 'Edit';
        edit.addEventListener('click', () => editDish(item.id));

        const toggle = document.createElement('button');
        toggle.textContent = item.active ? 'Hide' : 'Publish';
        toggle.className = 'secondary';
        toggle.addEventListener('click', () => toggleDish(item));

        const actions = document.createElement('div');
        actions.className = 'actions';
        actions.append(edit, toggle);
        actionCell.appendChild(actions);

        row.append(
          imageCell, nameCell, priceCell, statusCell, actionCell
        );

        tbody.appendChild(row);
      });
    }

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

      try {
        const { error } = await db
          .from('delish_menu_items')
          .update({ active: !item.active })
          .eq('id', item.id);

        if (error) throw error;

        message(menuMessage, 'Menu visibility updated.');
        await loadMenu();
      } catch (error) {
        message(menuMessage, error.message);
      }
    }

    function resetForm() {
      $('menu-form').reset();
      $('item-id').value = '';
      $('dish-order').value = 0;
      $('save-dish').textContent = 'Add Dish';
      $('cancel-edit').classList.add('hidden');
    }

    $('menu-form').addEventListener('submit', async event => {
      event.preventDefault();

      const button = $('save-dish');
      button.disabled = true;
      message(menuMessage, 'Saving dish...');

      try {
        const id = $('item-id').value;
        const name = $('dish-name').value.trim();
        const price = Number($('dish-price').value);
        const categoryId = $('dish-category').value;

        if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
          throw new Error('Enter a dish name, category and valid price.');
        }

        const dish = {
          name,
          description: $('dish-description').value.trim(),
          category_id: categoryId,
          price,
          image_url: $('dish-image').value.trim() || null,
          sort_order: Number($('dish-order').value) || 0
        };

        let result;

        if (id) {
          result = await db
            .from('delish_menu_items')
            .update(dish)
            .eq('id', id);
        } else {
          dish.id = name.toLowerCase()
            .replace(/[^a-z0-9]+/g, '-') + '-' + Date.now();
          dish.active = false;

          result = await db
            .from('delish_menu_items')
            .insert(dish);
        }

        if (result.error) throw result.error;

        message(menuMessage, 'Dish saved successfully.');
        resetForm();
        await loadMenu();

      } catch (error) {
        message(menuMessage, 'Save error: ' + error.message);
      } finally {
        button.disabled = false;
      }
    });

    $('cancel-edit').addEventListener('click', resetForm);

    $('refresh-menu').addEventListener('click', async () => {
      try {
        await loadMenu();
        message(menuMessage, 'Menu refreshed.');
      } catch (error) {
        message(menuMessage, error.message);
      }
    });

    checkOwner().catch(error => {
      showLogin();
      message(loginMessage, 'Dashboard error: ' + error.message);
    });

  } catch (error) {
    message(loginMessage, 'System error: ' + error.message);
  }
})();
