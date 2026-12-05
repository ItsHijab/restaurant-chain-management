const jwt = require('jsonwebtoken');

// Checks the login token
const protect = (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.split(' ')[1] : null;

    if (!token) {
        return res.status(401).json({ success: false, message: 'Login required' });
    }

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (err) {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
};

// Allows only the listed roles
const checkRole = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({ success: false, message: 'Access denied for your role' });
    }
    next();
};

// Super admin sees all branches (or one via ?branch_id=), everyone else only their own branch
const branchScope = (req) => {
    if (req.user.role === 'super_admin') {
        return req.query.branch_id ? { branch_id: req.query.branch_id } : {};
    }
    return { branch_id: req.user.branch_id };
};

module.exports = { protect, checkRole, branchScope };