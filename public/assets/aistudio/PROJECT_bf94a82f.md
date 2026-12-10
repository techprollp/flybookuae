# FlyBook — Complete Project Documentation

**Product name:** FlyBook  
**Type:** Progressive Web App (PWA) — PHP + MySQL financial / operations day-book  
**Purpose:** Daily debit–credit bills, coins, notes, remainder balances, denomination, FLYNCND / ABOVE 10K entries, day open/close control, multi-branch support, role-based users, PDF/Excel/JPEG reports, dual-database sync, installable on Android and desktop.

**Default entry after login:** `/` → **Dashboard** (`dashboard.php`)

---

## 1. End-to-end overview

```
Browser / Installed PWA
        │
        ▼
   HTTPS + PHP (.htaccess routes)
        │
        ├── Session auth (login / CSRF / permissions)
        ├── config.php (DB, DualDB, schema ensure, helpers)
        ├── Feature pages (bills, coins, notes, …)
        ├── Report endpoints (PDF / Excel / JPEG)
        └── Service worker + manifest (offline shell / install)
                │
                ▼
        MySQL primary  (+ optional secondary DB mirror)
```

### 1.1 Primary user journeys

| Journey | Steps |
|--------|--------|
| **First deploy** | Upload files → set DB in `config.php` → open `/install` once → login → open a working date |
| **Daily ops** | Login → Dashboard → Day Open → enter Bills / Coins / Notes / Remainder / Denom → Reports |
| **Close day** | Day Open list → Close → admin password modal → day locked for edits |
| **Admin** | Users (roles + per-page perms) → Branches create/activate → Backup |
| **Install app** | `/install-app` → Chrome/Edge install prompt → home screen / desktop window |
| **Reports** | Filter date/branch → PDF / Excel / (ABOVE 10K JPEG) download |

---

## 2. Technology stack

| Layer | Choice | Notes |
|-------|--------|--------|
| Server language | PHP 8+ (`declare(strict_types=1)`) | Single shared `config.php` bootstrap |
| Database | MySQL / MariaDB (InnoDB, utf8mb4) | Schema auto-created / migrated in `ensure_schema()` |
| Web server | Apache-compatible | `.htaccess` rewrite + optional HTTPS force |
| Front-end | Server-rendered HTML + CSS + vanilla JS | No SPA framework |
| PDF | Custom `SimplePDF` in `pdf_helper.php` | Helvetica; multi-line notes wrap |
| Excel | SpreadsheetML XML helpers in `excel_helper.php` | `.xls` style download headers |
| JPEG | GD (`jpeg_abou10k.php`) | ABOVE 10K image export + share flow |
| PWA | `manifest.webmanifest` + `sw.js` + `assets/app.js` | Installable; network-first pages |
| Auth | PHP sessions + `password_hash` / `password_verify` | CSRF tokens on POST |

---

## 3. Repository layout

```
flybook_live/
├── config.php              # Core: DB, DualDB, schema, auth, perms, day open, UI helpers
├── .htaccess               # Pretty URLs + security Options
├── schema.sql              # Reference SQL (runtime prefers ensure_schema)
├── dashboard.php           # Default home — tiles + blue touch highlight
├── index.php               # Daily Bills (+ tick marks, amount formula)
├── coins.php               # Daily coins
├── notes.php               # Daily notes + Remainder list/popups
├── denomination.php        # Cash denomination count
├── flyncnd.php / abou10k.php
├── day_open.php            # Open / close working dates
├── members.php / branches.php / users.php
├── reports.php             # Report hub
├── backup.php              # DB export/restore style tools
├── login.php / logout.php / install.php / install_app.php
├── pdf_*.php / excel_*.php / jpeg_abou10k.php
├── pdf_helper.php / excel_helper.php
├── assets/
│   ├── style.css           # Global design system + mobile
│   ├── app.js              # PWA register, theme, menu, install prompt
│   └── icons/              # PWA icons
├── manifest.webmanifest
├── sw.js
├── PROJECT.md              # This document
├── README.txt
└── DUAL_DATABASE.txt
```

---

## 4. Routing (end points)

All routes are rewrite targets in `.htaccess`. Static files under `/assets/` are served directly.

