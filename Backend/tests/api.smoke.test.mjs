process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const app = require('../server.js');
const { execute } = require('../src/config/db');
const { closeDb } = require('../src/config/db');

let createdSmokeEmail = null;
let createdSmokeSaleId = null;
let createdSmokeProductId = null;
let createdSmokeReceiptRef = null;

const server = app.listen(0);
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

async function jsonFetch(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

try {
  // 1. Health check
  const health = await jsonFetch('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.ok(['mysql', 'sqlite'].includes(health.data.database));

  // 2. Unauthorized guard on protected route
  const unauth = await jsonFetch('/api/products');
  assert.equal(unauth.status, 401);

  // 3. Invalid login validation
  const badLogin = await jsonFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'staff@stockiq.ng', password: '' }),
  });
  assert.equal(badLogin.status, 400);

  // 4. Staff login + RBAC enforcement (staff cannot access admin-only staff listing)
  const staffLogin = await jsonFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'staff@stockiq.ng', password: 'staff123' }),
  });
  assert.equal(staffLogin.status, 200);
  const staffToken = staffLogin.data.token;

  const staffForbidden = await jsonFetch('/api/auth/users', {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(staffForbidden.status, 403);

  // 5. Public login rejects admin role (403); dedicated admin-login succeeds (200)
  const adminBlocked = await jsonFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@stockiq.ng', password: 'admin123' }),
  });
  assert.equal(adminBlocked.status, 403);

  const adminLogin = await jsonFetch('/api/auth/admin-login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@stockiq.ng', password: 'admin123' }),
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const prodName = `Smoke Item ${Date.now()}`;
  const created = await jsonFetch('/api/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: prodName,
      category_id: 1,
      cost_price: 1000,
      selling_price: 1500,
      reorder_level: 3,
      branch_id: 1,
      initial_stock: 10,
    }),
  });
  assert.equal(created.status, 201);
  const productId = created.data.product.id;

  const updated = await jsonFetch(`/api/products/${productId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ selling_price: 1750 }),
  });
  assert.equal(updated.status, 200);
  assert.equal(Number(updated.data.product.selling_price), 1750);

  const deleted = await jsonFetch(`/api/products/${productId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(deleted.status, 200);

  // 6. Analytics dashboard & forecasting endpoints
  const dashboard = await jsonFetch('/api/analytics/dashboard', {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(dashboard.status, 200);
  assert.ok(dashboard.data && Object.keys(dashboard.data).length > 0);

  const forecast = await jsonFetch('/api/analytics/forecast', {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(forecast.status, 200);
  assert.ok(forecast.data.forecast);

  // 7. Staff registration + verified-JWT re-hydration check
  const regEmail = `smoke-staff-${Date.now()}@stockiq.ng`;
  createdSmokeEmail = regEmail;
  const regRes = await jsonFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Smoke Staff', email: regEmail, password: 'Password123!' }),
  });
  assert.equal(regRes.status, 201);
  const meRes = await jsonFetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${regRes.data.token}` },
  });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.user.email, regEmail);

  // 7. POS sale transaction + predictive analytics + forecast + notifications
  const prodsRes = await jsonFetch('/api/products?branchId=1', {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(prodsRes.status, 200);
  assert.ok(Array.isArray(prodsRes.data.products) && prodsRes.data.products.length > 0);
  const firstProd = prodsRes.data.products.find((p) => Number(p.branch_stock || 0) > 1);
  assert.ok(firstProd, 'Expected at least one seeded in-stock product in branch 1');

  const saleRes = await jsonFetch('/api/sales', {
    method: 'POST',
    headers: { Authorization: `Bearer ${staffToken}` },
    body: JSON.stringify({
      branch_id: 1,
      payment_method: 'POS',
      customer_name: 'Smoke Test Buyer',
      items: [{ product_id: firstProd.id, quantity: 1 }],
    }),
  });
  assert.equal(saleRes.status, 201);
  assert.ok(saleRes.data.sale?.id);
  createdSmokeSaleId = saleRes.data.sale.id;
  createdSmokeProductId = firstProd.id;
  createdSmokeReceiptRef = `REC-${saleRes.data.sale.receipt_number}`;

  const forecastRes = await jsonFetch('/api/analytics/forecast', {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(forecastRes.status, 200);
  assert.ok(Array.isArray(forecastRes.data.forecast?.chart_series));

  const notifRes = await jsonFetch('/api/notifications', {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(notifRes.status, 200);
  assert.ok(Array.isArray(notifRes.data.notifications));

  console.log('STOCKIQ_SMOKE_TESTS_PASSED');
} finally {
  if (createdSmokeSaleId && createdSmokeProductId) {
    await execute(
      'UPDATE branch_inventory SET quantity = quantity + 1 WHERE branch_id = 1 AND product_id = ?',
      [createdSmokeProductId]
    ).catch(() => {});
    if (createdSmokeReceiptRef) {
      await execute('DELETE FROM stock_movements WHERE reference = ?', [createdSmokeReceiptRef]).catch(() => {});
    }
    await execute("DELETE FROM notifications WHERE type = 'new_sale' AND message LIKE '%Smoke Test Buyer%'").catch(
      () => {}
    );
    await execute('DELETE FROM sales WHERE id = ?', [createdSmokeSaleId]).catch(() => {});
  }
  if (createdSmokeEmail) {
    await execute('DELETE FROM users WHERE email = ?', [createdSmokeEmail]).catch(() => {});
  }
  server.close();
  await closeDb();
}
