# Restaurant Chain Management System

Enterprise Systems project - a multi-branch restaurant management system built with **Node.js, Express, MongoDB (Mongoose)** for the backend and plain **HTML, CSS and JavaScript** for the frontend.

The system supports multiple branches with role-based access: **Super Admin**, **Branch Manager**, **Staff** and **Customer**.

---

## 1. Project Overview

- Each record (menu, orders, inventory, employees, users) belongs to a branch.
- A **Super Admin** manages all branches.
- A **Branch Manager** and **Staff** only see and manage data of their own branch.
- **Customers** can sign up, view the menu and place orders.
- Security controls: JWT login, bcrypt password hashing, Helmet headers, CORS, rate limiting, express-validator input validation, mongo-sanitize (NoSQL injection protection) and account lockout after 5 wrong passwords.

## 2. Features

| Module | Description |
|---|---|
| Authentication & Roles | Signup, login with JWT, roles, account lock after 5 failed attempts |
| Branch Management | Super Admin creates / updates branches |
| Menu & Orders | Branch-wise menu, order placement, order status updates |
| Inventory Management | Branch-wise stock, quantity adjust, low-stock alerts |
| Sales Reports | Sales per branch, daily revenue, monthly revenue, charts, CSV export |
| Employee Management | Add / edit / delete employees, roles, salaries, shifts, branch-wise records |
| Logging & Audit | Winston log files, Morgan HTTP logs, AuditLog collection, logs page |
| Backup & Restore | Manual backup, restore, delete, daily automatic backup at 2:00 AM (node-cron) |
| Additional Reports | Top-selling items, low-stock report, PDF export (PDFKit) |

### Roles Matrix

| Feature | Super Admin | Branch Manager | Staff | Customer |
|---|---|---|---|---|
| Branches (create / edit) | All | View own | View own | - |
| Menu | All branches | Own branch | View | View |
| Orders | All branches | Own branch | Own branch (status) | Own orders |
| Inventory | All branches | Own branch | Own branch (view + quantity) | - |
| Sales Reports + CSV / PDF | All branches | Own branch | - | - |
| Employees | All branches (CRUD) | Own branch (CRUD) | Own branch (view only) | - |
| Audit Logs | All branches | Own branch | - | - |
| Backup & Restore | Yes | - | - | - |

## 3. Project Structure

```
restaurant-chain-management/
├── Backend/
│   ├── config/          db.js, logger.js (Winston)
│   ├── middleware/      auth.js, security.js, validators.js, errorHandler.js, auditLogger.js
│   ├── models/          User, Branch, menu, order, Inventory, Employee, AuditLog
│   ├── routes/          branch, user, order, inventory, report, employee, audit, backup
│   ├── services/        backupService.js (mongodump / JSON snapshot + node-cron)
│   ├── scripts/         verifyControls.js, postman_collection.json
│   ├── logs/            app.log, error.log (created automatically)
│   ├── backups/         saved backups (created automatically)
│   ├── .env             your local settings (never commit)
│   └── server.js
├── Frontend/            home, signup, menu, cart, dashboard, admin, inventory, reports,
│                        employees, logs, backup pages + auth.js
└── README.md
```

## 4. Setup Instructions

### Requirements
- Node.js 18 or newer
- A MongoDB Atlas account (free cluster) or local MongoDB
- Optional: **MongoDB Database Tools** (mongodump / mongorestore). If they are not installed, the system automatically uses a built-in JSON snapshot for backup and restore.

### Steps
1. Open a terminal in the `Backend` folder and install packages:
   ```
   npm install
   ```
2. Create a file `Backend/.env` (see `Backend/.env.example`):
   ```
   PORT=5000
   MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/restaurant_chain
   JWT_SECRET=any_long_secret_text
   SUPERADMIN_EMAIL=admin@example.com
   SUPERADMIN_PASSWORD=Admin1234
   CORS_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
   ```
   - In Atlas, add your IP (or `0.0.0.0/0` for testing) under **Network Access**.
   - Keep `MONGO_URI` on one line.
3. Start the backend:
   ```
   npm start
   ```
   You should see `MongoDB Connected`, `Daily backup scheduled at 2:00 AM` and `Server is live on port 5000`.
4. Open `Frontend/home.html` in the browser (or with VS Code Live Server) and login as Super Admin with the email/password from `.env`.

### Optional: MongoDB Database Tools (Windows)
1. Download "MongoDB Command Line Database Tools" from the MongoDB website.
2. Add the `bin` folder (for example `C:\Program Files\MongoDB\Tools\100\bin`) to the Windows PATH.
3. Check with `mongodump --version`. The Backup page shows whether the tools are detected.

## 5. API Endpoints

All `/api` routes (except login, signup and the public branch list) need the header `Authorization: Bearer <token>`.

