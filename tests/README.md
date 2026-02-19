# FRiENDi Product Catalog – Test Suite

This folder contains integration tests for all tasks completed or implemented in the FRiENDi Mobile Product Catalog Management System.

---

## What is Tested

| Test File | Tasks Covered | Description |
|-----------|---------------|-------------|
| `db/schema.test.js` | DB-001 – DB-024 | All database tables, indexes, views, constraints, and seed data |
| `api/health.test.js` | API-002 | Health check and DB connectivity |
| `api/plans.test.js` | API-003, API-004, API-005, API-006 | Plans list/filter, get by ID, create, update |
| `api/workflow.test.js` | WF-001, WF-002, WF-003, WF-004 | Workflow transitions: submit, approve, reject, publish |
| `api/export.test.js` | API-024 | Plans CSV export with filters |
| `api/audit.test.js` | AUDIT-001, AUDIT-002, AUDIT-004 | Audit trail: INSERT, UPDATE, STATUS_CHANGE entries |

The full list of test cases mapped to task IDs is in **`test_tracker.json`**.

---

## Prerequisites

1. **Docker** installed and running
2. **Node.js** (v18+) installed on the host

---

## Setup

### 1 – Start the database

```bash
# From the project root
docker compose up -d db
```

Wait for the health check to pass (about 10–15 seconds). The `db/init/001_schema.sql` script runs automatically on first start to create all tables, indexes, views, and seed data.

### 2 – Start the API server

```bash
cd backend
npm install
npm run dev
```

The API runs on `http://localhost:3000` by default. Leave this terminal open.

### 3 – Install test dependencies

```bash
cd tests
npm install
```

---

## Running Tests

```bash
# All tests (from the tests/ folder)
npm test

# Database schema tests only
npm run test:db

# API integration tests only
npm run test:api

# With verbose output
npm run test:verbose
```

---

## Environment Variables

Tests load environment from the project root `.env` file (same file as the backend). If your database or API is running at a different address, override:

```bash
# Override API base URL
API_BASE_URL=http://myserver:3000 npm test

# Override DB connection (any standard PG env var works)
POSTGRES_HOST=mydbhost npm run test:db
```

---

## Test Data Isolation

- API tests create their own records using `event_id` values in the **99100–99499** range.
- All created records are deleted in `afterAll` hooks after each test suite.
- It is safe to re-run tests multiple times without data accumulation.
- DB schema tests clean up any temporary rows they insert (e.g., for constraint validation).

---

## Test Architecture

```
tests/
├── README.md                  ← This file
├── test_tracker.json          ← Maps each test suite to project task IDs
├── package.json               ← Jest + Axios + pg dependencies
├── jest.config.js             ← Jest configuration
│
├── helpers/
│   ├── env.js                 ← Loads .env from project root
│   ├── db.js                  ← pg Pool for direct DB queries
│   └── http.js                ← Axios client for API calls (asAdmin/asEditor/asApprover helpers)
│
├── db/
│   └── schema.test.js         ← DB-001 through DB-024
│
└── api/
    ├── health.test.js          ← GET /health
    ├── plans.test.js           ← GET/POST/PUT /api/products/plans
    ├── workflow.test.js        ← POST /api/workflow/submit|approve|reject|publish
    ├── export.test.js          ← GET /api/export/plans
    └── audit.test.js           ← Audit trail verification via direct DB queries
```

---

## What is NOT Yet Tested

The following tasks are not yet implemented in the backend, so tests for them do not exist:

- **Authentication** (AUTH-001–AUTH-009): Login, logout, JWT/sessions, RBAC, account lockout, CSRF
- **DELETE plan** (API-007): Endpoint not yet implemented
- **PAYG Rates, Roaming, VAS, Short Codes CRUD** (API-008–API-012)
- **Product Templates API** (API-013–API-019)
- **Users API** (API-020–API-023)
- **Import** (API-025)
- **Workflow bulk operations** (WF-005–WF-007)
- **Versioning on published record edit** (WF-008)
- **Audit GET endpoints** (AUDIT-005, AUDIT-006)
- **Email notifications** (EMAIL-001–EMAIL-006)
- **All Frontend UI** (UI-001–UI-049)

As these tasks are implemented, new test files should be added and their entries updated in `test_tracker.json`.

---

## Test Status

Run `npm test` and check Jest's output. All suites should pass green when:
- The database container is healthy
- The API server is running
- The `.env` file has valid credentials pointing to the Docker PostgreSQL instance
