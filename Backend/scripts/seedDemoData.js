// seedDemoData.js - creates demo data for 3 branches (Islamabad Main, Lahore, Karachi)
// Run from the Backend folder:  node scripts/seedDemoData.js
// Safe to run many times: existing branches, users, employees, stock and orders are never duplicated or deleted.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const Branch = require('../models/Branch');
const User = require('../models/User');
const Menu = require('../models/menu');
const Order = require('../models/order');
const Inventory = require('../models/Inventory');
const Employee = require('../models/Employee');
const AuditLog = require('../models/AuditLog');

const BRANCHES = [
    { name: 'Main Branch', code: 'MAIN', city: 'Islamabad', address: 'IIU Campus', phone: '051-1111111' },
    { name: 'Lahore Branch', code: 'LHR', city: 'Lahore', address: 'Gulberg, Lahore', phone: '042-1111111' },
    { name: 'Karachi Branch', code: 'KHI', city: 'Karachi', address: 'Clifton, Karachi', phone: '021-1111111' }
];

// Test login for every role (dummy accounts only)
const USERS = [
    { fullname: 'Super Admin', email: 'super.admin@gmail.com', phone: '03000000000', password: 'admin@123', role: 'super_admin', branch: 'MAIN' },
    { fullname: 'Islamabad Branch Manager', email: 'manager.isb@deliciousbites.com', phone: '03001110001', password: 'Manager@123', role: 'branch_manager', branch: 'MAIN' },
    { fullname: 'Lahore Branch Manager', email: 'manager.lhr@deliciousbites.com', phone: '03001110002', password: 'Manager@123', role: 'branch_manager', branch: 'LHR' },
    { fullname: 'Karachi Branch Manager', email: 'manager.khi@deliciousbites.com', phone: '03001110003', password: 'Manager@123', role: 'branch_manager', branch: 'KHI' },
    { fullname: 'Islamabad Staff', email: 'staff.isb@deliciousbites.com', phone: '03002220001', password: 'Staff@123', role: 'staff', branch: 'MAIN' },
    { fullname: 'Lahore Staff', email: 'staff.lhr@deliciousbites.com', phone: '03002220002', password: 'Staff@123', role: 'staff', branch: 'LHR' },
    { fullname: 'Karachi Staff', email: 'staff.khi@deliciousbites.com', phone: '03002220003', password: 'Staff@123', role: 'staff', branch: 'KHI' },
    { fullname: 'Demo Customer', email: 'customer@deliciousbites.com', phone: '03003330001', password: 'Customer@123', role: 'customer', branch: 'MAIN' }
];

const DEFAULT_MENU = [
    { name: 'Biryani', price: 200, image: 'biryani.jpg' },
    { name: 'Chai', price: 50, image: 'tes.jpg' },
    { name: 'Ice Cream', price: 50, image: 'icecream.jpg' },
    { name: 'Macaronis', price: 150, image: 'macroni.jpg' },
    { name: 'Spaghettis', price: 150, image: 'spegattis.jpg' },
    { name: 'Sandwich', price: 150, image: 'sandwich.jpg' },
    { name: 'Samosa', price: 50, image: 'samosa.jpg' },
    { name: 'Vegetable Roll', price: 40, image: 'roll.jpg' },
    { name: 'Fries', price: 100, image: 'fries.jpg' }
];

// Dummy employees (no real people)
const EMPLOYEES = {
    MAIN: [
        { name: 'Usman Tariq', email: 'usman.isb@deliciousbites.com', phone: '03111110001', role: 'Manager', shift: 'Morning', salary: 60000 },
        { name: 'Ayesha Noor', email: 'ayesha.isb@deliciousbites.com', phone: '03111110002', role: 'Chef', shift: 'Evening', salary: 45000 },
        { name: 'Hamza Ali', email: 'hamza.isb@deliciousbites.com', phone: '03111110003', role: 'Waiter', shift: 'Night', salary: 28000 }
    ],
    LHR: [
        { name: 'Bilal Ahmed', email: 'bilal.lhr@deliciousbites.com', phone: '03211110001', role: 'Manager', shift: 'Morning', salary: 58000 },
        { name: 'Fatima Zahra', email: 'fatima.lhr@deliciousbites.com', phone: '03211110002', role: 'Cashier', shift: 'Evening', salary: 32000 },
        { name: 'Hassan Raza', email: 'hassan.lhr@deliciousbites.com', phone: '03211110003', role: 'Delivery', shift: 'Night', salary: 26000 }
    ],
    KHI: [
        { name: 'Imran Shah', email: 'imran.khi@deliciousbites.com', phone: '03311110001', role: 'Manager', shift: 'Morning', salary: 58000 },
        { name: 'Sana Khan', email: 'sana.khi@deliciousbites.com', phone: '03311110002', role: 'Chef', shift: 'Evening', salary: 44000 },
        { name: 'Zainab Iqbal', email: 'zainab.khi@deliciousbites.com', phone: '03311110003', role: 'Waiter', shift: 'Morning', salary: 27000 }
    ]
};

