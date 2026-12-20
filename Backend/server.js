require('dotenv').config();

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const connectDB = require('./config/db');
const Menu = require('./models/menu');
const User = require('./models/User');
const Branch = require('./models/Branch');
const Order = require('./models/order');
const orderRoutes = require('./routes/order');
const branchRoutes = require('./routes/branch');
const userRoutes = require('./routes/user');
const inventoryRoutes = require('./routes/inventory');
const reportRoutes = require('./routes/report');
const employeeRoutes = require('./routes/employee');
const auditRoutes = require('./routes/audit');
const backupRoutes = require('./routes/backup');
const morgan = require('morgan');
const logger = require('./config/logger');
const { logAudit } = require('./middleware/auditLogger');
const { scheduleDailyBackup } = require('./services/backupService');
const { protect, checkRole } = require('./middleware/auth');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { applySecurity, loginLimiter } = require('./middleware/security');
const {
    validate, loginRules, signupRules, userRules, branchRules, orderRules, inventoryRules
} = require('./middleware/validators');

if (!process.env.JWT_SECRET) {
    console.error(' JWT_SECRET is missing in .env');
    process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME = 15 * 60 * 1000; // 15 minutes

//  MIDDLEWARES
app.use(express.json({ limit: '10kb' }));
applySecurity(app);   // Helmet, CORS, mongoSanitize, xssSanitize (XSS), rate limit
app.use(morgan('combined', { stream: logger.stream }));   // HTTP request logging -> Winston

//  SEED DATA (main branch, old records, super admin, menu)
async function seedData() {
    let mainBranch = await Branch.findOne({ code: 'MAIN' });
    if (!mainBranch) {
        mainBranch = await Branch.create({
            name: 'Main Branch',
            code: 'MAIN',
            city: 'Islamabad',
            address: 'IIU Campus'
        });
        console.log(' Main Branch created');
    }

    // Old records without a branch go to Main Branch
    await User.updateMany({ role: { $exists: false } }, { role: 'customer' });
    await User.updateMany(
        { branch_id: { $exists: false }, role: { $ne: 'super_admin' } },
        { branch_id: mainBranch._id }
    );
    await Menu.updateMany({ branch_id: { $exists: false } }, { branch_id: mainBranch._id });
    await Order.updateMany({ branch_id: { $exists: false } }, { branch_id: mainBranch._id });

    // Super admin from .env (create, or promote the existing user with that email)
    const adminEmail = process.env.SUPERADMIN_EMAIL;
    const adminPassword = process.env.SUPERADMIN_PASSWORD;
    if (adminEmail && adminPassword) {
        const existing = await User.findOne({ email: adminEmail });
        if (!existing) {
            await User.create({
                fullname: 'Super Admin',
                email: adminEmail,
                phone: '0000000000',
                password: await bcrypt.hash(adminPassword, 10),
                role: 'super_admin'
            });
            console.log(' Super Admin created');
        } else if (existing.role !== 'super_admin') {
            await User.updateOne(
                { _id: existing._id },
                {
                    $set: { role: 'super_admin', password: await bcrypt.hash(adminPassword, 10) },
                    $unset: { branch_id: '' }
                }
            );
            console.log(' Existing user promoted to Super Admin');
        }
    }

    // Default menu for Main Branch
    const count = await Menu.countDocuments();
    if (count === 0) {
        const b = mainBranch._id;
        await Menu.insertMany([
            { name: "Biryani", price: 200, image: "biryani.jpg", branch_id: b },
            { name: "Chai", price: 50, image: "tes.jpg", branch_id: b },
            { name: "Ice Cream", price: 50, image: "icecream.jpg", branch_id: b },
            { name: "Macaronis", price: 150, image: "macroni.jpg", branch_id: b },
            { name: "Spaghettis", price: 150, image: "spegattis.jpg", branch_id: b },
            { name: "Sandwich", price: 150, image: "sandwich.jpg", branch_id: b },
            { name: "Samosa", price: 50, image: "samosa.jpg", branch_id: b },
            { name: "Vegetable Roll", price: 40, image: "roll.jpg", branch_id: b },
            { name: "Fries", price: 100, image: "fries.jpg", branch_id: b }
        ]);
        console.log(" Menu Seeded Successfully");
    }
}

// HOME ROUTE
app.get("/", (req, res) => {
    res.send(" Server is Running");
});

//  LOGIN API (rate limited + validated + account lock after 5 wrong tries)
app.post('/api/auth/login', loginLimiter, loginRules, validate, async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) {
            await logAudit(req, { action: 'LOGIN_FAILED', details: 'Unknown email: ' + email, status: 'FAILED', user: { email } });
            return res.status(400).json({ message: "Invalid email or password" });
        }

        // Account locked?
        if (user.lockUntil && user.lockUntil > Date.now()) {
            const mins = Math.ceil((user.lockUntil - Date.now()) / 60000);
            await logAudit(req, { action: 'LOGIN_BLOCKED', details: 'Login attempt while account is locked', status: 'BLOCKED', user });
            return res.status(423).json({ message: `Account locked. Try again in ${mins} minute(s)` });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            const attempts = (user.loginAttempts || 0) + 1;

            if (attempts >= MAX_LOGIN_ATTEMPTS) {
                await User.updateOne(
                    { _id: user._id },
                    { $set: { loginAttempts: 0, lockUntil: new Date(Date.now() + LOCK_TIME) } }
                );
                await logAudit(req, { action: 'ACCOUNT_LOCKED', details: 'Account locked for 15 minutes after ' + MAX_LOGIN_ATTEMPTS + ' failed attempts', status: 'BLOCKED', user });
                return res.status(423).json({ message: "Too many failed attempts. Account locked for 15 minutes" });
            }

            await User.updateOne({ _id: user._id }, { $set: { loginAttempts: attempts } });
            await logAudit(req, { action: 'LOGIN_FAILED', details: 'Wrong password (attempt ' + attempts + ' of ' + MAX_LOGIN_ATTEMPTS + ')', status: 'FAILED', user });
            return res.status(400).json({
                message: `Invalid email or password (${MAX_LOGIN_ATTEMPTS - attempts} attempt(s) left)`
            });
        }

        // Correct password: reset counter
        if (user.loginAttempts > 0 || user.lockUntil) {
            await User.updateOne({ _id: user._id }, { $set: { loginAttempts: 0 }, $unset: { lockUntil: '' } });
        }

        const token = jwt.sign(
            { id: user._id, role: user.role, branch_id: user.branch_id },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        await logAudit(req, { action: 'LOGIN_SUCCESS', details: 'User logged in', user });

        res.json({
            success: true,
            message: "Login Successful",
            token,
            user: {
                id: user._id,
                fullname: user.fullname,
                email: user.email,
                role: user.role,
                branch_id: user.branch_id
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// SIGNUP API (always creates a customer, validated)
app.post("/signup", signupRules, validate, async (req, res) => {
    try {
        const { fullname, email, phone, password, branch_id } = req.body;

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            await logAudit(req, { action: 'REGISTER', details: 'Signup failed: email already exists (' + email + ')', status: 'FAILED', user: { email } });
            return res.send("User Already Exists");
        }

        let branch = branch_id ? await Branch.findOne({ _id: branch_id, status: 'Active' }) : null;
        if (!branch) branch = await Branch.findOne({ code: 'MAIN' });

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = new User({
            fullname,
            email,
            phone,
            password: hashedPassword,
            role: 'customer',
            branch_id: branch._id
        });

        await newUser.save();
        await logAudit(req, { action: 'REGISTER', target: String(newUser._id), details: 'New customer registered', user: newUser });
        res.send("Signup Successful");
    } catch (error) {
        console.log(error);
        res.send("Error");
    }
});

//  MENU APIs

// Add menu item (manager adds to own branch, super admin picks branch)
app.post("/addmenu", protect, checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const branch_id = req.user.role === 'super_admin' ? req.body.branch_id : req.user.branch_id;
        if (!branch_id) {
            return res.status(400).json({ message: "branch_id is required" });
        }

        const newMenu = new Menu({
            name: req.body.name,
            price: req.body.price,
            image: req.body.image,
            branch_id
        });

        await newMenu.save();
        res.json({ message: "Menu Added Successfully" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Get menu (all, or one branch with ?branch_id=)
app.get("/menu", async (req, res) => {
    try {
        const filter = req.query.branch_id ? { branch_id: req.query.branch_id } : {};
        const data = await Menu.find(filter);
        res.json(data);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

//  INPUT VALIDATION (runs before the routers)
app.post('/api/branches', branchRules, validate);
app.post('/api/users', userRules, validate);
app.post('/api/orders', orderRules, validate);
app.post('/api/inventory', inventoryRules, validate);
app.put('/api/inventory/:id', inventoryRules, validate);

//  API ROUTES
app.use('/api/orders', orderRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/users', userRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/backup', backupRoutes);

//  FRONTEND ROUTES
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'views/dashboard.html'));
});

app.use(notFound);
app.use(errorHandler);

//  SERVER START (after DB connects)
connectDB().then(async () => {
    await seedData();
    scheduleDailyBackup();
    app.listen(PORT, () => {
        console.log(` Server is live on port ${PORT}`);
        logger.info('Server started on port ' + PORT);
    });
});