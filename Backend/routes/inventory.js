const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Inventory = require('../models/Inventory');
const Branch = require('../models/Branch');
const { protect, checkRole, branchScope } = require('../middleware/auth');
const { logAudit } = require('../middleware/auditLogger');

// Only logged-in super admin, branch managers and staff (customers have no inventory access)
router.use(protect, checkRole('super_admin', 'branch_manager', 'staff'));

// Low stock = quantity is at or below the reorder level
const LOW_STOCK = { $expr: { $lte: ['$quantity', '$reorder_level'] } };

// Decides which branch a new item belongs to:
// super admin picks branch_id (Main Branch by default), others always use their own branch
async function resolveBranch(req) {
    if (req.user.role !== 'super_admin') return req.user.branch_id;
    if (req.body.branch_id) return req.body.branch_id;
    const main = await Branch.findOne({ code: 'MAIN' });
    return main ? main._id : undefined;
}

// CREATE - add a stock item
router.post('/', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const branch_id = await resolveBranch(req);
        if (!branch_id) return res.status(400).json({ success: false, message: 'branch_id is required' });

        const branch = await Branch.findById(branch_id);
        if (!branch) return res.status(400).json({ success: false, message: 'Branch not found' });

        const { item_name, category, quantity, unit, reorder_level, cost_per_unit } = req.body;
        const item = await Inventory.create({
            item_name, category, quantity, unit, reorder_level, cost_per_unit, branch_id
        });

        await logAudit(req, { action: 'INVENTORY_CREATE', target: String(item._id), details: 'Added stock item ' + item.item_name, branch_id: item.branch_id });

        res.status(201).json({
            success: true,
            message: 'Stock item added',
            low_stock: item.quantity <= item.reorder_level,
            data: item
        });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'This item already exists in this branch' });
        }
        res.status(400).json({ success: false, message: err.message });
    }
});

// READ ALL - own branch for manager/staff, all branches (or ?branch_id=) for super admin
// Filters: ?low_stock=true, ?search=rice
router.get('/', async (req, res) => {
    try {
        const filter = { ...branchScope(req) };
        if (req.query.low_stock === 'true') Object.assign(filter, LOW_STOCK);
        if (req.query.search) {
            const safe = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.item_name = { $regex: safe, $options: 'i' };
        }

        const items = await Inventory.find(filter)
            .populate('branch_id', 'name code')
            .sort({ item_name: 1 });

        res.json({ success: true, count: items.length, data: items });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// LOW-STOCK ALERTS - items at or below their reorder level
router.get('/low-stock', async (req, res) => {
    try {
        const items = await Inventory.find({ ...branchScope(req), ...LOW_STOCK })
            .populate('branch_id', 'name code')
            .sort({ quantity: 1 });

        res.json({
            success: true,
            count: items.length,
            message: items.length ? `${items.length} item(s) are low on stock` : 'All items have enough stock',
            data: items
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// READ ONE
router.get('/:id', async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid item id' });
        }
        const item = await Inventory.findOne({ _id: req.params.id, ...branchScope(req) })
            .populate('branch_id', 'name code');
        if (!item) return res.status(404).json({ success: false, message: 'Stock item not found' });
        res.json({ success: true, data: item });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// UPDATE - full update of a stock item (branch can not be changed)
router.put('/:id', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const { item_name, category, quantity, unit, reorder_level, cost_per_unit } = req.body;
        const item = await Inventory.findOneAndUpdate(
            { _id: req.params.id, ...branchScope(req) },
            { item_name, category, quantity, unit, reorder_level, cost_per_unit },
            { new: true, runValidators: true }
        );
        if (!item) return res.status(404).json({ success: false, message: 'Stock item not found' });
        await logAudit(req, { action: 'INVENTORY_UPDATE', target: String(item._id), details: 'Updated stock item ' + item.item_name, branch_id: item.branch_id });
        res.json({
            success: true,
            message: 'Stock item updated',
            low_stock: item.quantity <= item.reorder_level,
            data: item
        });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'This item already exists in this branch' });
        }
        res.status(400).json({ success: false, message: err.message });
    }
});

// ADJUST QUANTITY - staff, managers, super admin can add stock (+) or use stock (-)
// body: { "change": -2 }  or set directly: { "quantity": 20 }
router.patch('/:id/quantity', async (req, res) => {
    try {
        const item = await Inventory.findOne({ _id: req.params.id, ...branchScope(req) });
        if (!item) return res.status(404).json({ success: false, message: 'Stock item not found' });

        if (req.body.quantity !== undefined) {
            item.quantity = Number(req.body.quantity);
        } else if (req.body.change !== undefined) {
            item.quantity = item.quantity + Number(req.body.change);
        } else {
            return res.status(400).json({ success: false, message: 'Send quantity or change' });
        }

        if (Number.isNaN(item.quantity) || item.quantity < 0) {
            return res.status(400).json({ success: false, message: 'Quantity can not be negative' });
        }

        await item.save();
        const low = item.quantity <= item.reorder_level;
        await logAudit(req, { action: 'INVENTORY_QUANTITY', target: String(item._id), details: item.item_name + ' quantity is now ' + item.quantity + (low ? ' (low stock)' : ''), branch_id: item.branch_id });
        res.json({
            success: true,
            message: low ? 'Quantity updated. Low stock alert!' : 'Quantity updated',
            low_stock: low,
            data: item
        });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// DELETE
router.delete('/:id', checkRole('super_admin', 'branch_manager'), async (req, res) => {
    try {
        const item = await Inventory.findOneAndDelete({ _id: req.params.id, ...branchScope(req) });
        if (!item) return res.status(404).json({ success: false, message: 'Stock item not found' });
        await logAudit(req, { action: 'INVENTORY_DELETE', target: String(item._id), details: 'Deleted stock item ' + item.item_name, branch_id: item.branch_id });
        res.json({ success: true, message: 'Stock item deleted' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