### 4.1 Application pages

| URL | File | Permission key | Role |
|-----|------|-----------------|------|
| `/` , `/dashboard` | `dashboard.php` | soft (`bills` view) | Home / navigation |
| `/bills` | `index.php` | `bills` | Daily bills CRUD + tick |
| `/coins` | `coins.php` | `coins` | Member coins |
| `/notes` | `notes.php` | `notes` | Notes + Remainder |
| `/denomination` | `denomination.php` | `denomination` | Cash counts |
| `/flyncnd` | `flyncnd.php` | `flyncnd` | NCND / AWB style entries |
| `/abou10k` | `abou10k.php` | `abou10k` | High-value entries |
| `/day-open` | `day_open.php` | `dayopen` | Working date open/close |
| `/members` | `members.php` | `members` | Member directory |
| `/branches` | `branches.php` | `users` (admin area) | Create / toggle branches |
| `/users` | `users.php` | `users` | Users + page permissions |
| `/reports` | `reports.php` | `reports` | Export hub |
| `/backup` | `backup.php` | `backup` | Backup tools |
| `/install-app` | `install_app.php` | login | PWA install guide |
| `/login` | `login.php` | public | Authentication |
| `/logout` | `logout.php` | session | End session |
| `/install` | `install.php` | one-time | Schema / bootstrap |

### 4.2 Report / export end points

| URL | Output |
|-----|--------|
| `/pdf` | Daily bills PDF (tick mark inside Notes) |
| `/pdf-coins` | Coins PDF |
| `/pdf-notes` | Notes PDF (multi-line wrap) |
| `/pdf-remainder` | Remainder PDF (coins ± and running balance) |
| `/pdf-denom` | Denomination PDF |
| `/pdf-flyncnd` | FLYNCND PDF |
| `/pdf-abou10k` | ABOVE 10K PDF |
| `/pdf-full` | Combined full PDF |
| `/excel-bills` | Bills Excel (Time + tick in Notes) |
| `/excel-coins` | Coins Excel |
| `/excel-notes` | Notes Excel |
| `/excel-denom` | Denom Excel |
| `/excel-flyncnd` | FLYNCND Excel |
| `/excel-full` | Full Excel |
| `/jpeg-abou10k` | ABOVE 10K JPEG image |

**Method pattern for exports:** `GET` with query params such as `from`, `to`, optional `branch`. Auth + `reports` (or page) permission checked inside each script. Response headers force download / inline PDF.

---

## 5. Data model (methods + tables)

Schema is ensured at runtime by `ensure_schema()` in `config.php` (CREATE IF NOT EXISTS + ALTER for new columns).

### 5.1 Core tables

| Table | Purpose | Key fields |
|-------|---------|------------|
| `transactions` | Daily bills | `bill_name`, `member_name`, `branch`, `amount`, `transaction_type` (debit/credit), `transaction_date`, `transaction_time`, `notes`, `is_deleted`, **`is_ticked`**, `created_by`, `updated_by` |
| `member_coins` | Coin movements | `member_name`, `branch`, `coins`, `coin_date`, notes, audit |
| `daily_notes` | Free-form day notes | `note_date`, `title`, `content` (multi-line) |
| `daily_remainder` | Per-member coin remainder | `remainder_date`, `member_name`, **signed `coins`**, `notes` |
| `daily_denomination` | Cash denomination | Denom counts / totals per day |
| `day_status` / working date | Open/closed days | Open date, closer, timestamps |
| `day_courier` | Day amount formula | `invoice_amount`, `ncnd_courier_charge`, `courier_charge`, `short_excess`, `inv_cash_rcvd` |
| `members` | Member master | `name`, `phone`, `notes` |
| `branches` | Branch master | `name`, `is_active` |
| `flyncnd_entries` | FLYNCND ops | Date, AWB/refs, amounts, branch |
| `abou10k_entries` | ABOVE 10K | Date, amounts, notes |
| `app_users` | Logins | `username`, `password_hash`, `display_name`, `is_admin`, `is_active` |
| `user_permissions` | RBAC | `user_id`, `page`, `can_view`, `can_edit`, `can_delete` |

### 5.2 Important business methods (config.php)

