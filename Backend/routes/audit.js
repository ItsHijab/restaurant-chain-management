const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const AuditLog = require('../models/AuditLog');
const { protect, checkRole, branchScope } = require('../middleware/auth');

// Audit logs: super admin sees all branches, branch manager sees own branch only
router.use(protect, checkRole('super_admin', 'branch_manager'));

// GET /api/audit-logs?branch_id=&action=&role=&status=&limit=
router.get('/', async (req, res) => {
    try {
        const filter = { ...branchScope(req) };
        if (filter.branch_id && !mongoose.isValidObjectId(filter.branch_id)) {
            return res.status(400).json({ success: false, message: 'Invalid branch_id' });
        }

        if (req.query.action) {
            const safe = String(req.query.action).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.action = { $regex: safe, $options: 'i' };
        }
        if (req.query.role) filter.role = String(req.query.role);
        if (req.query.status) {
            const status = String(req.query.status).toUpperCase();
            if (!['SUCCESS', 'FAILED', 'BLOCKED'].includes(status)) {
                return res.status(400).json({ success: false, message: 'status must be SUCCESS, FAILED or BLOCKED' });
            }
            filter.status = status;
        }

        let limit = parseInt(req.query.limit, 10);
        if (isNaN(limit) || limit < 1) limit = 100;
        limit = Math.min(limit, 500);

        const logs = await AuditLog.find(filter)
            .populate('branch_id', 'name code')
            .sort({ createdAt: -1 })
            .limit(limit);

        const actions = await AuditLog.distinct('action', branchScope(req));

        res.json({ success: true, count: logs.length, actions: actions.sort(), data: logs });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
