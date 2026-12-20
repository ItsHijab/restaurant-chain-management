const mongoose = require('mongoose');

// One record for every important action (login, employee changes, backups, exports...)
const auditLogSchema = new mongoose.Schema({
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    user_email: { type: String, trim: true },
    role: { type: String, trim: true },
    branch_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    action: { type: String, required: [true, 'Action is required'], trim: true },
    target: { type: String, trim: true },
    details: { type: String, trim: true },
    ip: { type: String },
    method: { type: String },
    path: { type: String },
    status: { type: String, enum: ['SUCCESS', 'FAILED', 'BLOCKED'], default: 'SUCCESS' }
}, { timestamps: true });

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ branch_id: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
