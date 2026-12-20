const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const cron = require('node-cron');
const mongoose = require('mongoose');
const logger = require('../config/logger');

// Backups folder: Backend/backups (created automatically)
const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const META_FILE = path.join(BACKUP_DIR, 'backups-meta.json');
const SCHEDULE = '0 2 * * *'; // every day at 2:00 AM

// Collections included in the JSON snapshot
const COLLECTIONS = ['branches', 'users', 'menus', 'orders', 'inventories', 'employees', 'auditlogs'];

// Only these names are accepted (stops ../ path tricks)
const NAME_PATTERN = /^backup-[0-9A-Za-z_-]+$/;

function ensureDir() {
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function readMeta() {
    try {
        return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
    } catch (_) {
        return {};
    }
}

function writeMeta(meta) {
    ensureDir();
    fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
}

// Runs a command without a shell (works the same on Windows, Linux and Mac)
function run(cmd, args) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { timeout: 10 * 60 * 1000, windowsHide: true }, (err, stdout, stderr) => {
            if (err) return reject(new Error(stderr || err.message));
            resolve(stdout);
        });
    });
}

let toolsCache = null;
// Checks if MongoDB Database Tools (mongodump / mongorestore) are installed on PATH
async function detectTools(force = false) {
    if (toolsCache && !force) return toolsCache;
    const check = async (cmd) => {
        try { await run(cmd, ['--version']); return true; } catch (_) { return false; }
    };
    const [mongodump, mongorestore] = await Promise.all([check('mongodump'), check('mongorestore')]);
    toolsCache = { mongodump, mongorestore };
    return toolsCache;
}

function folderSize(target) {
    if (!fs.existsSync(target)) return 0;
    const stat = fs.statSync(target);
    if (stat.isFile()) return stat.size;
    return fs.readdirSync(target).reduce((sum, f) => sum + folderSize(path.join(target, f)), 0);
}

