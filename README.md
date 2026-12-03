# Bookzi (بوکزی)

Bilingual (English–Persian) interactive book reading platform, vocabulary trainer, and editorial CMS built with **Next.js 16 (App Router)**, **React 19**, **Prisma 6**, **Payload CMS 3.86**, **PostgreSQL**, **Tailwind CSS v4**, and **Zustand**.

---

## Architecture

- **Frontend & API (`src/app/`)**: Next.js 16 App Router serving Persian RTL pages, bilingual reader (`/books/read/[slug]`) with sentence-level TTS audio & word highlighting, vocabulary games (Flashcards, Match, Spell, Listen, Sentence), XP/streaks/goals, offline PWA support (Serwist service worker + IndexedDB), and REST API routes.
- **Database (`prisma/schema.prisma`)**: Unified **PostgreSQL** instance shared by:
  - **Prisma** (`public` schema) — users, books, chapters, pages, reading progress, vocabulary, reviews, blog posts, quotes, support tickets.
  - **Payload CMS** (`payload` schema via `@payloadcms/db-postgres`) — editorial admin panel at `/admin`, Content Studio, EPUB batch importer, and automatic Prisma sync hooks (`src/payload/sync.ts`).
- **Authentication**: NextAuth v4 (Google OAuth + JWT sessions) for readers; Payload CMS auth for `/admin`.
- **Reverse Proxy & TLS**: Caddy (`Caddyfile.prod`) with automatic Let's Encrypt HTTPS, HTTP/3, zstd/gzip compression, security headers, and active health checks against `/api/health/ready`.

---

## Local Development

### Prerequisites

- **Bun 1.x** (package manager & script runner) and **Node.js 22+**
- **Docker** (for local PostgreSQL) or a local PostgreSQL 16+ instance

### Quick Start

```bash
# 1. Install dependencies
bun install

# 2. Create local environment file and fill in secrets
cp .env.example .env

# 3. Start local PostgreSQL (bound to 127.0.0.1:5432)
bun run db:local:up

# 4. Generate Prisma client and apply migrations
bun run db:generate
bun run db:migrate:deploy

# 5. Seed initial books, dictionary, and blog posts
bun run db:seed

# 6. Start the dev server (http://localhost:3000)
bun run dev
```

---

## Environment Variables

See [`.env.example`](./.env.example) for the complete annotated list. Minimum required variables:

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Always | PostgreSQL connection URL (`postgresql://...`) |
| `NEXTAUTH_SECRET` | Always | JWT signing secret (min 16 chars; `openssl rand -base64 32`) |
| `NEXTAUTH_URL` | Always | Canonical public origin (e.g. `https://bookzi.ir`) |
| `PAYLOAD_SECRET` | Production | Payload CMS signing/encryption secret (min 16 chars) |
| `DOMAIN` | Prod Docker | Domain for Caddy auto-HTTPS |
| `POSTGRES_PASSWORD` | Prod Docker | PostgreSQL password for Compose `db` service |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Enables Google OAuth sign-in |
| `OWNER_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | Optional | Bootstraps initial Payload OWNER user on first boot |

---

## Verification & Quality Scripts

```bash
bun run typecheck   # TypeScript strict check (tsc --noEmit)
bun run lint        # ESLint
bun run knip        # Unused files, exports, and dependencies
bun run test        # Vitest unit & route test suite
bun run build       # Production Next.js build + Service Worker + standalone copy
```

---

## Production Deployment (Docker Compose + Caddy)

```bash
# 1. Configure production .env on the server (never commit .env)
cp .env.example .env

# 2. Build and start PostgreSQL, one-shot Prisma migrations, Next.js app, and Caddy
./deploy.sh

# 3. (First deploy only) Seed production catalog if database is empty
docker compose exec app node_modules/.bin/tsx prisma/seed-prod.ts
```

### Backups & Restore

```bash
# Create compressed pg_dump backup (optionally uploads to S3_BACKUP_BUCKET)
./scripts/backup-db.sh

# Restore from a .sql.gz or .sql backup
./scripts/restore-db.sh backups/bookzi-YYYY-MM-DD-HHMMSS.sql.gz
```
