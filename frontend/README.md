# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Code organization

The frontend groups app coordination and API access in `frontend/src/controllers`,
route metadata in `frontend/src/routes`, access checks in
`frontend/src/middleware`, domain data helpers in `frontend/src/models`, and
page components in `frontend/src/views`. `frontend/vercel.json` rewrites deep
links such as `/admin/banners` to the SPA entry point so Vercel can serve them
on direct navigation and refresh.

The backend keeps the root `Backend/index.js` as its startup and compatibility
entry point. Request handling lives in `Backend/src/controllers`, database
access in `Backend/src/models`, HTTP/CORS setup in `Backend/src/routes`,
request/session helpers in `Backend/src/middleware`, and response formatting
in `Backend/src/views`.

## Run the app and MongoDB-backed API

Use Node.js 22.13 or newer and start MongoDB on `127.0.0.1:27017`. Copy
`Backend\.env.example` to `Backend\.env`; it selects the `owner` database and
the default API address `http://127.0.0.1:3000`. If you use MongoDB Atlas or a
different MongoDB host, set `MONGODB_URI` in `Backend\.env` and keep that file
out of source control.

In one terminal, start the API:

```powershell
cd ..\Backend
npm install
npm start
```

The backend listens at `http://127.0.0.1:3000` and connects to MongoDB database
`owner` before accepting requests. If `/api/health` does not return
`{"status":"ok"}`, check the backend terminal and MongoDB connection settings.

In another terminal, start the frontend:

```powershell
cd ..\frontend
npm install
Copy-Item .env.example .env
npm run dev
```

The frontend reads `VITE_API_BASE_URL` from `frontend\.env` and sends API and
uploaded-media requests directly to that backend origin. Set it to
`http://localhost:3000` for local development or the backend's public URL for
a deployed build. The shared environment variable names and URL handling live
in `shared\deploymentConfig.mjs`. Verify the backend is running at
`http://localhost:3000/api/health`. If health returns 200 but restaurant routes
such as `/api/restaurants/mine` return 404, an older backend process is serving
requests; restart it from `Backend` with `npm start`.

For this Vercel deployment, set `VITE_API_BASE_URL=https://owner-backend-phi.vercel.app`
in the frontend project's Environment Variables and set
`FRONTEND_URLS=https://owner-six-hazel.vercel.app` in the backend project's
Environment Variables. The backend also accepts `CORS_ORIGINS` as a
comma-separated alias; `FRONTEND_URLS` is the canonical setting. Add preview
origins only when they should be allowed to access the API. For local setup,
`Backend\.env` can list localhost origins in `FRONTEND_URLS` too.

Vercel's project environment variables are separate: local `.env` files are
not uploaded during deployment, so set these values in both Vercel projects
and redeploy after changing them. Production frontend builds fail if
`VITE_API_BASE_URL` is missing rather than silently calling the frontend
domain. Cross-origin login uses secure cookies; using frontend and API custom
domains on the same parent domain is recommended for browsers that restrict
third-party cookies.

Account, restaurant, table-request, and server-side session data are stored in
MongoDB database `owner`, in the `users`, `sessions`, `restaurants`, and
`reservations` collections. Passwords are scrypt-hashed and browser session
tokens use HTTP-only cookies.
Signup passwords require 8+ characters, lowercase and uppercase letters, a
number, a special character, and must not contain the user's name.
Signup supports customer, restaurant owner, and delivery driver accounts, and
requires a phone number for every account type. Driver signup also collects a
vehicle type. The header has one sign-in action; signup is linked from the
login page. Administrator accounts are provisioned separately and cannot be
selected during signup. To create the
administrator account, set `ADMIN_PASSWORD` in the current environment and run
`npm run seed:admin` from `Backend`. `ADMIN_EMAIL` is optional and defaults to
`admin@indianfood.com`. The seeder is idempotent and refuses to promote an
existing non-admin account. The admin sign-in route is `/admin/login`; the
admin dashboard lists account names, emails, roles, and join dates.
New accounts are sent to the login page after signup; sessions begin only after
the user signs in.
Panel users can edit their name, email address, and contact number from the
Personal details tab on their profile page. Profile, restaurant, and menu forms
validate inputs in the interface and again on the backend, without relying on
browser HTML form validation.
Restaurant owners can review their latest table bookings from the dedicated
Recent table bookings sidebar page.

