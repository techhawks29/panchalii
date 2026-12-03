// Mounted at /v1/admin/inventory, behind the admin guard in admin.route.js.
const express = require('express');
const validate = require('../../middlewares/validate');
const inv = require('../../controllers/inventory.controller');
const purchases = require('../../controllers/purchase.controller');
const counts = require('../../controllers/stockCount.controller');
const reports = require('../../controllers/inventoryReport.controller');

const router = express.Router();

// Stock
router.get('/summary', inv.summary);
router.get('/products', validate(inv.validation.products), inv.listProducts);
router.get('/products/:id/history', validate(inv.validation.history), inv.history);
router.get('/lookup', validate(inv.validation.lookup), inv.lookup);
router.post('/adjust', validate(inv.validation.adjust), inv.adjust);
router.post('/opening', validate(inv.validation.opening), inv.setOpening);

// Settings and setup
router.get('/settings', inv.getSettings);
router.put('/settings', validate(inv.validation.settings), inv.updateSettings);
router.post('/assign-skus', inv.assignSkus);
router.get('/import/template', inv.importTemplate);
router.post('/import', validate(inv.validation.importRows), inv.importStock);

// Suppliers and purchases
router.get('/suppliers', validate(purchases.validation.supplierList), purchases.listSuppliers);
router.post('/suppliers', validate(purchases.validation.supplierCreate), purchases.createSupplier);
router.patch('/suppliers/:id', validate(purchases.validation.supplierUpdate), purchases.updateSupplier);
router.get('/purchases', validate(purchases.validation.list), purchases.listPurchases);
router.post('/purchases', validate(purchases.validation.create), purchases.createPurchase);
router.get('/purchases/:id', validate(purchases.validation.detail), purchases.getPurchase);
router.post('/purchases/:id/void', validate(purchases.validation.void), purchases.voidPurchase);

// Stock counts
router.get('/counts', validate(counts.validation.list), counts.listCounts);
router.post('/counts', validate(counts.validation.create), counts.createCount);
router.get('/counts/:id', validate(counts.validation.detail), counts.getCount);
router.patch('/counts/:id', validate(counts.validation.update), counts.updateCount);
router.post('/counts/:id/finalize', validate(counts.validation.detail), counts.finalizeCount);
router.delete('/counts/:id', validate(counts.validation.detail), counts.deleteCount);

// Reports
router.get('/reports/valuation', validate(reports.validation.valuation), reports.valuation);
router.get('/reports/purchases', validate(reports.validation.ranged), reports.purchases);
router.get('/reports/profit', validate(reports.validation.ranged), reports.profit);
router.get('/reports/slow', validate(reports.validation.slow), reports.slow);

module.exports = router;
