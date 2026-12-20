const express = require('express');
const router = express.Router();
const Order = require('../models/order');
const Branch = require('../models/Branch');
const { protect, checkRole, branchScope } = require('../middleware/auth');
const { logAudit } = require('../middleware/auditLogger');

router.use(protect);

// Scope: branch for everyone, plus own orders only for customers
const scopeFor = (req) => {
    const scope = branchScope(req);
    if (req.user.role === 'customer') scope.placed_by = req.user.id;
    return scope;
};

// CREATE - order goes to the user's own branch
// (super admin has no branch: uses body branch_id, or Main Branch by default)
router.post('/', async (req, res) => {
    try {
        let branch_id = req.user.branch_id;

        if (req.user.role === 'super_admin') {
            branch_id = req.body.branch_id;
            if (!branch_id) {
                const main = await Branch.findOne({ code: 'MAIN' });
                branch_id = main ? main._id : undefined;
            }
        }

        const { student_id, student_name, items, total_amount } = req.body;

        const order = new Order({
            branch_id,
            placed_by: req.user.id,
            student_id,
            student_name,
            items,
            total_amount
        });
        const saved = await order.save();
        await logAudit(req, { action: 'ORDER_CREATE', target: String(saved._id), details: 'Order placed by ' + saved.student_name + ' (' + saved.items.length + ' item(s), Rs. ' + saved.total_amount + ')', branch_id: saved.branch_id });
        res.status(201).json({ success: true, data: saved });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// READ ALL - staff/manager see own branch, super admin sees all
router.get('/', async (req, res) => {
    try {
        const filter = scopeFor(req);
        if (req.query.status) filter.status = req.query.status;
        const orders = await Order.find(filter)
            .populate('branch_id', 'name code')
            .sort({ order_date: -1 });
        res.json({ success: true, count: orders.length, data: orders });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// READ ONE
router.get('/:id', async (req, res) => {
    try {
        const order = await Order.findOne({ _id: req.params.id, ...scopeFor(req) })
            .populate('branch_id', 'name code');
        if (!order) return res.status(404).json({ success: false, message: 'No order found' });
        res.json({ success: true, data: order });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// UPDATE - managers and super admin (branch can't be changed)
router.put('/:id', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const { student_id, student_name, items, total_amount, status } = req.body;
        const order = await Order.findOneAndUpdate(
            { _id: req.params.id, ...branchScope(req) },
            { student_id, student_name, items, total_amount, status },
            { new: true, runValidators: true }
        );
        if (!order) return res.status(404).json({ success: false, message: 'No Order Found' });
        res.json({ success: true, message: 'Order updated', data: order });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// STATUS UPDATE - staff, managers, super admin
router.patch('/:id/status', checkRole('super_admin', 'branch_manager', 'staff'), async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['Pending', 'Preparing', 'Ready', 'Completed'];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Valid statuses: ${validStatuses.join(', ')}`
            });
        }

        const order = await Order.findOneAndUpdate(
            { _id: req.params.id, ...branchScope(req) },
            { status },
            { new: true }
        );

        if (!order) return res.status(404).json({ success: false, message: 'No Order Found' });
        await logAudit(req, { action: 'ORDER_STATUS', target: String(order._id), details: 'Order status changed to ' + status, branch_id: order.branch_id });
        res.json({ success: true, message: `Status "${status}" Done`, data: order });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// DELETE - managers and super admin
router.delete('/:id', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const order = await Order.findOneAndDelete({ _id: req.params.id, ...branchScope(req) });
        if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
        res.json({ success: true, message: 'Order deleted SuccessFully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;