# Agent Development Guide

## Project Overview

Custodial Command is a mobile-first custodial inspection and management PWA for educational institutions.

- **Frontend:** React 18 + TypeScript + Vite + Tailwind/Radix UI
- **Backend:** Express 4 + TypeScript, bundled with esbuild
- **Database:** PostgreSQL via Drizzle ORM; schemas live in `shared/schema.ts`
- **Deployment:** Railway/Nixpacks, production server on port `5000`
- **Module system:** ESM throughout (`"type": "module"`); avoid CommonJS in app code unless working on existing `.cjs` tests/scripts
- **Project knowledge:** Start with `README.md`, then verify behavior against the live source and tests.

## Quick Commands

```bash
npm run dev              # Full-stack dev server: Express on :5000, serves Vite in development
npm run dev:client       # Vite frontend only on :5173, proxies /api to :5000
npm run dev:server       # Express backend only on :5000
npm run check            # TypeScript type checking
npm run build            # Run prebuild frontend/shared type check, then build frontend and bundle server
npm run preview          # Preview Vite build

npm run db:push          # Push Drizzle schema to DATABASE_URL
npm run db:push-safe     # Push schema but continue if push fails
npm run validate-env     # Verify DATABASE_URL only; server startup validates production-only vars

npm run test:api            # Run all fail-closed custom Node suites against TEST_URL (default localhost:5000)
npm run test:all            # Full managed local gate; requires disposable DB and E2E credential variables
npm run test:e2e            # Puppeteer-style user journey test
npm run test:security       # Security tests
npm run test:performance    # Performance tests
npm run test:mobile         # PWA/mobile tests
npm run ui:test             # Guarded Playwright matrix; auto-starts the local app on :5000
npm run ui:test:headed      # Playwright headed mode
npm run ui:test:production  # Read-only Railway smoke only; production opt-in is built into the script
```

There is no dedicated `lint` or `format` script in `package.json`; use `npm run check` and focused tests as the main quality gate.

## Project Structure

- `src/` — primary React frontend: components, pages, hooks, utilities, styles, assets
- `client/` — legacy/minimal client folder; do not assume this is the active frontend
- `server/` — Express API, middleware, controllers, services, monitoring, storage
- `shared/` — shared Drizzle schema, Zod schemas/types, schedules, tags, rating criteria
- `public/` — PWA assets, fonts, manifest, service worker
- `tests/` — custom Node/Puppeteer/API/security/performance/mobile test suites
- `migrations/` — Drizzle migrations and metadata
- `scripts/` — operational utilities for monitoring, PDF import, cleanup, QA

## Architecture Notes

- Development request flow: browser/Vite `:5173` → `/api` proxy → Express `:5000` → PostgreSQL.
- Production request flow: Express `:5000` serves `dist/public/` and handles `/api/*`.
- Navigation uses canonical URLs from `src/navigation/appRoutes.ts` through Wouter. `src/App.tsx` still renders a `currentPage` switch, but that value comes from the URL, so direct loads, reloads, Back/Forward, query parameters, titles, and focus stay aligned.
- `server/routes.ts` is the main API surface. Keep route handlers in the validate → process → respond pattern.
- `shared/schema.ts` is the single source of truth for database tables and Zod insert schemas.
- File uploads/object storage write to local `uploads/`; preserve path traversal protections in `server/objectStorage.ts`.
- Quick Capture intentionally blocks offline saves. The service worker handles GET requests only; legacy queue helpers remain dormant and no background-sync listener is registered. Do not claim offline form/photo submission.

## Coding Conventions

- Use strict TypeScript and explicit types for exported functions.
- Prefer path aliases: `@/*` for `src`, `@shared/*` for shared code, `@assets/*` for assets.
- Import order: external libraries, internal aliases, relative imports, type-only imports.
- Naming: camelCase for variables/functions, PascalCase for components/types/classes, UPPER_SNAKE_CASE for constants.
- React components should be functional components with hooks; reuse Radix UI/shadcn-style components from `src/components/ui/`.
- Tailwind styling should use existing CSS variables and `cn()` utilities where available.
- Backend errors should be logged with `server/logger.ts` and returned as structured JSON (`{ success: false, ... }`).
- Validate client input with the relevant Zod schema, especially `insertXSchema` exports from `shared/schema.ts`.
- Database access should go through Drizzle ORM with parameterized queries; do not concatenate SQL with untrusted input.

## Database Workflow

1. Update `shared/schema.ts` first.
2. Update any related Zod validation/types and affected frontend forms.
3. Run `npm run check`.
4. Use `npm run db:push-safe` for safe schema push during development.
5. Add/update tests for route, validation, and UI effects.

Required local env is documented in `.env.example`; never commit real secrets.

## Testing Guidance

- Unit tests use Vitest; API, security, performance, and mobile suites use guarded custom scripts. Check `package.json` for the current commands.
- API/integration tests use `.cjs` files under `tests/` and generally depend on `TEST_URL`.
- Playwright config uses `tests/**/*.spec.ts`.
- Production tests are guarded: only the configured `PUBLIC_APP_ORIGIN` plus `ALLOW_PRODUCTION_TESTS=true` is allowed, and the config then restricts discovery to the read-only `production-smoke.spec.ts` file.
- `npm run test:all` owns the local test-server lifecycle and fails closed across type, unit coverage, build, API/security/performance/mobile, required Playwright, and Lighthouse gates. Set `TEST_DATABASE_URL`, `E2E_ADMIN_USERNAME`, and `E2E_ADMIN_PASSWORD` to disposable local values first.
- For UI changes, run at least `npm run check` plus the relevant Playwright or targeted test file.
- `npm run check` excludes `server/`; it is a frontend/shared TypeScript gate, not backend type coverage. For backend/security changes, also run `npm run build` and a focused API/security test that handles CSRF correctly.

## Deployment and Environment

- Railway uses `nixpacks.toml` with Node 20 and starts via `npm run railway:start`.
- Production `npm start` validates env, runs `db:push`, then starts `dist/index.js`; Railway start skips both npm `prestart` and schema push, although `server/index.ts` still validates production-required variables at runtime.
- Required env: `DATABASE_URL`. Production also needs `SESSION_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD_HASH`.
- Optional env includes Redis, rate limit settings, logging level, and Resend notification settings.

## Safety Rules

- Do not edit `.env`, `.env.*`, `node_modules/`, `dist/`, `.git/`, or generated reports/artifacts unless explicitly requested.
- Do not delete uploads, backups, screenshots, reports, or test artifacts without confirmation.
- Avoid destructive database operations unless the user explicitly confirms the target environment and backup/rollback plan.
- Keep production testing opt-in and guarded by `ALLOW_PRODUCTION_TESTS=true`.