Restaurant owners can add one restaurant profile at `/admin/restaurant`,
including its street address, coordinates, daily opening and closing times,
weekly closed days, dated special closures, and separate country-coded
restaurant and customer-care phone numbers. Names are limited to 50 characters
and phone numbers to 10–15 digits. A live map preview follows the entered
coordinates. Typing an address shows matching place suggestions from Photon;
selecting a suggestion fills and locks the coordinates. Moving the map pin,
selecting a map point, or using the device-location action updates the address
and coordinates using reverse geocoding. Overnight hours are supported.
Restaurant owners can maintain up to 20 chef profiles, each with a biography
and up to five uploaded photos. Chef and menu photos are stored in MongoDB
GridFS; JPEG, PNG, and WebP files up to 2 MB are accepted. Published chef
profiles and associated restaurant details appear at `/#chefs`; signed-in
customer accounts can submit one rating and review per restaurant. Guests can browse every
published restaurant at `/restaurants`, allow location access to sort by
distance, and view all listed locations on the OpenStreetMap-powered map.
Online table requests at `/reservations` are stored in MongoDB and the API
rejects dates or times when a restaurant is closed. Location access is optional;
guests can browse and book without sharing their location.

Restaurant owners can add cuisine categories and publish menu items at
`/admin/menu`, then edit, hide, publish, and delete menu items from the table.
Each dish supports up to five uploaded photos and a name of up to 50
characters. A restaurant-wide currency selector defaults to US dollars (USD)
and applies to all menu prices and new orders; changing the currency does not
automatically convert existing price amounts. Deleting an item requires
confirmation and does not change item snapshots on existing orders. Available
items appear on the guest delivery page at `/order`; the API recalculates order
totals from stored menu prices and rejects orders when the restaurant is
closed. Food orders are delivery-only and use cash on delivery. Owners accept
or decline orders and advance accepted orders through preparation to pickup
readiness at `/admin/orders`.

Delivery-driver accounts start pending and must be approved at `/admin/drivers`.
After a restaurant accepts an order, approved drivers see it in their panel,
which polls for offers every 12 seconds while open. The first driver to claim
the order gets the delivery; drivers then confirm pickup and delivery. Delivery
completion records that cash was collected, but does not transfer money.

`/admin/wallets` keeps internal credit/debit ledgers grouped by currency for
restaurants and drivers. Restaurant entries use the current menu currency or
the currency of a linked order; driver payouts must match the completed
delivery's currency. Admins manually record payouts and references after
settling outside the app. These wallet entries are accounting records only and
are not connected to a payment or bank-transfer provider. Restaurant owners
and drivers can view currency-separated balances and ledger entries in their
panels.

Food-order data is stored in MongoDB collections `menu_categories`,
`menu_items`, `orders`, and `wallet_entries`. Uploaded image files are stored
in the `restaurant_images.files` and `restaurant_images.chunks` GridFS
collections; restaurant and menu records keep their image references.
Chef reviews are stored in the `restaurant_reviews` collection; public chef
profiles show the latest six reviews and the overall rating.

Set `NODE_ENV=production` when serving the API over HTTPS so session cookies use
`SameSite=None; Secure` for cross-origin requests. Configure the production web
server to serve the frontend routes from `index.html`.
Backend tests use a separate temporary database in local MongoDB; set
`TEST_MONGODB_URI` only if you intend to run them against another MongoDB
instance.
