const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const logger = require('../config/logger');

// Real client IP (works behind a proxy too)
function clientIp(req) {
    const fwd = req.headers['x-forwarded-for'];
    const ip = (fwd ? String(fwd).split(',')[0].trim() : '') || req.ip || req.socket?.remoteAddress || '';
    return ip.replace('::ffff:', '');
}

// Saves an audit record. Never throws, so a logging problem can not break the real request.
// logAudit(req, { action, target, details, status, user, branch_id })
//   user: optional { id/_id, email, role, branch_id } - used for login/signup where req.user is not set yet
async function logAudit(req, options = {}) {
    const { action, target, details, status = 'SUCCESS', user, branch_id } = options;
    try {
        const actor = user || req.user || {};
        const userId = actor.id || actor._id;
        let email = actor.email;

        // The JWT only has id, role and branch, so look the email up once
        if (!email && userId && mongoose.isValidObjectId(userId) && mongoose.connection.readyState === 1) {
            const found = await mongoose.model('User').findById(userId).select('email').lean();
            if (found) email = found.email;
        }

        const branch = branch_id !== undefined ? branch_id : actor.branch_id;

        const entry = {
            user_id: userId && mongoose.isValidObjectId(userId) ? userId : undefined,
            user_email: email,
            role: actor.role,
            branch_id: branch && mongoose.isValidObjectId(branch) ? branch : undefined,
            action,
            target,
            details: details === undefined ? undefined : String(details).slice(0, 1000),
            ip: clientIp(req),
            method: req.method,
            path: req.originalUrl,
            status
        };

        await AuditLog.create(entry);
        logger.info(`AUDIT ${status} ${action} by ${email || 'anonymous'} (${actor.role || '-'}) from ${entry.ip}${details ? ' - ' + details : ''}`);
    } catch (err) {
        logger.error(`Audit log failed for ${action}: ${err.message}`);
    }
}

module.exports = { logAudit, clientIp };
