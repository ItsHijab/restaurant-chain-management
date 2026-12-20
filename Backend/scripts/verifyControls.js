// verifyControls.js - QA verification of security controls
// Run the backend first (npm start), then:  node scripts/verifyControls.js
// Optional env: BASE_URL, QA_EMAIL, QA_PASSWORD
// The lockout test creates its own temporary customer account, so no real account gets locked.
// QA_EMAIL / QA_PASSWORD (default SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD) are only used to read the audit log.
require('dotenv').config();
const axios = require('axios');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5000';
const QA_EMAIL = process.env.QA_EMAIL || process.env.SUPERADMIN_EMAIL;
const QA_PASSWORD = process.env.QA_PASSWORD || process.env.SUPERADMIN_PASSWORD;

const http = axios.create({ baseURL: BASE_URL, validateStatus: () => true, timeout: 15000 });
let passed = 0;
let failed = 0;

function check(name, ok, info) {
    if (ok) passed++; else failed++;
    console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (info !== undefined ? '  -> ' + info : ''));
}

async function main() {
    console.log('QA verification against ' + BASE_URL + '\n');

    // ---------- (a) Helmet security headers ----------
    console.log('--- (a) Helmet security headers ---');
    const home = await http.get('/');
    const h = home.headers;
    check('X-Powered-By header is hidden', !h['x-powered-by'], h['x-powered-by'] || 'not present');
    check('X-Content-Type-Options: nosniff', h['x-content-type-options'] === 'nosniff', h['x-content-type-options']);
    check('X-Frame-Options is set', !!h['x-frame-options'], h['x-frame-options']);
    check('Strict-Transport-Security is set', !!h['strict-transport-security'], h['strict-transport-security']);
    check('Referrer-Policy is set', !!h['referrer-policy'], h['referrer-policy']);
    check('X-DNS-Prefetch-Control is set', !!h['x-dns-prefetch-control'], h['x-dns-prefetch-control']);

    // ---------- (b) Input validation + NoSQL injection protection ----------
    console.log('\n--- (b) Validation and mongo-sanitize ---');
    let r = await http.post('/api/auth/login', { email: 'not-an-email', password: 'x' });
    check('Login with invalid email rejected (400)', r.status === 400, r.status + ' ' + (r.data && r.data.message));

    r = await http.post('/api/auth/login', { email: 'someone@test.com' });
    check('Login without password rejected (400)', r.status === 400, r.status + ' ' + (r.data && r.data.message));

    r = await http.post('/api/auth/login', { email: { $gt: '' }, password: { $gt: '' } });
    check('NoSQL injection login ({"$gt": ""}) blocked (400)', r.status === 400, r.status + ' ' + (r.data && r.data.message));

    r = await http.post('/signup', { fullname: '<script>alert(1)</script>', email: 'bad', phone: 'abc', password: '123' });
    check('Signup with invalid data rejected (400)', r.status === 400, r.status + ' ' + (r.data && r.data.message));

    r = await http.post('/api/orders', { items: [], total_amount: -5 });
    check('Order with empty items / negative total rejected (400 or 401)', r.status === 400 || r.status === 401, r.status);

    r = await http.post('/api/auth/login', 'this is not json', { headers: { 'Content-Type': 'application/json' } });
    check('Malformed JSON body rejected (400)', r.status === 400, r.status);

    r = await http.get('/api/employees');
    check('Employees API without token rejected (401)', r.status === 401, r.status);

    r = await http.get('/api/backup');
    check('Backup API without token rejected (401)', r.status === 401, r.status);

    // ---------- (c) Account lockout after 5 failed attempts ----------
    console.log('\n--- (c) Account lockout policy (5 failed attempts) ---');
    // Uses a fresh throw-away customer account so real accounts are never locked
    const testEmail = 'qa.lockout.' + Date.now() + '@test.com';
    const testPassword = 'QaTest1234';
    const signup = await http.post('/signup', { fullname: 'QA Lockout Test', email: testEmail, phone: '03001234567', password: testPassword });
    check('Temporary test account created (' + testEmail + ')', signup.status === 200 && String(signup.data).includes('Successful'), signup.status + ' ' + signup.data);

    const statuses = [];
    for (let i = 1; i <= 5; i++) {
        const bad = await http.post('/api/auth/login', { email: testEmail, password: 'WrongPass' + i });
        statuses.push(bad.status);
    }
    check('Attempts 1-4 with wrong password rejected (400)', statuses.slice(0, 4).every(s => s === 400), statuses.slice(0, 4).join(','));
    check('5th wrong attempt locks the account (423)', statuses[4] === 423, statuses[4]);

    const locked = await http.post('/api/auth/login', { email: testEmail, password: testPassword });
    check('Correct password also refused while locked (423)', locked.status === 423, locked.status + ' ' + (locked.data && locked.data.message));

    if (QA_EMAIL) {
        const logs = await http.post('/api/auth/login', { email: QA_EMAIL, password: QA_PASSWORD });
        if (logs.status === 200) {
            const audit = await http.get('/api/audit-logs?action=ACCOUNT_LOCKED&limit=5', { headers: { Authorization: 'Bearer ' + logs.data.token } });
            check('Account lock recorded in audit logs', audit.status === 200 && audit.data.data.some(l => l.user_email === testEmail && l.status === 'BLOCKED'), audit.status);
        }
    }

    // ---------- (d) XSS protection ----------
    console.log('\n--- (d) XSS input sanitization ---');
    // The <script> block is removed, so the name becomes empty and validation rejects it (400)
    r = await http.post('/signup', { fullname: '<script>alert(1)</script>', email: 'qa.xss.' + Date.now() + '@test.com', phone: '03001234567', password: 'QaTest1234' });
    check('XSS signup name "<script>alert(1)</script>" stripped and rejected (400)', r.status === 400, r.status + ' ' + (r.data && r.data.message));

    if (QA_EMAIL) {
        const admin = await http.post('/api/auth/login', { email: QA_EMAIL, password: QA_PASSWORD });
        if (admin.status === 200) {
            const auth = { headers: { Authorization: 'Bearer ' + admin.data.token } };
            // /addmenu has no validator, so this checks the xssSanitize middleware itself
            const marker = 'QA XSS ' + Date.now();
            const branches = await http.get('/api/branches', auth);
            const branchId = branches.data && branches.data.data && branches.data.data[0] && branches.data.data[0]._id;
            const added = await http.post('/addmenu', {
                name: '<script>alert(1)</script>' + marker + '<img src=x onerror=alert(2)>',
                price: 10,
                image: 'test.jpg',
                branch_id: branchId
            }, auth);
            const menu = await http.get('/menu');
            const saved = Array.isArray(menu.data) ? menu.data.find(m => String(m.name).includes(marker)) : null;
            const clean = !!saved && saved.name === marker && !/[<>]|script|onerror/i.test(saved.name);
            check('XSS payload in menu item name is stripped before saving', added.status === 200 && clean, saved ? 'saved as "' + saved.name + '"' : 'not found (' + added.status + ')');
        } else {
            check('XSS payload in menu item name is stripped before saving', false, 'Super Admin login failed (' + admin.status + ')');
        }
    }

    console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
}

main().catch(err => {
    console.error('Could not run verification: ' + err.message + ' (is the backend running on ' + BASE_URL + '?)');
    process.exit(1);
});