| Method | Behaviour |
|--------|-----------|
| `db()` | Returns PDO or `DualDB` wrapper when secondary enabled |
| `ensure_schema()` | Creates/upgrades all tables on both DBs when dual mode on |
| `get_open_date()` | Current open working date or `null` |
| `open_working_date($date)` | Opens a day for posting |
| `close_working_date($date)` | Closes day (requires admin password at UI) |
| `require_day_open($date, $action)` | Blocks write/delete if day not open |
| `get_branches($activeOnly)` | Branch list for dropdowns |
| `save_branch($name)` | Insert branch if missing |
| `get_member_names()` / `save_member()` | Member directory helpers |
| `get_day_courier($date)` / `save_day_courier(...)` | Amount formula row |
| `csrf()` / `check_csrf()` | Session CSRF token |
| `attempt_login` / `require_login` / `logout_user` | Auth lifecycle |
| `can($page, $action)` / `require_perm(...)` | Authorization |
| `verify_admin_password($pass)` | Sensitive actions (day close) |
| `render_sidebar($active)` / `pwa_head($title)` | Shared chrome |

### 5.3 Dual database method

Controlled in `config.php`:

- `DB2_ENABLED` — when `true`, `DualDB` mirrors `INSERT` / `UPDATE` / `DELETE` to a second MySQL connection.
- Schema ensure runs on both connections so columns stay aligned.
- Failures on secondary are logged via helpers; primary remains source of truth for the request.

See `DUAL_DATABASE.txt` for credential setup notes.

---

## 6. Feature modules (design + methods)

### 6.1 Dashboard (`dashboard.php`)

**Design**
- Gradient hero (blue → purple → pink), greeting, live clock, FY chip.
- Stats strip: bills / coins / notes / remainder counts for open day.
- **Operations** and **Accounts** tile grids.
- Tile interaction (courier-style): **only the hovered/touched tile** fills solid blue; chevron appears; internal left→right light sweep animation.
- Mobile: 2-column grid; drawer sidebar from global CSS.

**Methods**
- Server: count queries scoped to open/working date.
- Client: `pointerdown` / `pointerup` toggle `.is-press` on one `.dash-tile`.

### 6.2 Daily Bills (`index.php` → `/bills`)

**Design**
- List table with **tick column** (☐ / ✓).
- Add/Edit via modal forms; soft-delete (`is_deleted=1`).
- Day-level **Amount Calculations** block: invoice PV, NCND, courier, short/excess (±), inv cash; derived totals.
- Buttons: PDF (pink), Excel (brown), Load (black) via global button classes.

**Methods**
- POST create/update bill (date taken from **open working date** only).
- GET `tick={id}` toggles `is_ticked`.
- GET soft-delete / delete amount formula with day-open checks.
- Reports read `is_ticked` and show **checkmark inside Notes** (PDF drawn stroke; Excel `✓` prefix).

### 6.3 Notes + Remainder (`notes.php`)

**Design**
- Notes and Remainder as separate lists on one page.
- **Centered popups** for Add Note and Add Remainder.
- Remainder form: member dropdown (from members list), signed coins (+/−), notes.
- Running **balance per member** (cumulative sum of coins up to selected date).

**Methods**
- CRUD on `daily_notes` and `daily_remainder`.
- Balance algorithm: order all remainder rows by date/id; accumulate `coins` per `member_name`; attach balance on current-day rows.
- Separate PDF: `/pdf-remainder`.

### 6.4 Day Open (`day_open.php`)

**Design**
- History of dates; **Close** action on open dates.
- Centered **admin password** modal for close / re-open sensitive actions.
- No JPEG tools on this page (removed by product decision).

**Methods**
- `open_working_date` / `close_working_date`.
- UI posts password → `verify_admin_password`.

### 6.5 Branches admin (`branches.php`)

**Design**
- Create / rename form; table with Active/Off badges.
- Activate, deactivate, delete (delete becomes deactivate if branch used in bills/coins).

**Methods**
- SQL on `branches`; rename can update historical `transactions.branch` / `member_coins.branch`.

### 6.6 Users & permissions (`users.php`)

**Design**
- User form: username, display name, password, admin flag, active flag.
- Permission matrix: each `APP_PAGES` key × view/edit/delete checkboxes.
- Link to **Manage branches**.