// Stock per branch - the first item of each branch is low stock (quantity <= reorder_level)
const INVENTORY = {
    MAIN: [
        { item_name: 'Rice', category: 'Grains', quantity: 6, unit: 'kg', reorder_level: 10, cost_per_unit: 320 },
        { item_name: 'Cooking Oil', category: 'Oil', quantity: 40, unit: 'litre', reorder_level: 10, cost_per_unit: 560 },
        { item_name: 'Chicken', category: 'Meat', quantity: 25, unit: 'kg', reorder_level: 8, cost_per_unit: 650 },
        { item_name: 'Tea Leaves', category: 'Beverages', quantity: 15, unit: 'kg', reorder_level: 5, cost_per_unit: 1400 }
    ],
    LHR: [
        { item_name: 'Flour', category: 'Grains', quantity: 4, unit: 'kg', reorder_level: 10, cost_per_unit: 160 },
        { item_name: 'Cooking Oil', category: 'Oil', quantity: 35, unit: 'litre', reorder_level: 10, cost_per_unit: 560 },
        { item_name: 'Chicken', category: 'Meat', quantity: 20, unit: 'kg', reorder_level: 8, cost_per_unit: 650 },
        { item_name: 'Soft Drinks', category: 'Beverages', quantity: 60, unit: 'pcs', reorder_level: 15, cost_per_unit: 90 }
    ],
    KHI: [
        { item_name: 'Cheese', category: 'Dairy', quantity: 2, unit: 'kg', reorder_level: 5, cost_per_unit: 1800 },
        { item_name: 'Rice', category: 'Grains', quantity: 30, unit: 'kg', reorder_level: 10, cost_per_unit: 320 },
        { item_name: 'Beef', category: 'Meat', quantity: 18, unit: 'kg', reorder_level: 6, cost_per_unit: 1100 },
        { item_name: 'Milk', category: 'Dairy', quantity: 22, unit: 'litre', reorder_level: 8, cost_per_unit: 210 }
    ]
};

const ORDER_CUSTOMERS = {
    MAIN: [['F23-101', 'Ali Raza'], ['F23-102', 'Hira Malik'], ['F23-103', 'Omar Farooq']],
    LHR: [['LHR-201', 'Ahmed Khan'], ['LHR-202', 'Mahnoor Ali'], ['LHR-203', 'Saad Butt']],
    KHI: [['KHI-301', 'Zara Sheikh'], ['KHI-302', 'Danish Memon'], ['KHI-303', 'Iqra Yousuf']]
};
const ORDER_STATUS = ['Completed', 'Preparing', 'Pending'];

function daysAgo(days, hour) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    d.setHours(hour, 15, 0, 0);
    return d;
}

