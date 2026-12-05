const express = require('express');
const router = express.Router();
const Branch = require('../models/Branch');
const User = require('../models/User');
const Order = require('../models/order');
const { protect, checkRole } = require('../middleware/auth');

// Public list of active branches (for signup / menu dropdown)
router.get('/list', async (req, res) => {
    try {
        const branches = await Branch.find({ status: 'Active' }).select('name code city');
        res.json({ success: true, data: branches });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Super admin sees all branches, others see their own
router.get('/', protect, async (req, res) => {
    try {
        const filter = req.user.role === 'super_admin' ? {} : { _id: req.user.branch_id };
        const branches = await Branch.find(filter).sort({ createdAt: -1 });
        res.json({ success: true, count: branches.length, data: branches });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Create branch (super admin only)
router.post('/', protect, checkRole('super_admin'), async (req, res) => {
    try {
        const { name, code, city, address, phone } = req.body;
        const branch = await Branch.create({ name, code, city, address, phone });
        res.status(201).json({ success: true, data: branch });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// Update branch (super admin only)
router.put('/:id', protect, checkRole('super_admin'), async (req, res) => {
    try {
        const { name, code, city, address, phone, status } = req.body;
        const branch = await Branch.findByIdAndUpdate(
            req.params.id,
            { name, code, city, address, phone, status },
            { new: true, runValidators: true }
        );
        if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
        res.json({ success: true, data: branch });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// Delete branch only if it has no users or orders (super admin only)
router.delete('/:id', protect, checkRole('super_admin'), async (req, res) => {
    try {
        const users = await User.countDocuments({ branch_id: req.params.id });
        const orders = await Order.countDocuments({ branch_id: req.params.id });
        if (users > 0 || orders > 0) {
            return res.status(400).json({
                success: false,
                message: 'Branch has users or orders. Set its status to Inactive instead.'
            });
        }
        const branch = await Branch.findByIdAndDelete(req.params.id);
        if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
        res.json({ success: true, message: 'Branch deleted' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;