**Methods**
- `password_hash` on save; `load_user_permissions`; session refresh after self-edit.
- Admin bypasses permission matrix at runtime via `is_admin()`.

### 6.7 Reports hub (`reports.php`)

**Design**
- Card grid of export options; date range filters; colored PDF/Excel/JPEG buttons.

**Methods**
- Links only; generation lives in dedicated endpoints.

### 6.8 PWA install (`install_app.php` + SW)

**Design**
- Status badges (standalone vs browser; service worker).
- Install button wired to deferred `beforeinstallprompt`.
- Android + Windows/Mac step lists.

**Methods**
- `assets/app.js` registers `/sw.js`, stores deferred prompt, dispatches `flybook-install-ready`.
- SW: network-first for PHP; cache static assets; cache name bump on release.

---

## 7. UI / design system

### 7.1 Visual language

| Token / class | Usage |
|---------------|--------|
| Pink → blue primary gradient | Primary actions, brand accents |
| `.btn.pdf` | Pink |
| `.btn.excel` | Brown |
| `.btn.jpeg` | Yellow |
| `.btn.load` / load controls | Black |
| `.btn.primary` | Gradient primary |
| Cards `.panel` / `.hero` / `.stat` | Frosted white surfaces, soft shadow |
| Sidebar | Fixed glass drawer; collapses &lt; 800px |
| Modals | Center overlay; mobile bottom-sheet style |

### 7.2 Responsive methods

- Breakpoints ~1100 / 900 / 800 / 500 px in `assets/style.css`.
- Touch targets ≥ 44px where critical.
- Sticky top bar on phone; `body.menu-open` scroll lock.
- Tables: horizontal scroll; inputs `font-size: 16px` to reduce iOS zoom.
- Safe-area insets for notched devices / PWA standalone.

### 7.3 Accessibility / motion

- `prefers-reduced-motion` disables tile wave and large transitions.
- Escape closes mobile menu.
- Focus-visible styles on dashboard tiles.

---

## 8. Security model

| Control | Implementation |
|---------|----------------|
| Authentication | Session after `password_verify` |
| Session fixation | `session_regenerate_id(true)` on login |
| CSRF | Token in session; `check_csrf()` on POST |
| Authorization | `require_perm` / `can` per page action |
| Sensitive ops | Admin password re-check (day close) |
| Output | `e()` / `htmlspecialchars` on views |
| SQL | PDO prepared statements |
| Passwords | `PASSWORD_DEFAULT` hashes |
| Directory listing | `Options -Indexes` |
| PWA | HTTPS required for real install; do not cache secrets in SW |

**Note:** Chrome “password found in data breach” warnings come from Google Password Manager, not FlyBook. Change compromised passwords in Users; site code cannot suppress that browser UI.

---

## 9. Report generation methods

### 9.1 PDF (`pdf_helper.php` + `pdf_*.php`)

1. Authenticate + load rows for `from`/`to` (and branch if any).
2. Instantiate `SimplePDF`, draw header/meta.
3. Group bills by branch; table headers; row alternation.
4. Notes: preserve `\n`, wrap with `pdf_wrap_lines` (ascii-safe per line).
5. Ticked bills: draw green check geometry in Notes column (PDF fonts are Helvetica-only).
6. Amount section: right-aligned numbers, bold totals, short/excess with ±.
7. Stream PDF bytes with download headers.

### 9.2 Excel (`excel_helper.php` + `excel_*.php`)

1. Build SpreadsheetML XML rows/styles.
2. Bills include **Time** column and **✓** prefix inside Notes when ticked.
3. Output with Excel-compatible content type / filename.

### 9.3 JPEG (ABOVE 10K)

- GD raster of report layout; ASCII-safe footer to avoid encoding artifacts; optional WhatsApp share from preview UI where implemented.

---

## 10. Day control state machine

```
[No open date] --open_working_date--> [Open date D]
        │                                    │
        │                                    ├── post bills/coins/notes/remainder/denom (require_day_open)
        │                                    │
        │                                    └── close + admin password --> [Closed]
        │                                          │
        └──────── view historical closed days ------┘
                   (read OK; write blocked unless re-opened with admin rules)
```

