const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');

const Menu = require("./models/menu");
const User = require("./models/User");
const orderRoutes = require('./routes/order');

const app = express();


//  MIDDLEWARES 
app.use(express.json());
app.use(cors());

async function seedMenu() {

const count = await Menu.countDocuments();

if (count === 0) {

    await Menu.insertMany([

        { name: "Biryani", price: 200, image: "biryani.jpg" },

        { name: "Chai", price: 50, image: "tes.jpg" },

        { name: "Ice Cream", price: 50, image: "icecream.jpg" },

        { name: "Macaronis", price: 150, image: "macroni.jpg" },

        { name: "Spaghettis", price: 150, image: "spegattis.jpg" },

        { name: "Sandwich", price: 150, image: "sandwich.jpg" },

        { name: "Samosa", price: 50, image: "samosa.jpg" },

        { name: "Vegetable Roll", price: 40, image: "roll.jpg" },

        { name: "Fries", price: 100, image: "fries.jpg" }

    ]);

    console.log(" Menu Seeded Successfully");
}


}


//  DATABASE CONNECTION 
mongoose.connect('mongodb://127.0.0.1:27017/delicious_bites')
.then(async () => {


console.log(" MongoDB Connected Successfully");

await seedMenu();


})
.catch((err) => console.log(" DB Error:", err));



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
            return res.status(400).json({
                message: "Email not found"
            });
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(400).json({
                message: "Wrong Password"
            });
        }

        const token = jwt.sign(
            { id: user._id },
            'SUPER_SECRET_KEY',
            { expiresIn: '1h' }
        );

      res.json({
    success:true,
    message:"Login Successful",
    token,
    user:{
        id:user._id,
        fullname:user.fullname,
        email:user.email
    }
});

    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});
// SIGNUP API
app.post("/signup", async(req,res)=>{

    try{

        const { fullname, email, phone, password } = req.body;

        // check existing user
        const existingUser = await User.findOne({ email });

        if(existingUser){
            return res.send("User Already Exists");
        }

        // hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // create new user
        const newUser = new User({
            fullname,
            email,
            phone,
            password: hashedPassword
        });

        await newUser.save();

        res.send("Signup Successful");

    }

    catch(error){

        console.log(error);
        res.send("Error");

    }

});

//  MENU APIs 

// Add Menu Item in cart
app.post("/addmenu", async (req, res) => {

    try {

        const newMenu = new Menu({
            name: req.body.name,
            price: req.body.price,
            image: req.body.image
        });

        await newMenu.save();

        res.json({
            message: "Menu Added Successfully"
        });

    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});


// Get All Menu Items
app.get("/menu", async (req, res) => {

    try {

        const data = await Menu.find();

        res.json(data);

    } catch (error) {

        res.status(500).json({
            message: error.message
        });

    }

});


//  ORDER ROUTES 
app.use('/api/orders', orderRoutes);


//  FRONTEND ROUTES 
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'views/dashboard.html'));
});
const { errorHandler, notFound } = require('./middleware/errorHandler');

app.use(notFound);
app.use(errorHandler);

//  SERVER START 
app.listen(5000, () => {
    console.log(" Server is live on port 5000");
});