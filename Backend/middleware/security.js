const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');

// CORS: only allowed sites can call the API (Postman and file:// pages have no origin)
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5500,http://127.0.0.1:5500,http://localhost:5000')
    .split(',')
    .map(o => o.trim());

const corsOptions = {
    origin(origin, callback) {
        if (!origin || origin === 'null' || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
};

// General limit: 300 requests per 15 minutes per IP
const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests, please try again later' }
});

// Login limit: 20 failed tries per 15 minutes per IP (stops brute force)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Too many login attempts from this IP, try again in 15 minutes' }
});

// ---------- XSS protection (no extra packages) ----------
// Password fields are never changed, so special characters in passwords keep working
const SKIP_KEYS = new Set(['password', 'confirmpassword', 'currentpassword', 'newpassword']);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Cleans one text value:
//  - removes <script>...</script> blocks completely (also unclosed <script ...> blocks)
//  - removes HTML tags like <img ...>, <iframe>, </div>
//  - removes javascript: / vbscript: links and on...= event handlers (onclick=, onerror=)
// Normal text, emails, URLs, numbers and dates stay the same.
function cleanString(value) {
    let out = value;
    out = out.replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '');
    out = out.replace(/<\s*script\b[\s\S]*$/gi, '');
    out = out.replace(/<\s*\/?\s*[a-z!][^>]*>/gi, '');
    out = out.replace(/\b(?:javascript|vbscript)\s*:/gi, '');
    out = out.replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi, '');
    return out.trim() === '' && value.trim() !== '' ? '' : out;
}

// Walks objects and arrays and cleans every string inside
function cleanValue(value, depth = 0) {
    if (typeof value === 'string') return cleanString(value);
    if (!value || typeof value !== 'object' || depth > 10) return value;
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) value[i] = cleanValue(value[i], depth + 1);
        return value;
    }
    for (const key of Object.keys(value)) {
        if (DANGEROUS_KEYS.has(key)) {
            delete value[key];
            continue;
        }
        if (SKIP_KEYS.has(key.toLowerCase())) continue;
        value[key] = cleanValue(value[key], depth + 1);
    }
    return value;
}

function xssSanitize(req, res, next) {
    try {
        if (req.body && typeof req.body === 'object') cleanValue(req.body);
        if (req.query && typeof req.query === 'object') cleanValue(req.query);
        if (req.params && typeof req.params === 'object') cleanValue(req.params);
    } catch (err) {
        // never break a request because of sanitizing
    }
    next();
}

function applySecurity(app) {
    app.disable('x-powered-by');               // hide "Express" from attackers
    app.use(helmet({
        contentSecurityPolicy: false,          // off so the existing frontend scripts keep working
        crossOriginResourcePolicy: { policy: 'cross-origin' }
    }));
    app.use(cors(corsOptions));
    app.use(mongoSanitize());                  // removes $ and . keys (NoSQL injection)
    app.use(xssSanitize);                      // removes script tags / HTML / javascript: (XSS)
    app.use(generalLimiter);
}

module.exports = { applySecurity, loginLimiter, xssSanitize, cleanString };