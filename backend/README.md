## Backend API (dev)

### Setup

From `product_catalog/backend/`:

```bash
npm install
```

### Run

```bash
npm run dev
```

The API reads environment variables from the repo root `.env` by default.

This project uses Node's built-in watch mode for development (`node --watch`), so no `nodemon` dependency is required.

### Endpoints implemented (MVP slice)

- `GET /health`
- `GET /api/products/plans` (filters + pagination)
- `GET /api/products/plans/:id`
- `POST /api/products/plans`
- `PUT /api/products/plans/:id`
- `POST /api/workflow/submit/:table/:id`
- `POST /api/workflow/approve/:table/:id`
- `POST /api/workflow/reject/:table/:id`
- `POST /api/workflow/publish/:table/:id`
- `GET /api/export/plans` (CSV)

### Dev identity (temporary)

Until authentication is implemented, requests are attributed to a dev user:

- Default: `userId=1` and role `Admin`
- Override via headers:
  - `x-user-id: 2`
  - `x-user-role: Editor`

