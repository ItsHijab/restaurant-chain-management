require('dotenv').config();

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');

const connectDB = require('./config/db');
const Menu = require('./models/menu');
const User = require('./models/User');
const Branch = require('./models/Branch');
const Order = require('./models/order');
const orderRoutes = require('./routes/order');
const branchRoutes = require('./routes/branch');
const userRoutes = require('./routes/user');
const { protect, checkRole } = require('./middleware/auth');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 5000;

//  MIDDLEWARES
app.use(express.json());
app.use(cors());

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

        // Super admin from .env (promotes the account if the email already exists)
    const adminExists = await User.findOne({ role: 'super_admin' });
    if (!adminExists && process.env.SUPERADMIN_EMAIL && process.env.SUPERADMIN_PASSWORD) {
        const hashed = await bcrypt.hash(process.env.SUPERADMIN_PASSWORD, 10);
        const existing = await User.findOne({ email: process.env.SUPERADMIN_EMAIL });

        if (existing) {
            existing.role = 'super_admin';
            existing.branch_id = undefined;
            existing.password = hashed;
            await existing.save();
            console.log(' Existing user promoted to Super Admin');
        } else {
            await User.create({
                fullname: 'Super Admin',
                email: process.env.SUPERADMIN_EMAIL,
                phone: '0000000000',
                password: hashed,
                role: 'super_admin'
            });
            console.log(' Super Admin created');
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

//  LOGIN API
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: "Email not found" });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Wrong Password" });
        }

        const token = jwt.sign(
            { id: user._id, role: user.role, branch_id: user.branch_id },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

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

// SIGNUP API (always creates a customer)
app.post("/signup", async (req, res) => {
    try {
        const { fullname, email, phone, password, branch_id } = req.body;

        const existingUser = await User.findOne({ email });
        if (existingUser) {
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

//  API ROUTES
app.use('/api/orders', orderRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/users', userRoutes);

//  FRONTEND ROUTES
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'views/dashboard.html'));
});

app.use(notFound);
app.use(errorHandler);

//  SERVER START (after DB connects)
connectDB().then(async () => {
    await seedData();
    app.listen(PORT, () => {
        console.log(` Server is live on port ${PORT}`);
    });
});