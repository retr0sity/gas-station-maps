// Asks the API real questions, with the sample data from the .sql files. Run with: node --test tests/api.test.js
// Needs a running API: see .github/workflows/tests.yml. Only use it with a test database, it changes the data.
// A test marked "todo" describes a known bug: it is reported, but does not fail the run.
const { test } = require('node:test'), assert = require('node:assert/strict');
const API = process.env.API || 'http://127.0.0.1:8080';

async function ask(path, method = 'GET', body) {
  const response = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const text = await response.text();
  let json;
  try { json = JSON.parse(text); } catch { /* some answers are plain text */ }
  return { status: response.status, text, json };
}

let station, product;

test('gives the gas stations', async () => {
  const { status, json } = await ask('/gasstations');
  assert.equal(status, 200);
  assert.ok(json.length > 0);
  station = json.find((s) => s.gasStationID == 441);
  assert.equal(station.fuelCompNormalName, 'AVIN');
});

test('gives the prices of one station, and of one fuel', async () => {
  const all = (await ask('/gasstations/441/prices')).json;
  assert.ok(all.length > 0 && all.every((p) => p.gasStationID == 441));
  product = all[0];
  const one = (await ask('/gasstations/441/prices/1')).json;
  assert.ok(one.length > 0 && one.every((p) => p.fuelTypeID == 1));
  assert.deepEqual((await ask('/gasstations/0/prices')).json, []);
});

test('the summary agrees with the prices', async () => {
  const prices = (await ask('/gasstations/prices/1')).json;
  const summary = (await ask('/prices-summary/1')).json;
  const values = prices.map((p) => Number(p.fuelPrice));
  assert.equal(Number(summary.minPrice), Math.min(...values));
  assert.equal(Number(summary.maxPrice), Math.max(...values));
  assert.equal(Number(summary.gasStationsCount), new Set(prices.map((p) => p.gasStationID)).size);
  assert.ok(Math.abs(summary.avgPrice - values.reduce((a, b) => a + b) / values.length) < 0.001);
});

test('finds the station and the products of an owner', async () => {
  assert.equal((await ask(`/gasstation/${station.username}`)).json.gasStationID, 441);
  assert.ok((await ask(`/products/${station.username}`)).json.length > 0);
  assert.equal((await ask('/gasstation/nobody')).status, 404);
});

test('refuses a wrong password, and tricks with quotes', async () => {
  for (const password of ['wrong', "' OR '1'='1"]) assert.equal((await ask('/login', 'POST', { username: station.username, password })).status, 401);
});

test('an order can be made, seen and deleted', async () => {
  const before = (await ask('/orders/441')).json.length;
  assert.equal((await ask('/orders', 'POST', { productID: product.productID, username: station.username, quantity: 5 })).status, 201);
  const orders = (await ask('/orders/441')).json;
  assert.equal(orders.length, before + 1);
  assert.equal((await ask(`/orders/${orders[0].orderID}`, 'DELETE')).status, 200);
  assert.equal((await ask('/orders/441')).json.length, before);
  assert.equal((await ask('/orders/999999999', 'DELETE')).status, 404);
  assert.equal((await ask('/orders', 'POST', { quantity: 5 })).status, 400);
});

test('nobody can change a price without logging in', { todo: 'the API never checks who is asking' }, async () => {
  const { status } = await ask(`/pricedata/${product.productID}`, 'PUT', { fuelPrice: product.fuelPrice });
  assert.ok([401, 403].includes(status), `got ${status}`);
});

test('nobody can read orders and e-mail addresses without logging in', { todo: 'the API never checks who is asking' }, async () => {
  const { status } = await ask('/orders/441');
  assert.ok([401, 403].includes(status), `got ${status}`);
});

test('an order needs a real amount', { todo: 'a negative amount is accepted' }, async () => {
  const { status } = await ask('/orders', 'POST', { productID: product.productID, username: station.username, quantity: -5 });
  if (status === 201) await ask(`/orders/${(await ask('/orders/441')).json[0].orderID}`, 'DELETE');
  assert.equal(status, 400);
});
