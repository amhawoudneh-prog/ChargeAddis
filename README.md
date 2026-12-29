# ChargeAddis — EV Charging Station Availability & CPMS

Multi-station EV Charging Station Availability and Charge Point Management System (CPMS) for Addis Ababa, combining real-time station discovery with the **Group 4 SRS/SDS** domain workflows:

- **Conditional FIFO Queue Engine (FR-02–FR-06):** Activates per station + connector only when all matching operational ports are occupied/held, with a **10-minute arrival grace countdown** and **2-strike no-show rule** (Strike 1 re-queues at back, Strike 2 removes).
- **Phase 1 Manual Source of Truth + OCPP Abstraction (FR-13):** All charge points default to `control_mode = 'MANUAL'` via `ManualChargePointAdapter`. Nullable `ocpp_identity_key`, `firmware_version`, `last_heartbeat_at`, and `OcppChargePointAdapter` prepare Phase 2 OCPP 1.6J / 2.0.1 WebSocket migration.
- **Charge Detail Records (CDR) & Meter Anomaly Override (FR-08):** Attendants verify raw vs. actual kWh, see automatic spike warnings (e.g., `90 kWh` on a 60 kW unit in 50 min), record an audit note, and **immediately reopen the port** for the next waiting driver.
- **Telebirr-Only Async Reconciliation (FR-10–FR-11):** Telebirr is the sole payment method (`UNPAID` / `FLAGGED_UNPAID` / `PAID`), supporting manual attendant confirmation today and Express webhook integration when merchant API credentials are available.

## Role Workspaces

- **Drivers:** Discover chargers, manage their own FIFO reservation, and view their own CDRs and Telebirr payments.
- **Attendants:** Operate only their assigned station's chargers and queue, verify CDRs, and reconcile that station's Telebirr payments.
- **Admins:** Manage station configuration, tariffs, staff roles and station assignments, and network-wide reports. Admins do not perform routine charger or session operations.

## Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, `@vis.gl/react-google-maps` (with built-in Addis Ababa schematic fallback if Maps API is missing/fails)
- **Auth, Database & Realtime:** Supabase (`@supabase/supabase-js` pinned at `2.109.0`, PostgreSQL 16+ 3NF schema, RLS, atomic RPCs, Realtime)
- **Backend Service:** Express (`server/index.ts`) for server-side Telebirr initiation/webhooks and future Phase 2 OCPP gateway

## Quick Start

1. **Install dependencies:**
   ```powershell
   npm install
   ```

2. **Create `.env` from `.env.example`:**
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill in:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`) — **never** put your `sb_secret` / `service_role` key in `VITE_*` variables!
   - `VITE_GOOGLE_MAPS_API_KEY` *(optional — falls back to the interactive schematic placeholder if empty or over quota)*

3. **Set up Supabase Database:**
   - Open your project in [supabase.com/dashboard](https://supabase.com/dashboard) → **SQL Editor**.
   - Paste and run [supabase/schema.sql](supabase/schema.sql).
   - Paste and run [supabase/seed.sql](supabase/seed.sql).
   - When updating an existing deployment, rerun `schema.sql` to apply the current role-scoped RLS policies and attendant RPC checks.
   - *(Optional, for quick demo buttons against live Supabase Auth):* Create `driver@chargeaddis.et`, `attendant@chargeaddis.et`, and `admin@chargeaddis.et` (default demo password: `ChargeAddis123!`, configurable via `VITE_DEMO_PASSWORD`) in **Authentication → Users**, then run [supabase/demo_roles.sql](supabase/demo_roles.sql) in the SQL Editor. New Supabase accounts are intentionally created as drivers; this script assigns the attendant and admin roles to the demo accounts.

4. **Run the app:**
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000`.
   *(Before `.env` is configured, the app runs seamlessly in **Local Demo Mode** using `localStorage` + `BroadcastChannel` with identical SRS/SDS rules and seeded Addis Ababa hubs.)*

5. **Run the optional Express backend (for Telebirr webhooks/initiation):**
   ```powershell
   npm run dev:server
   ```
   Runs at `http://localhost:4000` (`GET /api/health`).

## Useful Commands

- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm run build` — Production build (`dist/`)
- `npm run preview` — Preview production build locally
