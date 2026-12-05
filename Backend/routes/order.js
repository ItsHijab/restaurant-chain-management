const express = require('express');
const router = express.Router();
const Order = require('../models/Order');

// ➕ CREATE - Naya order banao
router.post('/', async (req, res) => {
    try {
        const order = new Order(req.body);
        const saved = await order.save();
        res.status(201).json({ success: true, data: saved });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// 📃 READ ALL - Sab orders dekho table ban raha
router.get('/', async (req, res) => {
    try {
        const { status } = req.query;
        const filter = status ? { status } : {};
        const orders = await Order.find(filter).sort({ order_date: -1 });
        res.json({ success: true, count: orders.length, data: orders });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

//  READ ONE - Ek order dekho soecific id sy search(params)
router.get('/:id', async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ success: false, message: 'No order found' });
        res.json({ success: true, data: order });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// UPDATE - Order update karo admin dashboard
router.put('/:id', async (req, res) => {
    try {
        const order = await Order.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true, runValidators: true }
        );
        if (!order) return res.status(404).json({ success: false, message: 'No Order Found' });
        res.json({ success: true, message: 'Order updated', data: order });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// STATUS UPDATE - Order status update karo (dashboard table)
router.patch('/:id/status', async (req, res) => {    try {
        const { status } = req.body;
        const validStatuses = ['Pending', 'Preparing', 'Ready', 'Completed'];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Valid statuses: ${validStatuses.join(', ')}`
            });
        }

        const order = await Order.findByIdAndUpdate(
            req.params.id,
            { status },
            { new: true }
        );

        if (!order) return res.status(404).json({ success: false, message: 'No Order Found' });
        res.json({ success: true, message: `Status "${status}" Done`, data: order });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// DELETE - Order delete karo
router.delete('/:id', async (req, res) => {
    try {
        const order = await Order.findByIdAndDelete(req.params.id);
        if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
        res.json({ success: true, message: 'Order deleted SuccessFully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;