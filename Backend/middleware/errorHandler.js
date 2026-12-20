const errorHandler = (err, req, res, next) => {
    // Use the error's own status (e.g. 400 for malformed JSON) when it has one
    const statusCode = err.status || err.statusCode || (res.statusCode === 200 ? 500 : res.statusCode);
    
    res.status(statusCode).json({
        success: false,
        message: err.message
    });
};

const notFound = (req, res, next) => {
    res.status(404);
    next(new Error(`Route not found: ${req.originalUrl}`));
};

module.exports = { errorHandler, notFound };