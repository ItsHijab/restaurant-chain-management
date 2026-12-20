const fs = require('fs');
const path = require('path');
const winston = require('winston');

// Logs folder: Backend/logs (created automatically)
const LOG_DIR = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

// 2026-12-20 14:30:05 [INFO] message
const fileFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.printf(({ timestamp, level, message, stack }) =>
        `${timestamp} [${level.toUpperCase()}] ${stack || message}`)
);

const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: fileFormat,
    transports: [
        new winston.transports.File({ filename: path.join(LOG_DIR, 'app.log') }),
        new winston.transports.File({ filename: path.join(LOG_DIR, 'error.log'), level: 'error' })
    ]
});

// Console output too (kept quiet while running the QA scripts)
if (process.env.LOG_SILENT !== 'true') {
    logger.add(new winston.transports.Console({
        format: winston.format.combine(winston.format.colorize(), fileFormat)
    }));
}

// Morgan writes every HTTP request line into the same logger
logger.stream = {
    write: (message) => logger.info(message.trim())
};

module.exports = logger;
