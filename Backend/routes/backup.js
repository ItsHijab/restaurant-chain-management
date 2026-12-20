const express = require('express');
const router = express.Router();
const { protect, checkRole } = require('../middleware/auth');
const { logAudit } = require('../middleware/auditLogger');
const backupService = require('../services/backupService');

// Backup & Restore is for the Super Admin only
router.use(protect, checkRole('super_admin'));

function sendError(res, err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
}

// LIST BACKUPS + tool detection
router.get('/', async (req, res) => {
    try {
        const tools = await backupService.detectTools(true);
        const backups = backupService.listBackups();
        res.json({
            success: true,
            tools: {
                mongodump: tools.mongodump,
                mongorestore: tools.mongorestore,
                active_method: tools.mongodump ? 'mongodump' : 'json-snapshot'
            },
            schedule: { cron: backupService.SCHEDULE, description: 'Daily automatic backup at 2:00 AM (node-cron)' },
            count: backups.length,
            data: backups
        });
    } catch (err) { sendError(res, err); }
});

// CREATE BACKUP NOW
router.post('/create', async (req, res) => {
    try {
        const backup = await backupService.createBackup('manual');
        await logAudit(req, {
            action: 'BACKUP_CREATE',
            target: backup.name,
            details: `Backup created using ${backup.method} (${backup.sizeBytes} bytes)`
        });
        res.status(201).json({ success: true, message: 'Backup created (' + backup.method + ')', data: backup });
    } catch (err) {
        await logAudit(req, { action: 'BACKUP_CREATE', details: err.message, status: 'FAILED' });
        sendError(res, err);
    }
});

// RESTORE A BACKUP
router.post('/restore/:name', async (req, res) => {
    try {
        const result = await backupService.restoreBackup(req.params.name);
        await logAudit(req, {
            action: 'BACKUP_RESTORE',
            target: result.name,
            details: `Database restored from ${result.name} using ${result.restored_with}`
        });
        res.json({ success: true, message: 'Database restored from ' + result.name, data: result });
    } catch (err) {
        await logAudit(req, { action: 'BACKUP_RESTORE', target: req.params.name, details: err.message, status: 'FAILED' });
        sendError(res, err);
    }
});

// DELETE A BACKUP
router.delete('/:name', async (req, res) => {
    try {
        const backup = backupService.deleteBackup(req.params.name);
        await logAudit(req, { action: 'BACKUP_DELETE', target: backup.name, details: 'Backup deleted' });
        res.json({ success: true, message: 'Backup deleted' });
    } catch (err) { sendError(res, err); }
});

module.exports = router;
