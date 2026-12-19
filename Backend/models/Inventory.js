const mongoose = require('mongoose');

// Stock item of one branch
const inventorySchema = new mongoose.Schema({
    item_name: { type: String, required: [true, 'Item name is required'], trim: true },
    category: { type: String, trim: true, default: 'General' },
    quantity: { type: Number, required: true, min: [0, 'Quantity can not be negative'], default: 0 },
    unit: { type: String, trim: true, default: 'pcs' },
    reorder_level: { type: Number, min: [0, 'Reorder level can not be negative'], default: 10 },
    cost_per_unit: { type: Number, min: [0, 'Cost can not be negative'], default: 0 },
    branch_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
        required: [true, 'Branch is mandatory']
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// true when stock is at or below the reorder level
inventorySchema.virtual('low_stock').get(function () {
    return this.quantity <= this.reorder_level;
});

// Same item name can not be added twice in one branch
inventorySchema.index({ branch_id: 1, item_name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('Inventory', inventorySchema);
