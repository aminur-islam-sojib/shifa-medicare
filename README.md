# SHIFA Medicare

Three-app monorepo built with **npm workspaces**, **PostgreSQL (PostGIS)**, **Express 5**, and **Next.js 16**.

## Project Structure

```text
shifa-medicare/
├── apps/
│   ├── server/    # Express 5 + Drizzle ORM + PostGIS API (port 4000)
│   ├── web/       # Authenticated Next.js portal: auth, dashboards, video, payments (port 3000)
│   └── landing/   # Public Next.js marketing site: home, about, doctors, blogs, contact (port 3001)
├── packages/
│   └── ui/        # Shared @shifa/ui brand tokens and components
└── docker-compose.yml  # PostgreSQL (PostGIS 16-3.4) + optional API container
```

## Quick Start

### 1. Start PostgreSQL (PostGIS)
```bash
POSTGRES_PORT=5433 docker compose up -d postgres
```
*(Omit `POSTGRES_PORT=5433` if port `5432` is free on your machine.)*

### 2. Configure environment files
- **`apps/server/.env`**:
  ```env
  DATABASE_URL=postgresql://shifa:shifa_dev_password@127.0.0.1:5433/shifa_medicare
  NEXTAUTH_SECRET=dev_nextauth_secret_change_me
  CORS_ORIGIN=http://localhost:3000,http://localhost:3001
  ```
- **`apps/web/.env.local`**:
  ```env
  NEXTAUTH_SECRET=dev_nextauth_secret_change_me
  NEXTAUTH_URL=http://localhost:3000
  API_SERVER_URL=http://127.0.0.1:4000
  ```
- **`apps/landing/.env.local`** *(optional; defaults shown)*:
  ```env
  NEXT_PUBLIC_WEB_URL=http://localhost:3000
  API_SERVER_URL=http://127.0.0.1:4000
  ```

### 3. Install, seed demo data & run all 3 apps
```bash
npm install
npm run db:seed

# Run each app in its own terminal
npm run dev:server    # http://127.0.0.1:4000
npm run dev:web       # http://localhost:3000
npm run dev:landing   # http://localhost:3001
```

## Quick Demo Accounts (`apps/web/src/app/(auth)/login/page.jsx`)

| Role | Email | Password |
|---|---|---|
| Patient | `patient@email.com` | `Doctor.12` |
| Doctor | `doctor@email.com` | `Doctor.12` |
| Ambulance Provider | `ambulacnce.provider@mail.com` | `Doctor.12` |
| Admin | `admin@mail.com` | `Admin.12` |

## Useful Commands

| Command | Description |
|---|---|
| `npm run typecheck:server` | Typecheck `apps/server` |
| `npm run build:server` | Compile `apps/server` to `dist/` |
| `npm run build:web` | Production build for `apps/web` |
| `npm run build:landing` | Production build for `apps/landing` |
| `npm run db:push` | Push Drizzle schema to PostgreSQL |
| `npm run db:seed` | Run idempotent demo data seed |
| `curl http://127.0.0.1:4000/health` | Check API & PostgreSQL connectivity |