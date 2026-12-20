# Restaurant Chain Management System

Enterprise Systems project - a multi-branch restaurant management system built with **Node.js, Express, MongoDB (Mongoose)** for the backend and plain **HTML, CSS and JavaScript** for the frontend.

The system supports multiple branches with role-based access: **Super Admin**, **Branch Manager**, **Staff** and **Customer**.

---

## 1. Project Overview

- Each record (menu, orders, inventory, employees, users) belongs to a branch.
- A **Super Admin** manages all branches.
- A **Branch Manager** and **Staff** only see and manage data of their own branch.
- **Customers** can sign up, view the menu and place orders.
- Security controls: JWT login, bcrypt password hashing, Helmet headers, CORS, rate limiting, express-validator input validation, mongo-sanitize (NoSQL injection protection), server-side XSS input sanitization and account lockout after 5 wrong passwords.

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
│   ├── scripts/         verifyControls.js, seedDemoData.js, postman_collection.json
│   ├── logs/            app.log, error.log (created automatically)
│   ├── backups/         saved backups (created automatically)
│   ├── .env             your local settings (never commit)
│   └── server.js
├── Database/            restaurant_chain_3branches.json (database file: structure + dummy data for 3 branches)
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
4. (Optional, recommended for demo) Create the 3 demo branches and a test login for every role:
   ```
   node scripts/seedDemoData.js
   ```
   See section 5 for details and the test logins.
5. Open `Frontend/home.html` in the browser (or with VS Code Live Server) and login as Super Admin with the email/password from `.env` (or `super.admin@gmail.com` / `admin@123` after seeding).

### Optional: MongoDB Database Tools (Windows)
1. Download "MongoDB Command Line Database Tools" from the MongoDB website.
2. Add the `bin` folder (for example `C:\Program Files\MongoDB\Tools\100\bin`) to the Windows PATH.
3. Check with `mongodump --version`. The Backup page shows whether the tools are detected.

## 5. Demo Data: 3 Branches and Test Logins

### Seed script
From the `Backend` folder (with `Backend/.env` set up) run:
```
node scripts/seedDemoData.js
```
The script is **safe to run many times**. It never deletes or overwrites existing data and does not create duplicates. It makes sure that:
- **3 branches** exist: **Main Branch** (`MAIN`, Islamabad), **Lahore Branch** (`LHR`, Gulberg, Lahore) and **Karachi Branch** (`KHI`, Clifton, Karachi)
- a **test login for every role** exists (an email that already exists is skipped, so your own Super Admin password is not changed)
- each branch has a menu, 3 employees, 4 stock items (at least 1 low-stock item) and 3 sample orders, added only if that branch has none yet

At the end it prints a summary of the 3 branches and all test logins.

### Test Logins for Every Role

| Role | Branch | Email | Password |
|---|---|---|---|
| Super Admin | All branches | `super.admin@gmail.com` | `admin@123` |
| Branch Manager | Main Branch (Islamabad) | `manager.isb@deliciousbites.com` | `Manager@123` |
| Branch Manager | Lahore Branch | `manager.lhr@deliciousbites.com` | `Manager@123` |
| Branch Manager | Karachi Branch | `manager.khi@deliciousbites.com` | `Manager@123` |
| Staff | Main Branch (Islamabad) | `staff.isb@deliciousbites.com` | `Staff@123` |
| Staff | Lahore Branch | `staff.lhr@deliciousbites.com` | `Staff@123` |
| Staff | Karachi Branch | `staff.khi@deliciousbites.com` | `Staff@123` |
| Customer | Main Branch (Islamabad) | `customer@deliciousbites.com` | `Customer@123` |

Note: if your `.env` creates the Super Admin with another email, that login also keeps working.

### Database file
`Database/restaurant_chain_3branches.json` is the database file for submission. It contains the structure (collections and indexes) and dummy data for all 3 branches: `branches`, `users` (passwords stored as bcrypt hashes), `menus`, `employees`, `inventories`, `orders` and `auditlogs`. It uses MongoDB Extended JSON, the same format as the system's own backups.

