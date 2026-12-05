require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');

(async () => {
    await mongoose.connect(process.env.MONGO_URI);
    const hashed = await bcrypt.hash(process.env.SUPERADMIN_PASSWORD, 10);
    const user = await User.findOneAndUpdate(
        { email: process.env.SUPERADMIN_EMAIL },
        { password: hashed, role: 'super_admin', $unset: { branch_id: 1 } },
        { new: true }
    );
    console.log(user ? ' Super Admin password reset' : ' User not found');
    await mongoose.disconnect();
})();