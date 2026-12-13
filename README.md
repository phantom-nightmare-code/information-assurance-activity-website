# StockFlow

StockFlow is a React and Express inventory management app with account authentication, role-based access, catalog management, and an auditable stock journal.

## Run locally

```bash
npm run install:all
npm run dev
```

- Frontend: <http://localhost:5173> (Vite may select another port)
- Backend health: <http://localhost:5001/api/health>

Run backend regression tests with `npm --prefix backend test`.

The backend uses temporary in-memory storage if MongoDB is unavailable or `MONGO_URI` is unset. Memory-mode accounts and inventory are cleared when the backend stops.

## Configuration and first administrator

Configure `backend/.env` (ignored by Git):

```env
MONGO_URI=mongodb://127.0.0.1:27017/stockflow_castro
PORT=5001
JWT_SECRET=replace-with-a-long-random-secret
BOOTSTRAP_ADMIN_EMAIL=admin@example.com
BOOTSTRAP_ADMIN_PASSWORD=use-a-unique-password-of-at-least-10-characters
BOOTSTRAP_ADMIN_NAME=StockFlow Admin
```

The bootstrap administrator is created only when the configured email is not already registered. New public registrations always receive the Viewer role; only an administrator can assign Manager or Admin access. Configure a stable `JWT_SECRET` in every deployment; production startup fails if it is missing. In development, a random temporary key is generated, invalidating sessions whenever the server restarts.

Set the frontend API URL in `frontend/.env.local`:

```env
VITE_API_URL=http://localhost:5001/api
```

Passwords are hashed with bcrypt. API access uses short-lived signed bearer tokens, and the backend reloads the account role on every authenticated request so role changes take effect immediately. Keep deployment credentials private and use HTTPS in production.

## Access roles

| Role | Access |
| --- | --- |
| Admin | View and manage all inventory, archive/restore products, and assign user roles |
| Manager | Manage products, record stock movements, and manage categories and suppliers |
| Viewer | Read inventory, dashboard analytics, and movement history |

Product quantity changes must be recorded as Stock-In, Stock-Out, or Adjustment movements with a reason. Opening quantity is recorded automatically when a product is created. Archiving products preserves their stock history; only administrators can view archived products or restore them.

## Features

- Search, pagination, sorting, category and low-stock filtering
- SKU, category, supplier, and reorder-point tracking
- In-app low-stock notifications and dashboard KPIs/charts
- Timestamped stock movement history with user, reason, and before/after balances
- Inventory export as CSV or Excel-compatible spreadsheet; browser print supports PDF
- Backend allowlisted input validation and NoSQL-safe search filters

## API

All endpoints under `/api` other than `/api/health`, `/api/auth/login`, and `/api/auth/register` require `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Check API and active storage mode |
| `POST` | `/api/auth/register` | Register a Viewer account |
| `POST` | `/api/auth/login` | Sign in and receive a bearer token |
| `GET` / `PUT` | `/api/auth/me` | Read or update the signed-in profile |
| `GET` | `/api/auth/users` | List accounts (Admin) |
| `PATCH` | `/api/auth/users/:id/role` | Change account role (Admin) |
| `GET` / `POST` | `/api/products` | Paginated product list and create |
| `PUT` / `DELETE` | `/api/products/:id` | Update product details or archive (Admin to archive) |
| `POST` | `/api/products/:id/restore` | Restore archived product (Admin) |
| `GET` / `POST` | `/api/categories` | List and add categories |
| `DELETE` | `/api/categories/:id` | Remove an unused category |
| `GET` / `POST` | `/api/suppliers` | List and add suppliers |
| `PUT` / `DELETE` | `/api/suppliers/:id` | Update or remove an unused supplier |
| `GET` | `/api/movements` | Paginated stock journal |
| `POST` | `/api/movements/:productId` | Record a stock movement |
| `GET` | `/api/analytics` | Dashboard metrics and low-stock items |
| `GET` | `/api/analytics/export?format=csv\|excel` | Download inventory report |

Product listing accepts `page`, `limit`, `search`, `category`, `lowStock`, `sort`, and (Admin only) `includeArchived` query parameters.