To load it into an empty MongoDB database (optional), each collection can be imported with `mongoimport`, for example:
```
mongoimport --uri="mongodb://localhost:27017/restaurant_chain" --collection=branches --jsonArray --file=branches.json
```
where `branches.json` is the `branches` array copied out of the file. The easier way to get the same 3 branches and data is to run `node scripts/seedDemoData.js`.

## 6. API Endpoints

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

Logged actions include: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_BLOCKED`, `ACCOUNT_LOCKED`, `REGISTER`, `BRANCH_CREATE`, `BRANCH_UPDATE`, `BRANCH_DELETE`, `USER_CREATE`, `ORDER_CREATE`, `ORDER_STATUS`, `INVENTORY_CREATE/UPDATE/QUANTITY/DELETE`, `EMPLOYEE_CREATE/UPDATE/DELETE`, `REPORT_EXPORT_CSV`, `REPORT_EXPORT_PDF`, `BACKUP_CREATE/RESTORE/DELETE`.

Adding, updating and deleting branches and adding new users (Branch Managers / Staff) are recorded with date and time, user, branch, action and IP address, including refused or failed attempts. Logs can be viewed but there is no API to edit or delete them.

Log files: `Backend/logs/app.log` (all logs and HTTP requests) and `Backend/logs/error.log` (errors only).

### Backup & Restore
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/backup` | Super Admin - list backups + mongodump/mongorestore detection |
| POST | `/api/backup/create` | Super Admin - create backup now |
| POST | `/api/backup/restore/:name` | Super Admin - restore a backup |
| DELETE | `/api/backup/:name` | Super Admin - delete a backup |

Automatic backup runs every day at **2:00 AM** using node-cron (`0 2 * * *`). Backups are stored in `Backend/backups/`.

## 7. QA & Security Control Verification

1. Start the backend (`npm start`).
2. In another terminal in `Backend` run:
   ```
   node scripts/verifyControls.js
   ```
   The script checks:
   - **Helmet headers** are present and `X-Powered-By` is hidden
   - **Invalid / malformed bodies** are rejected with 400 by express-validator and mongo-sanitize (including a NoSQL injection login)
   - **Account lockout**: a temporary test customer is created, 5 wrong passwords lock it (423), and the lock is recorded in the audit logs
   - **XSS protection**: a `<script>` name is stripped and rejected, and a script / `onerror` payload sent in a menu item name is removed before it is saved

   It prints `[PASS]` / `[FAIL]` for every check.

### Postman
1. Open Postman → **Import** → choose `Backend/scripts/postman_collection.json`.
2. Set the variables `superAdminEmail` and `superAdminPassword`.
3. Run **1. Auth → Login as Super Admin** first (it saves the token), then run the other folders.

## 8. Security Summary

| Control | How it is done |
|---|---|
| Password hashing | `bcryptjs` (salt rounds 10), passwords are never stored as plain text |
| Authentication | JWT token (`Authorization: Bearer <token>`), expires in 1 hour |
| Role and branch check | Checked on the server for every request (`middleware/auth.js`), branch users only get their own branch data |
| NoSQL injection | `express-mongo-sanitize` removes `$` and `.` keys, express-validator checks types |
| XSS | `xssSanitize` (`middleware/security.js`) cleans `req.body`, `req.query` and `req.params` on the server: removes `<script>` blocks, HTML tags, `javascript:` links and `on...=` event handlers. Password fields are not changed. Many fields are also escaped by express-validator |
| Brute force | Login rate limit per IP and account lock for 15 minutes after 5 wrong passwords |
| HTTP headers | `helmet`, `X-Powered-By` hidden, CORS allow-list |
| Audit logs | Important actions, including branch and user changes, are saved in the `auditlogs` collection |

## 9. Demo Walkthrough (OBS Recording Checklist)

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
