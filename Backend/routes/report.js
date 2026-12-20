const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/order');
const { Parser } = require('json2csv');
const { protect, checkRole, branchScope } = require('../middleware/auth');
const Inventory = require('../models/Inventory');
const PDFDocument = require('pdfkit');
const { logAudit } = require('../middleware/auditLogger');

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
        await logAudit(req, { action: 'REPORT_EXPORT_CSV', target: report.file + '-' + stamp + '.csv', details: 'CSV export (' + type + '), ' + data.length + ' row(s)' });
    } catch (err) { sendError(res, err); }
});

// ---- Additional reports: Top-Selling Items, Low-Stock Report, PDF Export ----

// Top-selling items: unwind order items, group by item name
async function topSelling(match, limit = 10) {
    return Order.aggregate([
        { $match: match },
        { $unwind: '$items' },
        {
            $group: {
                _id: '$items.item_name',
                total_quantity: { $sum: '$items.quantity' },
                total_revenue: { $sum: { $multiply: ['$items.quantity', '$items.price'] } },
                times_ordered: { $sum: 1 }
            }
        },
        {
            $project: {
                _id: 0,
                item_name: '$_id',
                total_quantity: 1,
                times_ordered: 1,
                total_revenue: { $round: ['$total_revenue', 2] }
            }
        },
        { $sort: { total_quantity: -1, total_revenue: -1 } },
        { $limit: limit }
    ]);
}

// Low stock = quantity is at or below the reorder level (branch-scoped)
async function lowStock(req) {
    const filter = { ...branchScope(req) };
    if (filter.branch_id && !mongoose.isValidObjectId(filter.branch_id)) {
        const err = new Error('Invalid branch_id');
        err.status = 400;
        throw err;
    }
    const items = await Inventory.find({ ...filter, $expr: { $lte: ['$quantity', '$reorder_level'] } })
        .populate('branch_id', 'name code')
        .sort({ quantity: 1 });

    return items.map(i => ({
        _id: i._id,
        item_name: i.item_name,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit,
        reorder_level: i.reorder_level,
        branch_id: i.branch_id ? i.branch_id._id : null,
        branch_name: i.branch_id ? i.branch_id.name : 'Unknown'
    }));
}

function readLimit(req) {
    const n = parseInt(req.query.limit, 10);
    return isNaN(n) || n < 1 ? 10 : Math.min(n, 50);
}

// TOP-SELLING ITEMS
router.get('/top-selling', async (req, res) => {
    try {
        const data = await topSelling(buildMatch(req), readLimit(req));
        res.json({ success: true, count: data.length, data });
    } catch (err) { sendError(res, err); }
});

// LOW-STOCK REPORT
router.get('/low-stock', async (req, res) => {
    try {
        const data = await lowStock(req);
        res.json({
            success: true,
            count: data.length,
            message: data.length ? data.length + ' item(s) are low on stock' : 'All items have enough stock',
            data
        });
    } catch (err) { sendError(res, err); }
});

// PDF EXPORT using pdfkit: summary + sales per branch + top-selling + low-stock
router.get('/export/pdf', async (req, res) => {
    try {
        const match = buildMatch(req);
        const [totals, byBranch, top, low] = await Promise.all([
            summary(match),
            salesPerBranch(match),
            topSelling(match, readLimit(req)),
            lowStock(req)
        ]);

        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="restaurant-report.pdf"');
        doc.pipe(res);

        const ACCENT = '#bc7c64';
        const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-US');

        // Draws a simple table: columns = [{ label, width, value }]
        function table(columns, rows, emptyText) {
            const startX = 50;
            const totalWidth = columns.reduce((s, c) => s + c.width, 0);
            const drawRow = (cells, bold) => {
                if (doc.y > 760) doc.addPage();
                const y = doc.y;
                let x = startX;
                if (bold) doc.rect(startX, y - 3, totalWidth, 18).fill(ACCENT);
                doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor(bold ? '#ffffff' : '#2c2523');
                cells.forEach((text, i) => {
                    doc.text(String(text ?? '-'), x + 4, y, { width: columns[i].width - 8, lineBreak: false });
                    x += columns[i].width;
                });
                doc.y = y + 18;
            };
            drawRow(columns.map(c => c.label), true);
            if (!rows.length) {
                doc.font('Helvetica').fontSize(10).fillColor('#8c827e').text(emptyText, startX + 4, doc.y + 2);
                doc.moveDown();
            } else {
                rows.forEach(r => drawRow(columns.map(c => c.value(r)), false));
            }
            doc.moveDown(1.2);
        }

        function heading(text) {
            if (doc.y > 720) doc.addPage();
            doc.font('Helvetica-Bold').fontSize(14).fillColor(ACCENT).text(text, 50);
            doc.moveDown(0.5);
        }

        // Title
        doc.font('Helvetica-Bold').fontSize(22).fillColor('#2c2523').text('Restaurant Chain Management', 50);
        doc.font('Helvetica').fontSize(14).fillColor(ACCENT).text('Sales & Inventory Report');
        doc.moveDown(0.3);
        const period = (req.query.from || req.query.to)
            ? (req.query.from || 'start') + ' to ' + (req.query.to || 'today')
            : 'All dates';
        const scope = req.user.role === 'super_admin'
            ? (req.query.branch_id ? 'Selected branch' : 'All branches')
            : 'Own branch';
        doc.fontSize(9).fillColor('#8c827e')
            .text('Generated: ' + new Date().toLocaleString('en-GB', { timeZone: TIMEZONE }) + ' (PKT)   |   Period: ' + period + '   |   Scope: ' + scope);
        doc.moveDown(1);

        heading('Summary');
        doc.font('Helvetica').fontSize(11).fillColor('#2c2523')
            .text('Total Revenue: ' + money(totals.total_revenue))
            .text('Total Orders: ' + totals.total_orders)
            .text('Average Order Value: ' + money(totals.average_order))
            .text('Low-Stock Items: ' + low.length);
        doc.moveDown(1.2);

        heading('Sales per Branch');
        table([
            { label: 'Branch', width: 220, value: r => r.branch_name },
            { label: 'Code', width: 80, value: r => r.branch_code },
            { label: 'Orders', width: 80, value: r => r.total_orders },
            { label: 'Revenue', width: 115, value: r => money(r.total_revenue) }
        ], byBranch, 'No sales in this period');

        heading('Top-Selling Items');
        table([
            { label: '#', width: 35, value: r => top.indexOf(r) + 1 },
            { label: 'Item', width: 220, value: r => r.item_name },
            { label: 'Quantity Sold', width: 110, value: r => r.total_quantity },
            { label: 'Revenue', width: 130, value: r => money(r.total_revenue) }
        ], top, 'No items sold in this period');

        heading('Low-Stock Alerts');
        table([
            { label: 'Item', width: 160, value: r => r.item_name },
            { label: 'Branch', width: 140, value: r => r.branch_name },
            { label: 'Quantity', width: 95, value: r => (r.quantity + ' ' + (r.unit || '')).trim() },
            { label: 'Reorder Level', width: 100, value: r => r.reorder_level }
        ], low, 'All items have enough stock');

        doc.end();

        await logAudit(req, { action: 'REPORT_EXPORT_PDF', target: 'restaurant-report.pdf', details: 'PDF report exported (' + scope + ', ' + period + ')' });
    } catch (err) {
        if (!res.headersSent) sendError(res, err);
        else res.end();
    }
});

module.exports = router;
