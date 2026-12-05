# R/ornate — Private Community Discussion Forum

**R/ornate** is a Reddit-inspired community discussion platform built for a close-knit real-world network of apartment residents, neighbors, and friends.

Unlike generic forums, **R/ornate has one central forum** — categories act strictly as filters over the shared feed rather than separate subreddits or sub-communities.

---

## Tech Stack (Phase 1 Local Prototype)

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Lucide React, React Router
- **Backend:** Express 5 + Node.js built-in `node:sqlite` (`DatabaseSync`)
- **Authentication:** `crypto.scryptSync` password hashing with per-user salts + HTTP-only HMAC-signed cookie sessions stored in SQLite
- **Architecture:** Modular `ForumRepository` interface (`src/services/forumRepository.ts`) backed by `LocalApiRepository`, ready for a clean swap to Supabase in Phase 5 without rewriting UI components

---

## Project Structure

```text
R_ornate/
├── .env                    # Local environment variables (gitignored)
├── .env.example            # Example environment configuration
├── package.json            # Scripts for dev, seed, typecheck, test, and build
├── vite.config.ts          # Vite dev server + /api & /uploads proxy to port 3001
├── server/
│   ├── tsconfig.json
│   ├── tests/api.test.ts   # Automated API integration tests (node:test)
│   └── src/
│       ├── index.ts        # Express server entrypoint
│       ├── config/env.ts   # Environment loader
│       ├── auth/           # scrypt password hashing + SQLite session manager
│       ├── middleware/     # requireAuth & requireAdmin guards
│       ├── db/
│       │   ├── database.ts # SQLite schema & indexes
│       │   ├── queries.ts  # Shared SQL post query & mapper
│       │   └── seed.ts     # Idempotent dev seed script
│       └── routes/         # auth, forum, posts, comments, profiles, notifications, admin, uploads
└── src/
    ├── types/forum.ts      # Shared TypeScript interfaces
    ├── services/           # apiClient, forumRepository interface, localApiRepository
    ├── hooks/              # useAuth, useToast, useForumMeta
    ├── layouts/            # MainLayout (TopNav + LeftSidebar + Feed + RightSidebar)
    ├── components/         # common, navigation, feed, comments
    └── pages/              # Login, Feed, CreatePost, PostDetail, Saved, MyPosts, Profile, Info, Admin
```

---

## Local Setup & Startup

### Prerequisites
- **Node.js 22.5+** (includes built-in `node:sqlite`) and **npm**

### 1. Install dependencies
```bash
npm install
```

> **Windows PowerShell note:** If PowerShell blocks `npm` scripts due to execution policy, run `npm.cmd install` / `npm.cmd run dev` or use Command Prompt / Git Bash.

### 2. Configure environment variables
An initial `.env` is created for local development. You can inspect or customize it based on `.env.example`:
- `ADMIN_USERNAME` (default: `admin`)
- `ADMIN_PASSWORD` (default: `admin@123`)
- `SESSION_SECRET`

> **Security Note:** Never reuse local development credentials or secrets in any shared or publicly deployed environment.

### 3. Seed the local SQLite database
```bash
npm run seed
```
This initializes `server/data/r_ornate.db`, seeds the initial administrator account (reading credentials from `.env`), and creates the 9 topic categories.

To optionally populate sample demonstration posts and demo neighbor profiles, run:
```bash
npm run seed -- --demo
```

To update the admin account credentials after changing `.env`:
```bash
npm run seed -- --reset-admin
```

### 4. Start the development servers
```bash
npm run dev
```
This runs both:
- **Backend API:** `http://localhost:3001`
- **Frontend App:** `http://localhost:5173`

Open **`http://localhost:5173`** in your browser and sign in with your configured `.env` administrator credentials.

---

## Verification Commands

```bash
# Typecheck both frontend and backend
npm run typecheck

# Run backend API integration tests
npm test

# Build frontend & backend for production
npm run build
```

---

## Phase 1 Features Included

- **Administrator Login:** Clean login screen (Username, Password, Log In) backed by salted `scrypt` hashing and HTTP-only session cookies.
- **Unified Central Forum:** Collapsible left sidebar (Main Navigation, 9 Category Filters, Community Info links), central feed, and right community sidebar.
- **Create, Edit & Draft Posts:** Full validation, category selection, tags, optional image URL or local image upload, and Save Draft support.
- **Threaded Discussions & Voting:** Upvote/downvote/toggle/switch on posts and comments (enforced unique per user in SQLite), and threaded comment replies up to 3 levels deep.
- **Bookmarks, Search, Profiles & Notifications:** Save posts, search across titles/content/tags/authors/categories, view/edit profile, and receive local notifications.
- **Administrator Dashboard (`/admin`):** Overview metrics, post moderation (pin/unpin, lock/unlock, edit, delete), category management, report resolution, sidebar notice editor, and pinned announcements.
