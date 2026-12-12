# De'lish Restaurant website + live order system

This project contains the customer-facing restaurant website, a customer order-tracking/payment page, and a receptionist dashboard. It uses GitHub Pages for hosting and Supabase for the database, secure staff login and order workflow.

## Files
- `index.html`, `styles.css`, `script.js` — customer website, menu/cart and checkout
- `order.html`, `order.js` — private order tracking and payment-reference page
- `admin.html`, `admin.js` — receptionist login and order dashboard
- `config.js` — Supabase project URL and anon key (public browser key only)
- `supabase-setup.sql` — database schema, secure order RPCs and staff permissions

## IMPORTANT: connect Supabase before accepting real orders
GitHub Pages is static hosting; it cannot securely store orders or run a receptionist workflow by itself. Supabase provides the shared database and authentication. Follow these steps once.

### 1. Create a Supabase project
1. Go to https://supabase.com and create a project for De'lish.
2. In the project dashboard, open **SQL Editor → New query**.
3. Copy all of `supabase-setup.sql` into the editor and run it.
4. Open **Project Settings → API** and copy the Project URL and `anon`/publishable public key.
5. Put them into `config.js` as `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Do not put a `service_role` or secret key in this file.

### 2. Create the receptionist account
1. In Supabase, open **Authentication → Users → Add user**. Create a staff email and a strong password for the receptionist.
2. Copy that user's UUID.
3. In SQL Editor, run this statement, replacing the UUID with the actual user UUID:

```sql
insert into public.restaurant_staff(user_id, role)
values ('PASTE-AUTH-USER-UUID-HERE', 'manager');
```

Only users added to `restaurant_staff` can read or update orders. The login page is `admin.html`; do not share it as a customer link. Create a separate Supabase Auth user for each receptionist if needed and add each UUID to `restaurant_staff`.

### 3. Publish on GitHub Pages
Upload every file and the `assets` folder to the root of your GitHub repository. In **Settings → Pages**, choose deploy from branch `main`, folder `/(root)`. The customer site is the repository's Pages URL; the staff dashboard is the same URL followed by `/admin.html`.

### 4. How ordering works
1. Customer adds items and chooses pickup or delivery.
2. Delivery requires browser GPS permission and stores latitude/longitude with the order. The receptionist can open the location in Google Maps. The customer may also enter a landmark.
3. Customer submits the order. It appears in the receptionist dashboard as **Pending**. No payment is requested yet.
4. Receptionist accepts or rejects. Only after acceptance does the customer tracking page reveal MoMo payment instructions.
5. Customer sends MoMo and submits the transaction reference. Receptionist checks the actual MoMo account and marks payment confirmed.
6. Receptionist updates the order through Preparing, Ready, Out for delivery and Completed.

The customer tracking link contains a random tracking token. Keep it private; anyone with that link can see that order's status. Receptionists must verify MoMo payments manually. This website does not debit wallets, initiate MoMo push prompts or independently verify payment.

## Before launch — please verify
- Confirm **056 004 4444** is the correct MoMo merchant/recipient number, and whether it is registered to De'lish. It is currently shown as the payment destination based on the earlier public contact listing, not independently verified as a merchant wallet.
- Confirm menu items and prices. The SQL menu catalog is the source of prices used for checkout; update both `supabase-setup.sql` and the visible price in `index.html` together if prices change.
- Confirm delivery coverage, delivery charges, opening hours and exact restaurant address. A delivery fee is not currently added.
- The pineapple-and-ginger photograph is loaded from Mery's Flavor's public image URL. Replace it with a De'lish-owned product photo when available, and confirm permission/terms for commercial reuse before launch.
- Test a small fake order and the full accept → payment reference → payment confirmed workflow before advertising the website.

## Security notes
- Never publish Supabase `service_role` or secret keys in GitHub. Only the anon/publishable key belongs in `config.js`; database row-level security and restricted RPC functions protect order data.
- Keep receptionist credentials private and use strong passwords.
- Geolocation works only on HTTPS (GitHub Pages is HTTPS) and only after the customer grants browser permission. If permission is denied, delivery cannot be submitted; pickup remains available.
- The browser stores no card or wallet PIN details. Customers should never enter a MoMo PIN on this website.
