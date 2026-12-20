const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Employee = require('../models/Employee');
const Branch = require('../models/Branch');
const { protect, checkRole, branchScope } = require('../middleware/auth');
const { logAudit } = require('../middleware/auditLogger');
const { validate, employeeRules, employeeUpdateRules, employeeQueryRules } = require('../middleware/validators');

// Employees: super admin and branch managers manage, staff can only view their own branch
router.use(protect, checkRole('super_admin', 'branch_manager', 'staff'));

const FIELDS = ['name', 'email', 'phone', 'role', 'salary', 'shift', 'status'];

// Super admin picks branch_id (Main Branch by default), others always use their own branch
async function resolveBranch(req) {
    if (req.user.role !== 'super_admin') return req.user.branch_id;
    if (req.body.branch_id) return req.body.branch_id;
    const main = await Branch.findOne({ code: 'MAIN' });
    return main ? main._id : undefined;
}

function pickFields(body) {
    const data = {};
    for (const f of FIELDS) if (body[f] !== undefined) data[f] = body[f];
    return data;
}

// READ ALL - own branch for manager/staff, all branches (or ?branch_id=) for super admin
// Filters: ?shift=Morning, ?role=Chef, ?status=Active, ?search=ali
router.get('/', employeeQueryRules, validate, async (req, res) => {
    try {
        const filter = { ...branchScope(req) };
        if (req.query.shift) filter.shift = req.query.shift;
        if (req.query.role) filter.role = req.query.role;
        if (req.query.status) filter.status = req.query.status;
        if (req.query.search) {
            const safe = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.name = { $regex: safe, $options: 'i' };
        }

        const employees = await Employee.find(filter)
            .populate('branch_id', 'name code')
            .sort({ name: 1 });

        res.json({ success: true, count: employees.length, data: employees });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// CREATE
router.post('/', checkRole('super_admin', 'branch_manager'), employeeRules, validate, async (req, res) => {
    try {
        const branch_id = await resolveBranch(req);
        if (!branch_id) return res.status(400).json({ success: false, message: 'branch_id is required' });

        const branch = await Branch.findById(branch_id);
        if (!branch) return res.status(400).json({ success: false, message: 'Branch not found' });

        const employee = await Employee.create({ ...pickFields(req.body), branch_id });

        await logAudit(req, {
            action: 'EMPLOYEE_CREATE',
            target: String(employee._id),
            details: `Added employee ${employee.name} (${employee.role}, ${employee.shift} shift)`,
            branch_id: employee.branch_id
        });

        res.status(201).json({ success: true, message: 'Employee added', data: employee });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// UPDATE - salary, shift, role, status etc. (only super admin can move an employee to another branch)
router.put('/:id', checkRole('super_admin', 'branch_manager'), employeeUpdateRules, validate, async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid employee id' });
        }

        const update = pickFields(req.body);
        if (req.user.role === 'super_admin' && req.body.branch_id) {
            const branch = await Branch.findById(req.body.branch_id);
            if (!branch) return res.status(400).json({ success: false, message: 'Branch not found' });
            update.branch_id = req.body.branch_id;
        }

        const employee = await Employee.findOneAndUpdate(
            { _id: req.params.id, ...branchScope({ ...req, query: {} }) },
            update,
            { new: true, runValidators: true }
        );
        if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });

        await logAudit(req, {
            action: 'EMPLOYEE_UPDATE',
            target: String(employee._id),
            details: `Updated employee ${employee.name} (${Object.keys(update).join(', ')})`,
            branch_id: employee.branch_id
        });

        res.json({ success: true, message: 'Employee updated', data: employee });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// DELETE
router.delete('/:id', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid employee id' });
        }
        const employee = await Employee.findOneAndDelete({ _id: req.params.id, ...branchScope({ ...req, query: {} }) });
        if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });

        await logAudit(req, {
            action: 'EMPLOYEE_DELETE',
            target: String(employee._id),
            details: `Deleted employee ${employee.name}`,
            branch_id: employee.branch_id
        });

        res.json({ success: true, message: 'Employee deleted' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