function stamp() {
    return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

// Full JSON snapshot of all collections using Mongoose (no extra tools needed)
async function jsonSnapshot(name) {
    const { EJSON } = mongoose.mongo.BSON;
    const db = mongoose.connection.db;
    const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
    const data = { backup_name: name, createdAt: new Date().toISOString(), collections: {} };
    let documents = 0;

    for (const coll of COLLECTIONS) {
        const docs = existing.includes(coll) ? await db.collection(coll).find({}).toArray() : [];
        data.collections[coll] = docs;
        documents += docs.length;
    }

    fs.writeFileSync(path.join(BACKUP_DIR, name + '.json'), EJSON.stringify(data, { relaxed: false }));
    return documents;
}

// CREATE BACKUP - mongodump if available, otherwise JSON snapshot
async function createBackup(trigger = 'manual') {
    ensureDir();
    const tools = await detectTools();
    const name = 'backup-' + stamp() + (trigger === 'scheduled' ? '-auto' : '');
    let method = 'json-snapshot';
    let note = '';

    if (tools.mongodump) {
        const outDir = path.join(BACKUP_DIR, name);
        try {
            await run('mongodump', ['--uri', process.env.MONGO_URI, '--out', outDir]);
            method = 'mongodump';
        } catch (err) {
            logger.error('mongodump failed, using JSON snapshot instead: ' + err.message);
            fs.rmSync(outDir, { recursive: true, force: true });
            note = 'mongodump failed, JSON snapshot used';
        }
    }

    if (method === 'json-snapshot') await jsonSnapshot(name);

    const target = method === 'mongodump' ? path.join(BACKUP_DIR, name) : path.join(BACKUP_DIR, name + '.json');
    const info = {
        name,
        method,
        filename: path.basename(target),
        createdAt: new Date().toISOString(),
        sizeBytes: folderSize(target),
        trigger,
        note
    };

    const meta = readMeta();
    meta[name] = info;
    writeMeta(meta);
    logger.info(`Backup created: ${name} (${method}, ${trigger})`);
    return info;
}

// LIST BACKUPS (newest first)
function listBackups() {
    ensureDir();
    const meta = readMeta();
    const names = new Set();

    for (const f of fs.readdirSync(BACKUP_DIR)) {
        if (f.endsWith('.json') && f !== 'backups-meta.json') names.add(f.slice(0, -5));
        else if (fs.statSync(path.join(BACKUP_DIR, f)).isDirectory()) names.add(f);
    }

    return [...names]
        .filter(n => NAME_PATTERN.test(n))
        .map(n => {
            const isDump = fs.existsSync(path.join(BACKUP_DIR, n)) && fs.statSync(path.join(BACKUP_DIR, n)).isDirectory();
            const target = isDump ? path.join(BACKUP_DIR, n) : path.join(BACKUP_DIR, n + '.json');
            const saved = meta[n] || {};
            return {
                name: n,
                method: saved.method || (isDump ? 'mongodump' : 'json-snapshot'),
                filename: path.basename(target),
                createdAt: saved.createdAt || fs.statSync(target).mtime.toISOString(),
                sizeBytes: folderSize(target),
                trigger: saved.trigger || 'manual'
            };
        })
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function findBackup(name) {
    if (!NAME_PATTERN.test(String(name || ''))) {
        const err = new Error('Invalid backup name');
        err.status = 400;
        throw err;
    }
    const backup = listBackups().find(b => b.name === name);
    if (!backup) {
        const err = new Error('Backup not found');
        err.status = 404;
        throw err;
    }
    return backup;
}

// RESTORE from JSON snapshot: each saved collection replaces the current one
async function restoreJson(name) {
    const { EJSON } = mongoose.mongo.BSON;
    const data = EJSON.parse(fs.readFileSync(path.join(BACKUP_DIR, name + '.json'), 'utf8'));
    const db = mongoose.connection.db;
    const restored = {};

    for (const coll of COLLECTIONS) {
        const docs = (data.collections && data.collections[coll]) || [];
        await db.collection(coll).deleteMany({});
        if (docs.length) await db.collection(coll).insertMany(docs);
        restored[coll] = docs.length;
    }
    return restored;
}

// RESTORE BACKUP
async function restoreBackup(name) {
    const backup = findBackup(name);
    const tools = await detectTools();

    if (backup.method === 'mongodump') {
        if (!tools.mongorestore) {
            const err = new Error('This backup was made with mongodump. Install MongoDB Database Tools (mongorestore) to restore it.');
            err.status = 400;
            throw err;
        }
        await run('mongorestore', ['--uri', process.env.MONGO_URI, '--drop', path.join(BACKUP_DIR, name)]);
        logger.info('Backup restored with mongorestore: ' + name);
        return { ...backup, restored_with: 'mongorestore' };
    }

    const restored = await restoreJson(name);
    logger.info('Backup restored from JSON snapshot: ' + name);
    return { ...backup, restored_with: 'json-snapshot', restored };
}

// DELETE BACKUP
function deleteBackup(name) {
    const backup = findBackup(name);
    fs.rmSync(path.join(BACKUP_DIR, name), { recursive: true, force: true });
    fs.rmSync(path.join(BACKUP_DIR, name + '.json'), { force: true });
    const meta = readMeta();
    delete meta[name];
    writeMeta(meta);
    logger.info('Backup deleted: ' + name);
    return backup;
}

// DAILY AUTOMATIC BACKUP at 2:00 AM
let scheduled = false;
function scheduleDailyBackup() {
    if (scheduled) return;
    ensureDir();
    cron.schedule(SCHEDULE, async () => {
        try {
            await createBackup('scheduled');
        } catch (err) {
            logger.error('Scheduled backup failed: ' + err.message);
        }
    });
    scheduled = true;
    logger.info('Daily backup scheduled (node-cron: ' + SCHEDULE + ', 2:00 AM)');
    console.log(' Daily backup scheduled at 2:00 AM (node-cron)');
}

module.exports = {
    BACKUP_DIR, SCHEDULE, COLLECTIONS,
    detectTools, createBackup, listBackups, restoreBackup, deleteBackup, scheduleDailyBackup
};