async function seed() {
    if (!process.env.MONGO_URI) {
        console.error('MONGO_URI is missing in Backend/.env');
        process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB Connected: ' + mongoose.connection.host + ' (database: ' + mongoose.connection.name + ')');
    const summary = [];

    // 1) Branches: find by code, then by name (name is unique), otherwise create
    const branchByCode = {};
    for (const b of BRANCHES) {
        let branch = await Branch.findOne({ code: b.code });
        let note = 'already exists';
        if (!branch) {
            branch = await Branch.findOne({ name: b.name });
            if (branch) note = 'already exists (matched by name)';
        }
        if (!branch) {
            branch = await Branch.create(b);
            note = 'created';
        }
        branchByCode[b.code] = branch;
        summary.push({ code: b.code, branch, note });
    }

    // 2) Test users for every role (skip if the email already exists)
    const userNotes = {};
    for (const u of USERS) {
        const exists = await User.findOne({ email: u.email });
        if (exists) {
            userNotes[u.email] = 'already exists';
            continue;
        }
        const doc = {
            fullname: u.fullname,
            email: u.email,
            phone: u.phone,
            password: await bcrypt.hash(u.password, 10),
            role: u.role
        };
        if (u.role !== 'super_admin') doc.branch_id = branchByCode[u.branch]._id;
        await User.create(doc);
        userNotes[u.email] = 'created';
    }

    // 3) Per-branch sample data (only when that branch has none yet)
    for (const s of summary) {
        const branch = s.branch;
        const code = s.code;
        const id = branch._id;

        if (await Menu.countDocuments({ branch_id: id }) === 0) {
            await Menu.insertMany(DEFAULT_MENU.map(m => ({ ...m, branch_id: id })));
            s.menu = 'created';
        } else s.menu = 'kept existing';

        if (await Employee.countDocuments({ branch_id: id }) === 0) {
            await Employee.insertMany(EMPLOYEES[code].map(e => ({ ...e, status: 'Active', branch_id: id })));
            s.employees = 'created ' + EMPLOYEES[code].length;
        } else s.employees = 'kept existing';

        if (await Inventory.countDocuments({ branch_id: id }) === 0) {
            await Inventory.insertMany(INVENTORY[code].map(i => ({ ...i, branch_id: id })));
            s.inventory = 'created ' + INVENTORY[code].length;
        } else s.inventory = 'kept existing';

        if (await Order.countDocuments({ branch_id: id }) === 0) {
            const menu = await Menu.find({ branch_id: id }).lean();
            const price = (name, fallback) => {
                const m = menu.find(x => x.name.toLowerCase() === name.toLowerCase());
                return m ? m.price : fallback;
            };
            const staff = await User.findOne({ branch_id: id, role: { $in: ['branch_manager', 'staff'] } }).lean();
            const baskets = [
                [['Biryani', 2, 200], ['Chai', 2, 50]],
                [['Sandwich', 1, 150], ['Fries', 1, 100], ['Ice Cream', 2, 50]],
                [['Samosa', 3, 50], ['Vegetable Roll', 2, 40], ['Chai', 1, 50]]
            ];
            const orders = baskets.map((basket, i) => {
                const items = basket.map(([item_name, quantity, fallback]) => ({ item_name, quantity, price: price(item_name, fallback) }));
                const when = daysAgo(i, 12 + i * 2);
                return {
                    branch_id: id,
                    placed_by: staff ? staff._id : undefined,
                    student_id: ORDER_CUSTOMERS[code][i][0],
                    student_name: ORDER_CUSTOMERS[code][i][1],
                    items,
                    total_amount: items.reduce((sum, it) => sum + it.quantity * it.price, 0),
                    status: ORDER_STATUS[i],
                    order_date: when,
                    createdAt: when,
                    updatedAt: when
                };
            });
            await Order.insertMany(orders);
            s.orders = 'created ' + orders.length;
        } else s.orders = 'kept existing';
    }

    // 4) One audit entry for the seed run (only the first time)
    if (!(await AuditLog.findOne({ action: 'DEMO_DATA_SEED' }))) {
        await AuditLog.create({
            user_email: 'system',
            role: 'system',
            action: 'DEMO_DATA_SEED',
            details: 'Demo data checked/created for Main Branch (Islamabad), Lahore Branch and Karachi Branch',
            ip: 'localhost',
            status: 'SUCCESS'
        });
    }

    // Summary
    console.log('\n=== Branches ===');
    for (const s of summary) {
        const id = s.branch._id;
        const [users, employees, inventory, orders, low] = await Promise.all([
            User.countDocuments({ branch_id: id }),
            Employee.countDocuments({ branch_id: id }),
            Inventory.countDocuments({ branch_id: id }),
            Order.countDocuments({ branch_id: id }),
            Inventory.countDocuments({ branch_id: id, $expr: { $lte: ['$quantity', '$reorder_level'] } })
        ]);
        console.log(`${s.branch.name} [${s.branch.code}] - ${s.branch.city} (${s.note})`);
        console.log(`   users: ${users}, employees: ${employees} (${s.employees}), stock items: ${inventory} (${s.inventory}, low stock: ${low}), orders: ${orders} (${s.orders}), menu: ${s.menu}`);
    }

    console.log('\n=== Test logins ===');
    console.log('Role              Branch  Email                              Password      Status');
    for (const u of USERS) {
        const branch = u.role === 'super_admin' ? '-' : u.branch;
        console.log(
            u.role.padEnd(17) + ' ' + branch.padEnd(7) + ' ' + u.email.padEnd(34) + ' ' + u.password.padEnd(13) + ' ' + userNotes[u.email]
        );
    }
    const admins = await User.find({ role: 'super_admin' }).select('email').lean();
    if (!admins.some(a => a.email === 'super.admin@gmail.com')) {
        console.log('\nNote: Super Admin accounts in this database: ' + admins.map(a => a.email).join(', '));
    }
    console.log('\nDone. Existing data was not changed or deleted.');
}

seed()
    .catch(err => {
        console.error('Seed failed: ' + err.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
