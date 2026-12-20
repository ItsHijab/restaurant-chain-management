const { body, query, validationResult } = require('express-validator');

// Sends the first error back with 400
const validate = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: errors.array()[0].msg,
            errors: errors.array().map(e => ({ field: e.path, msg: e.msg }))
        });
    }
    next();
};

const emailRule = body('email')
    .isString().withMessage('Email must be text')
    .trim()
    .isEmail().withMessage('Valid email is required');

const strongPassword = body('password')
    .isString().withMessage('Password must be text')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Za-z]/).withMessage('Password must contain a letter')
    .matches(/[0-9]/).withMessage('Password must contain a number');

const loginRules = [
    emailRule,
    body('password').isString().withMessage('Password must be text').notEmpty().withMessage('Password is required')
];

const signupRules = [
    body('fullname').isString().trim().notEmpty().withMessage('Full name is required')
        .isLength({ max: 50 }).withMessage('Name is too long').escape(),
    emailRule,
    body('phone').isString().trim().matches(/^[0-9+\-\s]{4,15}$/).withMessage('Valid phone is required'),
    strongPassword,
    body('branch_id').optional().isMongoId().withMessage('Invalid branch_id')
];

const userRules = [
    ...signupRules,
    body('role').isIn(['branch_manager', 'staff']).withMessage('Role must be branch_manager or staff')
];

const branchRules = [
    body('name').isString().trim().notEmpty().withMessage('Branch name is required')
        .isLength({ max: 50 }).escape(),
    body('code').isString().trim().isAlphanumeric().withMessage('Code must be letters/numbers only')
        .isLength({ min: 2, max: 10 }).withMessage('Code must be 2-10 characters'),
    body('city').isString().trim().notEmpty().withMessage('City is required').escape(),
    body('address').optional().isString().trim().escape(),
    body('phone').optional().isString().trim().matches(/^[0-9+\-\s]{4,15}$/).withMessage('Invalid phone')
];

const orderRules = [
    body('items').isArray({ min: 1 }).withMessage('Order needs at least one item'),
    body('items.*.item_name').isString().trim().notEmpty().withMessage('Item name is required').escape(),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be 1 or more'),
    body('items.*.price').isFloat({ min: 0 }).withMessage('Price must be a positive number'),
    body('total_amount').isFloat({ min: 0 }).withMessage('Total must be a positive number'),
    body('student_name').optional().trim().escape(),
    body('student_id').optional().trim().escape()
];

const inventoryRules = [
    body('item_name').isString().withMessage('Item name must be text')
        .trim().notEmpty().withMessage('Item name is required')
        .isLength({ max: 50 }).withMessage('Item name is too long').escape(),
    body('category').optional().isString().trim().isLength({ max: 30 }).escape(),
    body('quantity').optional().isFloat({ min: 0 }).withMessage('Quantity must be 0 or more'),
    body('unit').optional().isString().trim().isLength({ max: 15 }).escape(),
    body('reorder_level').optional().isFloat({ min: 0 }).withMessage('Reorder level must be 0 or more'),
    body('cost_per_unit').optional().isFloat({ min: 0 }).withMessage('Cost must be 0 or more'),
    body('branch_id').optional().isMongoId().withMessage('Invalid branch_id')
];

const EMPLOYEE_ROLES = ['Manager', 'Chef', 'Cashier', 'Waiter', 'Delivery', 'Staff'];
const EMPLOYEE_SHIFTS = ['Morning', 'Evening', 'Night'];

const employeeRules = [
    body('name').isString().withMessage('Employee name must be text')
        .trim().notEmpty().withMessage('Employee name is required')
        .isLength({ max: 50 }).withMessage('Employee name is too long').escape(),
    body('email').optional({ values: 'falsy' }).isString().trim().isEmail().withMessage('Valid email is required'),
    body('phone').optional({ values: 'falsy' }).isString().trim().matches(/^[0-9+\-\s]{4,15}$/).withMessage('Valid phone is required'),
    body('role').optional().isIn(EMPLOYEE_ROLES).withMessage('Role must be one of: ' + EMPLOYEE_ROLES.join(', ')),
    body('salary').optional().isFloat({ min: 0 }).withMessage('Salary must be 0 or more'),
    body('shift').optional().isIn(EMPLOYEE_SHIFTS).withMessage('Shift must be Morning, Evening or Night'),
    body('status').optional().isIn(['Active', 'Inactive']).withMessage('Status must be Active or Inactive'),
    body('branch_id').optional().isMongoId().withMessage('Invalid branch_id')
];

// Update: every field optional, but name can not be empty if sent
const employeeUpdateRules = [
    body('name').optional().isString().withMessage('Employee name must be text')
        .trim().notEmpty().withMessage('Employee name can not be empty')
        .isLength({ max: 50 }).withMessage('Employee name is too long').escape(),
    ...employeeRules.slice(1)
];

const employeeQueryRules = [
    query('branch_id').optional().isMongoId().withMessage('Invalid branch_id'),
    query('shift').optional().isIn(EMPLOYEE_SHIFTS).withMessage('Shift must be Morning, Evening or Night'),
    query('role').optional().isIn(EMPLOYEE_ROLES).withMessage('Invalid employee role'),
    query('status').optional().isIn(['Active', 'Inactive']).withMessage('Status must be Active or Inactive')
];

module.exports = { validate, loginRules, signupRules, userRules, branchRules, orderRules, inventoryRules, employeeRules, employeeUpdateRules, employeeQueryRules };