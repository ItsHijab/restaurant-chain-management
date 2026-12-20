const express = require('express');
const router = express.Router();
const Branch = require('../models/Branch');
const User = require('../models/User');
const Order = require('../models/order');
const { protect, checkRole } = require('../middleware/auth');
const { logAudit } = require('../middleware/auditLogger');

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
        await logAudit(req, {
            action: 'BRANCH_CREATE',
            target: String(branch._id),
            details: `Added branch ${branch.name} (${branch.code}, ${branch.city})`,
            branch_id: branch._id
        });
        res.status(201).json({ success: true, data: branch });
    } catch (err) {
        await logAudit(req, { action: 'BRANCH_CREATE', details: 'Branch create failed: ' + err.message, status: 'FAILED' });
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
        if (!branch) {
            await logAudit(req, { action: 'BRANCH_UPDATE', target: req.params.id, details: 'Branch not found', status: 'FAILED' });
            return res.status(404).json({ success: false, message: 'Branch not found' });
        }
        const changed = Object.keys({ name, code, city, address, phone, status }).filter(k => req.body[k] !== undefined);
        await logAudit(req, {
            action: 'BRANCH_UPDATE',
            target: String(branch._id),
            details: `Updated branch ${branch.name} (${changed.join(', ') || 'no fields'}), status ${branch.status}`,
            branch_id: branch._id
        });
        res.json({ success: true, data: branch });
    } catch (err) {
        await logAudit(req, { action: 'BRANCH_UPDATE', target: req.params.id, details: 'Branch update failed: ' + err.message, status: 'FAILED' });
        res.status(400).json({ success: false, message: err.message });
    }
});

// Delete branch only if it has no users or orders (super admin only)
router.delete('/:id', protect, checkRole('super_admin'), async (req, res) => {
    try {
        const users = await User.countDocuments({ branch_id: req.params.id });
        const orders = await Order.countDocuments({ branch_id: req.params.id });
        if (users > 0 || orders > 0) {
            await logAudit(req, {
                action: 'BRANCH_DELETE',
                target: req.params.id,
                details: 'Branch delete refused: branch still has users or orders',
                status: 'BLOCKED',
                branch_id: req.params.id
            });
            return res.status(400).json({
                success: false,
                message: 'Branch has users or orders. Set its status to Inactive instead.'
            });
        }
        const branch = await Branch.findByIdAndDelete(req.params.id);
        if (!branch) {
            await logAudit(req, { action: 'BRANCH_DELETE', target: req.params.id, details: 'Branch not found', status: 'FAILED' });
            return res.status(404).json({ success: false, message: 'Branch not found' });
        }
        await logAudit(req, {
            action: 'BRANCH_DELETE',
            target: String(branch._id),
            details: `Deleted branch ${branch.name} (${branch.code})`,
            branch_id: branch._id
        });
        res.json({ success: true, message: 'Branch deleted' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;