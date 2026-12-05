const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const Menu = require("./models/menu");
const User = require("./models/User"); 

const app = express();

// ================= MIDDLEWARES =================
app.use(express.json());
app.use(cors());


// ================= DATABASE CONNECTION =================
mongoose.connect('mongodb://127.0.0.1:27017/delicious_bites')
.then(() => console.log("🚀 MongoDB Connected Successfully"))
.catch((err) => console.log("❌ DB Error:", err));


// ================= HOME ROUTE =================
app.get("/", (req, res) => {
    res.send("🔥 Server is Running");
});


// ================= LOGIN API =================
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
            { id: user._id },
            'SUPER_SECRET_KEY',
            { expiresIn: '1h' }
        );

        res.json({
            message: "Login Successful",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email
            }
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});


// ================= MENU APIs =================

// Add Menu Item
app.post("/addmenu", async (req, res) => {
    try {
        const newMenu = new Menu({
            name: req.body.name,
            price: req.body.price,
            image: req.body.image
        });

        await newMenu.save();
        res.json({ message: "Menu Added Successfully" });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});


// Get All Menu Items
app.get("/menu", async (req, res) => {
    try {
        const data = await Menu.find();
        res.json(data);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});


// ================= SERVER START =================
app.listen(5000, () => {
    console.log("🔥 Server is live on port 5000");
});