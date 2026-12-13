# Veda Ops Platform

Standalone Facility Management, CMMS, QR Checklists, Requests, Procurement & Staff Operations Platform for Veda Siam (replacing `vedasiam.object.aspans.com`).

## Tech Stack
- **Frontend:** Vue 3 + Vite + Lucide Icons (Desktop + Mobile PWA, TH/EN/RU)
- **Backend:** Node.js HTTP Server + SSE Real-time Stream + JWT (`HttpOnly` Cookie) + QR Login
- **Database:** PostgreSQL 16 (`pg` driver)
- **Containers:** Docker Compose (`postgres` + `app`)

## Modules
1. **Requests & Incidents (`tickets`)** — Ticket lifecycle, SLA overdue tracking, approvals, comments, audit logs
2. **Users & Master Data (`users`, `staff`, `departments`, `positions`, `objects`)** — 6-role RBAC + QR login
3. **Equipment & Preventive Maintenance (`PPR / TOiR`)** — Equipment registry, maintenance plans, shift work orders, journal
4. **QR Inspection Checklists** — Floor/zone/room hierarchy, QR rounds, photo proof upload
5. **Procurement & Stock** — Purchase requests, approvals, goods receipt, materials & stock levels

## Local Setup

```bash
# 1. Start PostgreSQL 16
docker compose up -d postgres

# 2. Install dependencies
npm install

# 3. Run database migrations
npm run db:migrate

# 4. Import real data from Aspans (one-shot)
npm run db:import-aspans

# 5. Start API + Vite Dev Server
npm run dev
```

- **UI:** http://localhost:5181
- **API:** http://localhost:5180/api/health
