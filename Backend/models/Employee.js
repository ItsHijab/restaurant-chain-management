const mongoose = require('mongoose');

// Employee record of one branch (salary, role and shift)
const employeeSchema = new mongoose.Schema({
    name: { type: String, required: [true, 'Employee name is required'], trim: true },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        match: [/^\S+@\S+\.\S+$/, 'Valid email is required']
    },
    phone: { type: String, trim: true },
    role: {
        type: String,
        enum: ['Manager', 'Chef', 'Cashier', 'Waiter', 'Delivery', 'Staff'],
        default: 'Staff'
    },
    salary: { type: Number, min: [0, 'Salary can not be negative'], default: 0 },
    shift: { type: String, enum: ['Morning', 'Evening', 'Night'], default: 'Morning' },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    branch_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
        required: [true, 'Branch is mandatory']
    }
}, { timestamps: true });

employeeSchema.index({ branch_id: 1, name: 1 });

module.exports = mongoose.model('Employee', employeeSchema);
