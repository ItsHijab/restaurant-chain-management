const mongoose = require('mongoose');

const OrderSchema = new mongoose.Schema({
    branch_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
        required: [true, 'Branch is mandatory']
    },
    placed_by: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    student_id: {
        type: String,
        required: [true, 'Student ID is mandatory'],
        trim: true
    },
    student_name: {
        type: String,
        required: [true, 'Student name mandatory'],
        trim: true
    },
    items: [
        {
            item_name: { type: String, required: [true, 'Item name is mandatory'], trim: true },
            quantity: { type: Number, required: [true, 'Quantity is mandatory'], min: [1, 'Quantity should be at least one'] },
            price: { type: Number, required: [true, 'Price is must'], min: [0, 'Price can not be negative'] }
        }
    ],
    total_amount: {
        type: Number,
        required: [true, 'Total amount is mandatory'],
        min: [0, 'Total amount can not be negative']
    },
    status: {
        type: String,
        enum: ['Pending', 'Preparing', 'Ready', 'Completed'],
        default: 'Pending'
    },
    order_date: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('Order', OrderSchema);