Edits and deletes on transactions require the row’s `transaction_date` to be the open working date (enforced in page handlers).

---

## 11. Installation & configuration (methods)

1. Upload project to PHP host (Apache + `mod_rewrite` preferred).
2. Edit `config.php`: primary DB DSN/user/pass; optional `DB2_*` and `DB2_ENABLED`.
3. Browse `/install` once (or rely on `ensure_schema` on first authenticated hit).
4. Login with seeded/admin user from install notes.
5. **Day Open** → open today.
6. Optional: `/install-app` for PWA; use HTTPS URL only.

### 11.1 Building a native-style app from this project

FlyBook is already a **PWA**. End-to-end options:

| Target | Method |
|--------|--------|
| Android home screen | Chrome → Install app / Add to Home screen |
| Windows / macOS | Chrome or Edge → Install as app |
| Play Store wrapper (optional) | Bubblewrap / TWA against the HTTPS origin |
| iOS | Safari Share → Add to Home Screen (limited SW support) |

No separate React Native codebase is required for the current product surface; the PHP app **is** the application backend and UI.

---

## 12. Environment & config checklist

| Item | Location |
|------|----------|
| Primary DB credentials | `config.php` |
| Secondary DB toggle | `DB2_ENABLED`, `DB2_*` |
| Default branches seed | `ensure_schema` branch insert list |
| Permission page keys | `APP_PAGES` constant |
| Button colours | `assets/style.css` (`.btn.pdf` etc.) |
| SW cache version | `sw.js` → `CACHE = 'flybook-v…'` |
| Manifest start URL | `manifest.webmanifest` → `/dashboard?source=pwa` |

---

## 13. Testing matrix (suggested)

| Area | Checks |
|------|--------|
| Auth | Login fail/success; logout; CSRF reject on bad token |
| Day open | Cannot save bill with no open date; close blocks edit |
| Bills | Create, edit, soft delete, tick toggle, amount formula |
| Remainder | +/− coins; balance across days; PDF columns |
| Notes | Multi-line Enter key → same breaks in PDF |
| Branches | Create; deactivate hides from dropdowns |
| Users | Non-admin limited by matrix; last admin protected |
| Reports | PDF/Excel download; tick appears in Notes only |
| Mobile | Drawer menu; tile blue press; modal sheet |
| PWA | SW registers on HTTPS; install prompt path |
| Dual DB | With `DB2_ENABLED`, row appears on both servers |

---

## 14. Operational notes

- **Soft delete** on bills keeps audit history (`is_deleted`).
- **Tick mark** is independent of delete; stored on `transactions.is_ticked`.
- **Remainder balance** is computed, not stored (always derived from history).
- Bump `sw.js` cache name after UI releases so installed clients refresh assets.
- Prefer changing breached passwords rather than trying to hide browser breach warnings.

---

## 15. File → responsibility map (quick index)

| Concern | Primary files |
|---------|----------------|
| Bootstrap / security / schema | `config.php` |
| Routes | `.htaccess` |
| Home UX | `dashboard.php` |
| Bills + ticks + amount formula | `index.php`, `pdf_report.php`, `excel_bills.php` |
| Notes / remainder | `notes.php`, `pdf_notes.php`, `pdf_remainder.php` |
| Day lifecycle | `day_open.php` + day helpers in `config.php` |
| Admin branches / users | `branches.php`, `users.php` |
| Design system | `assets/style.css`, `assets/app.js` |
| Installable app | `manifest.webmanifest`, `sw.js`, `install_app.php` |
| Dual write | `DualDB` / `DualStmt` in `config.php` |

---

## 16. Version snapshot (documentation)

This document describes the FlyBook codebase as packaged in the full project zip that includes:

- Dashboard default route and blue **per-tile** touch highlight  
- Branches admin  
- Bill tick marks reflected in PDF/Excel Notes  
- Remainder with running balances  
- Notes multi-line PDF parity  
- Colored export buttons, mobile drawer, PWA install flow  
- Optional dual-database mirroring  

---

*End of PROJECT.md — use this as the specification for deployment, onboarding, and future app wrappers (TWA / desktop install) around the same end points.*
