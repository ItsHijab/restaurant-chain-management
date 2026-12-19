const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/order');
const { Parser } = require('json2csv');
const { protect, checkRole, branchScope } = require('../middleware/auth');

// Reports are for super admin and branch managers only
router.use(protect, checkRole('super_admin', 'branch_manager'));

const TIMEZONE = 'Asia/Karachi';

// Builds the $match stage: branch scope (RBAC) + optional ?branch_id, ?from, ?to
function buildMatch(req) {
    const match = {};
    const scope = branchScope(req); // super admin: {} or ?branch_id, others: own branch

    if (scope.branch_id) {
        if (!mongoose.isValidObjectId(scope.branch_id)) {
            const err = new Error('Invalid branch_id');
            err.status = 400;
            throw err;
        }
        match.branch_id = new mongoose.Types.ObjectId(scope.branch_id);
    }

    const { from, to } = req.query;
    if (from || to) {
        match.order_date = {};
        if (from) {
            const d = new Date(`${from}T00:00:00+05:00`);
            if (isNaN(d)) { const e = new Error('Invalid from date (use YYYY-MM-DD)'); e.status = 400; throw e; }
            match.order_date.$gte = d;
        }
        if (to) {
            const d = new Date(`${to}T23:59:59.999+05:00`);
            if (isNaN(d)) { const e = new Error('Invalid to date (use YYYY-MM-DD)'); e.status = 400; throw e; }
            match.order_date.$lte = d;
        }
    }
    return match;
}

// ---- Aggregation pipelines ----
async function salesPerBranch(match) {
    return Order.aggregate([
        { $match: match },
        {
            $group: {
                _id: '$branch_id',
                total_orders: { $sum: 1 },
                total_revenue: { $sum: '$total_amount' }
            }
        },
        { $lookup: { from: 'branches', localField: '_id', foreignField: '_id', as: 'branch' } },
        { $unwind: { path: '$branch', preserveNullAndEmptyArrays: true } },
        {
            $project: {
                _id: 0,
                branch_id: '$_id',
                branch_name: { $ifNull: ['$branch.name', 'Unknown'] },
                branch_code: { $ifNull: ['$branch.code', '-'] },
                total_orders: 1,
                total_revenue: { $round: ['$total_revenue', 2] }
            }
        },
        { $sort: { total_revenue: -1 } }
    ]);
}

async function revenueByPeriod(match, format) {
    return Order.aggregate([
        { $match: match },
        {
            $group: {
                _id: { $dateToString: { format, date: '$order_date', timezone: TIMEZONE } },
                total_orders: { $sum: 1 },
                total_revenue: { $sum: '$total_amount' }
            }
        },
        {
            $project: {
                _id: 0,
                period: '$_id',
                total_orders: 1,
                total_revenue: { $round: ['$total_revenue', 2] }
            }
        },
        { $sort: { period: 1 } }
    ]);
}

async function summary(match) {
    const result = await Order.aggregate([
        { $match: match },
        {
            $group: {
                _id: null,
                total_orders: { $sum: 1 },
                total_revenue: { $sum: '$total_amount' }
            }
        }
    ]);
    const s = result[0] || { total_orders: 0, total_revenue: 0 };
    return {
        total_orders: s.total_orders,
        total_revenue: Math.round(s.total_revenue * 100) / 100,
        average_order: s.total_orders ? Math.round((s.total_revenue / s.total_orders) * 100) / 100 : 0
    };
}

const REPORTS = {
    branch: { run: salesPerBranch, file: 'sales-per-branch', fields: [
        { label: 'Branch', value: 'branch_name' },
        { label: 'Code', value: 'branch_code' },
        { label: 'Total Orders', value: 'total_orders' },
        { label: 'Total Revenue (Rs.)', value: 'total_revenue' }
    ] },
    daily: { run: (m) => revenueByPeriod(m, '%Y-%m-%d'), file: 'daily-revenue', fields: [
        { label: 'Date', value: 'period' },
        { label: 'Total Orders', value: 'total_orders' },
        { label: 'Revenue (Rs.)', value: 'total_revenue' }
    ] },
    monthly: { run: (m) => revenueByPeriod(m, '%Y-%m'), file: 'monthly-revenue', fields: [
        { label: 'Month', value: 'period' },
        { label: 'Total Orders', value: 'total_orders' },
        { label: 'Revenue (Rs.)', value: 'total_revenue' }
    ] }
};

function sendError(res, err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
}

// SALES PER BRANCH
router.get('/sales-by-branch', async (req, res) => {
    try {
        const data = await salesPerBranch(buildMatch(req));
        res.json({ success: true, count: data.length, data });
    } catch (err) { sendError(res, err); }
});

// DAILY REVENUE
router.get('/daily-revenue', async (req, res) => {
    try {
        const data = await REPORTS.daily.run(buildMatch(req));
        res.json({ success: true, count: data.length, data });
    } catch (err) { sendError(res, err); }
});

// MONTHLY REVENUE
router.get('/monthly-revenue', async (req, res) => {
    try {
        const data = await REPORTS.monthly.run(buildMatch(req));
        res.json({ success: true, count: data.length, data });
    } catch (err) { sendError(res, err); }
});

// ALL REPORTS IN ONE CALL (used by the reports page)
router.get('/sales', async (req, res) => {
    try {
        const match = buildMatch(req);
        const [byBranch, daily, monthly, totals] = await Promise.all([
            salesPerBranch(match),
            REPORTS.daily.run(match),
            REPORTS.monthly.run(match),
            summary(match)
        ]);
        res.json({ success: true, summary: totals, sales_by_branch: byBranch, daily_revenue: daily, monthly_revenue: monthly });
    } catch (err) { sendError(res, err); }
});

// CSV EXPORT using json2csv: /api/reports/export?type=branch|daily|monthly
router.get('/export', async (req, res) => {
    try {
        const type = req.query.type || 'branch';
        const report = REPORTS[type];
        if (!report) {
            return res.status(400).json({ success: false, message: 'type must be branch, daily or monthly' });
        }
        const data = await report.run(buildMatch(req));
        const csv = new Parser({ fields: report.fields }).parse(data);
        const stamp = new Date().toISOString().slice(0, 10);

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${report.file}-${stamp}.csv"`);
        res.send(csv);
    } catch (err) { sendError(res, err); }
});

module.exports = router;
