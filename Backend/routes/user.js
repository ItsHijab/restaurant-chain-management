const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const User = require('../models/User');
const Branch = require('../models/Branch');
const { protect, checkRole, branchScope } = require('../middleware/auth');
const { logAudit } = require('../middleware/auditLogger');

router.use(protect);

// Super admin adds managers/staff to any branch; branch manager adds staff to own branch
router.post('/', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const { fullname, email, phone, password, role } = req.body;
        let branch_id = req.body.branch_id;

        if (req.user.role === 'branch_manager') {
            if (role !== 'staff') {
                await logAudit(req, { action: 'USER_CREATE', details: `Refused: branch managers can only add staff (tried role ${role})`, status: 'BLOCKED' });
                return res.status(403).json({ success: false, message: 'Branch managers can only add staff' });
            }
            branch_id = req.user.branch_id;
        } else if (!['branch_manager', 'staff'].includes(role)) {
            return res.status(400).json({ success: false, message: 'Role must be branch_manager or staff' });
        }

        const branch = await Branch.findById(branch_id);
        if (!branch) return res.status(400).json({ success: false, message: 'Branch not found' });

        const exists = await User.findOne({ email });
        if (exists) {
            await logAudit(req, { action: 'USER_CREATE', details: 'User create failed: email already exists (' + email + ')', status: 'FAILED', branch_id });
            return res.status(400).json({ success: false, message: 'Email already exists' });
        }

        const user = await User.create({
            fullname,
            email,
            phone,
            password: await bcrypt.hash(password, 10),
            role,
            branch_id
        });

        await logAudit(req, {
            action: 'USER_CREATE',
            target: String(user._id),
            details: `Added user ${user.email} (${user.role}) to branch ${branch.name} (${branch.code})`,
            branch_id: user.branch_id
        });

        res.status(201).json({
            success: true,
            data: { id: user._id, fullname: user.fullname, email: user.email, role: user.role, branch_id: user.branch_id }
        });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// List users (super admin: all, manager: own branch)
router.get('/', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const users = await User.find(branchScope(req))
            .select('-password')
            .populate('branch_id', 'name code');
        res.json({ success: true, count: users.length, data: users });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;