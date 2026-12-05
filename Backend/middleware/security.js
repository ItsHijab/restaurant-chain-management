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

function applySecurity(app) {
    app.disable('x-powered-by');               // hide "Express" from attackers
    app.use(helmet({
        contentSecurityPolicy: false,          // off so the existing frontend scripts keep working
        crossOriginResourcePolicy: { policy: 'cross-origin' }
    }));
    app.use(cors(corsOptions));
    app.use(mongoSanitize());                  // removes $ and . keys (NoSQL injection)
    app.use(generalLimiter);
}

module.exports = { applySecurity, loginLimiter };