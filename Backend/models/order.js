// models/Order.js
const mongoose = require('mongoose');

const OrderSchema = new mongoose.Schema({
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
            item_name: {
                type: String,
                required: [true, 'Item name is mandatory'],
                trim: true
            },
            quantity: {
                type: Number,
                required: [true, 'Quantity is mandatory'],
                min: [1, 'Quantity should be at least one']
            },
            price: {
                type: Number,
                required: [true, 'Price is must'],
                min: [0, 'Price can not be negative']
            }
        }
    ],
    total_amount: {
        type: Number,
        required: [true, 'Total amount zaroori hai'],
        min: [0, 'Total amount negative nahi ho sakta']
    },
    status: {
        type: String,
        enum: ['Pending', 'Preparing', 'Ready', 'Completed'],
        default: 'Pending'
    },
    order_date: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true  // createdAt aur updatedAt auto add hoga
});

module.exports = mongoose.model('Order', OrderSchema);