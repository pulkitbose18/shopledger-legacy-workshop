'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function orderFromBilledTotals(items, coupon) {
  var billed = pricing.computeTotals(items, coupon || '');

  return {
    id: 1001,
    date: '28/11/2026',
    customer: 'Test Customer',
    paymentMode: 'cash',
    status: 'completed',
    coupon: coupon || '',
    items: items,
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };
}

test('invoice figures match the GST and total recorded when the customer was billed', function () {
  var items = [{
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }];
  var order = orderFromBilledTotals(items);
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    {
      gstPercent: figures.rows[0].gstPercent,
      tax: figures.tax,
      cgst: figures.cgst,
      sgst: figures.sgst,
      total: figures.total
    },
    { gstPercent: 5, tax: 10, cgst: 5, sgst: 5, total: 210 }
  );
});

test('invoice uses the HSN GST slab when the order line has no gstRate', function () {
  var items = [{
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }];
  var order = orderFromBilledTotals(items);
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { tax: order.tax, total: order.total },
    { tax: 10, total: 210 }
  );
  assert.deepEqual(
    {
      gstPercent: figures.rows[0].gstPercent,
      tax: figures.tax,
      cgst: figures.cgst,
      sgst: figures.sgst,
      total: figures.total
    },
    { gstPercent: 5, tax: 10, cgst: 5, sgst: 5, total: 210 }
  );
});

test('invoice applies the SAVE10 cap before calculating GST', function () {
  var items = [{
    id: 2,
    sku: 'TEA-1',
    name: 'Packaged Tea',
    hsn: '0902',
    price: 2000,
    qty: 1
  }];
  var order = orderFromBilledTotals(items, 'SAVE10');
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { discount: order.discount, tax: order.tax, total: order.total },
    { discount: 150, tax: 333, total: 2183 }
  );
  assert.deepEqual(
    {
      discount: figures.discount,
      tax: figures.tax,
      cgst: figures.cgst,
      sgst: figures.sgst,
      total: figures.total
    },
    { discount: 150, tax: 333, cgst: 166.5, sgst: 166.5, total: 2183 }
  );
});

test('GST reconciliation reports invoice and billed totals as matching', function () {
  var items = [{
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }];
  var db = {
    products: [],
    customers: [],
    orders: [orderFromBilledTotals(items)]
  };
  var reconciliation = reports.getGstReconciliation(db);

  assert.equal(reconciliation.totalChecked, 1);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.totalDelta, 0);
  assert.deepEqual(
    reconciliation.rows[0],
    {
      orderId: 1001,
      date: '28/11/2026',
      customer: 'Test Customer',
      coupon: '',
      ledgerSubtotal: 200,
      ledgerDiscount: 0,
      ledgerTax: 10,
      ledgerTotal: 210,
      invoiceDiscount: 0,
      invoiceTax: 10,
      invoiceTotal: 210,
      delta: 0,
      matched: true
    }
  );
});