### Auth & Users
| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/login` | Public |
| POST | `/signup` | Public (creates customer) |
| POST | `/api/users` | Super Admin, Branch Manager |
| GET | `/api/users` | Super Admin, Branch Manager |

### Branches, Menu, Orders
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/branches/list` | Public |
| GET | `/api/branches` | Logged in |
| POST / PUT / DELETE | `/api/branches`, `/api/branches/:id` | Super Admin |
| GET | `/menu?branch_id=` | Public |
| POST | `/addmenu` | Super Admin, Branch Manager |
| POST / GET | `/api/orders`, `/api/orders/:id` | Logged in |
| PUT / DELETE | `/api/orders/:id` | Super Admin, Branch Manager |
| PATCH | `/api/orders/:id/status` | Super Admin, Branch Manager, Staff |

### Inventory
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/inventory`, `/api/inventory/low-stock`, `/api/inventory/:id` | Super Admin, Branch Manager, Staff |
| POST / PUT / DELETE | `/api/inventory`, `/api/inventory/:id` | Super Admin, Branch Manager |
| PATCH | `/api/inventory/:id/quantity` | Super Admin, Branch Manager, Staff |

### Reports
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/reports/sales` | Super Admin, Branch Manager |
| GET | `/api/reports/sales-by-branch` | Super Admin, Branch Manager |
| GET | `/api/reports/daily-revenue` | Super Admin, Branch Manager |
| GET | `/api/reports/monthly-revenue` | Super Admin, Branch Manager |
| GET | `/api/reports/export?type=branch\|daily\|monthly` | CSV download |
| GET | `/api/reports/top-selling?limit=10` | Top-selling items |
| GET | `/api/reports/low-stock` | Low-stock report |
| GET | `/api/reports/export/pdf` | PDF download (`restaurant-report.pdf`) |

Reports accept `?branch_id=` (Super Admin), `?from=YYYY-MM-DD` and `?to=YYYY-MM-DD`.

### Employees
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/employees?branch_id=&shift=&role=&status=&search=` | Super Admin (all), Branch Manager / Staff (own branch) |
| POST | `/api/employees` | Super Admin, Branch Manager |
| PUT | `/api/employees/:id` | Super Admin, Branch Manager |
| DELETE | `/api/employees/:id` | Super Admin, Branch Manager |

### Audit Logs
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/audit-logs?branch_id=&action=&role=&status=&limit=` | Super Admin (all), Branch Manager (own branch) |

Logged actions include: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_BLOCKED`, `ACCOUNT_LOCKED`, `REGISTER`, `ORDER_CREATE`, `ORDER_STATUS`, `INVENTORY_CREATE/UPDATE/QUANTITY/DELETE`, `EMPLOYEE_CREATE/UPDATE/DELETE`, `REPORT_EXPORT_CSV`, `REPORT_EXPORT_PDF`, `BACKUP_CREATE/RESTORE/DELETE`.

Log files: `Backend/logs/app.log` (all logs and HTTP requests) and `Backend/logs/error.log` (errors only).

### Backup & Restore
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/backup` | Super Admin - list backups + mongodump/mongorestore detection |
| POST | `/api/backup/create` | Super Admin - create backup now |
| POST | `/api/backup/restore/:name` | Super Admin - restore a backup |
| DELETE | `/api/backup/:name` | Super Admin - delete a backup |

Automatic backup runs every day at **2:00 AM** using node-cron (`0 2 * * *`). Backups are stored in `Backend/backups/`.

## 6. QA & Security Control Verification

1. Start the backend (`npm start`).
2. In another terminal in `Backend` run:
   ```
   node scripts/verifyControls.js
   ```
   The script checks:
   - **Helmet headers** are present and `X-Powered-By` is hidden
   - **Invalid / malformed bodies** are rejected with 400 by express-validator and mongo-sanitize (including a NoSQL injection login)
   - **Account lockout**: a temporary test customer is created, 5 wrong passwords lock it (423), and the lock is recorded in the audit logs

   It prints `[PASS]` / `[FAIL]` for every check.

### Postman
1. Open Postman → **Import** → choose `Backend/scripts/postman_collection.json`.
2. Set the variables `superAdminEmail` and `superAdminPassword`.
3. Run **1. Auth → Login as Super Admin** first (it saves the token), then run the other folders.

## 7. Demo Walkthrough (OBS Recording Checklist)

1. Start the backend and show `Server is live on port 5000`.
2. Login as **Super Admin** and show the dashboard.
3. **Inventory**: add a stock item, change quantity, show low-stock alert.
4. **Employees**: add an employee, change salary / shift, filter by branch, shift and role, edit and delete.
5. **Reports**: sales per branch, daily / monthly charts, **Top-Selling Items** chart, **Low-Stock Items** table, CSV export and **Export PDF Report** (open the PDF).
6. **Audit Logs**: show login, employee, export and backup entries; filter by action and status.
7. **Backup**: show the method (mongodump or JSON snapshot), click **Create Backup Now**, then **Restore** and **Delete**; mention the daily 2:00 AM schedule.
8. **Security**: wrong password message, 5 wrong attempts → account locked, and run `node scripts/verifyControls.js`.
9. Login as **Branch Manager** and show that only own-branch data and no Backup page are visible.
10. Login as **Staff** and show employees are view-only.
