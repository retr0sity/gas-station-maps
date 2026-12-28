// Asks the API real questions, with the sample data from the .sql files. Run with: node --test tests/api.test.js
// Needs a running API: see .github/workflows/tests.yml. Only use it with a test database, it changes the data.
// The same tests are for both versions. What the PHP version (API_KIND=php) is known to do wrong is reported there,
// but does not fail the run.
const { test, before } = require('node:test'), assert = require('node:assert/strict');
const API = process.env.API || 'http://127.0.0.1:8787';
const php = process.env.API_KIND === 'php';

async function ask(path, method = 'GET', body, token) {
  const headers = { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) };
  const response = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  let json;
  try { json = JSON.parse(text); } catch { /* some answers are plain text */ }
  return { status: response.status, text, json, headers: response.headers };
}
const login = async (name) => (await ask('/login', 'POST', { username: name, password: name.replace('user', 'pass') })).json.token;

// user1 owns station 441, user2 owns another one, user160 is a customer
let station, product, owner, otherOwner, customer;
before(async () => {
  [owner, otherOwner, customer] = [await login('user1'), await login('user2'), await login('user160')];
  station = (await ask('/gasstations')).json.find((s) => s.gasStationID == 441);
  product = (await ask('/gasstations/441/prices')).json[0];
});

test('gives the gas stations', async () => {
  const { status, json, headers } = await ask('/gasstations');
  assert.equal(status, 200);
  assert.equal(json.length, 158);
  assert.equal(station.fuelCompNormalName, 'AVIN');
  assert.equal(station.gasStationAddress, 'ΒΟΛΟΥ 22-24 ΛΑΡΙΣΑ');
  assert.equal(Number(station.gasStationLat), 39.633742);
  assert.equal(headers.get('Access-Control-Allow-Origin'), '*');
});

test('gives the prices of one station, and of one fuel', async () => {
  const all = (await ask('/gasstations/441/prices')).json;
  assert.ok(all.length > 0 && all.every((p) => p.gasStationID == 441));
  assert.match(String(product.fuelPrice), /^\d\.\d{3}$/);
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
  const none = (await ask('/prices-summary/99')).json;
  assert.equal(Number(none.gasStationsCount), 0);
  assert.equal(none.maxPrice, null);
});

test('finds the station and the products of an owner', async () => {
  assert.equal((await ask(`/gasstation/${station.username}`)).json.gasStationID, 441);
  assert.ok((await ask(`/products/${station.username}`)).json.length > 0);
  assert.equal((await ask('/gasstation/nobody')).status, 404);
});

test('logs in owners and customers, from a form too', async () => {
  const form = new URLSearchParams({ username: 'user1', password: 'pass1' });
  const { token, payload } = await (await fetch(`${API}/login`, { method: 'POST', body: form })).json();
  assert.ok(token);
  assert.equal(payload.isGasStationOwner, true);
  assert.equal((await ask('/login', 'POST', { username: 'user160', password: 'pass160' })).json.payload.isGasStationOwner, false);
});

test('refuses a wrong password, and tricks with quotes', async () => {
  for (const password of ['wrong', '', "' OR '1'='1"]) assert.equal((await ask('/login', 'POST', { username: station.username, password })).status, 401);
});

test('an order can be made, seen and deleted', async () => {
  const count = async () => (await ask('/orders/441', 'GET', undefined, owner)).json.length;
  const start = await count();
  assert.equal((await ask('/orders', 'POST', { productID: product.productID, username: 'user160', quantity: 5 }, customer)).status, 201);
  const [order] = (await ask('/orders/441', 'GET', undefined, owner)).json;
  assert.equal(await count(), start + 1);
  assert.equal(order.quantity, 5);
  assert.equal(order.email, 'email160@gmail.com');
  assert.equal((await ask(`/orders/${order.orderID}`, 'DELETE', undefined, owner)).status, 200);
  assert.equal(await count(), start);
  assert.equal((await ask('/orders/999999999', 'DELETE', undefined, owner)).status, 404);
  assert.equal((await ask('/orders', 'POST', { quantity: 5 }, customer)).status, 400);
});

test('an owner can change a price', async () => {
  const change = (fuelPrice) => ask(`/pricedata/${product.productID}`, 'PUT', { fuelPrice }, owner);
  const read = async () => (await ask('/gasstations/441/prices')).json[0].fuelPrice;
  assert.equal((await change('1.5')).status, 200);
  assert.equal(await read(), '1.500');
  assert.equal((await change(product.fuelPrice)).status, 200);
  assert.equal(await read(), product.fuelPrice);
});

const unchecked = { todo: php && 'the PHP version never checks who is asking' };

test('login does not give the password back', { todo: php && 'the PHP version puts it in the answer and in the token' }, async () => {
  assert.doesNotMatch((await ask('/login', 'POST', { username: 'user1', password: 'pass1' })).text, /password|pass1/);
});

test('nobody can change prices, or read, make or delete orders without logging in', unchecked, async () => {
  const [head, , signature] = owner.split('.');
  const forged = [head, Buffer.from(JSON.stringify({ username: 'user1', exp: 9999999999 })).toString('base64url'), signature].join('.');
  for (const token of [undefined, 'nonsense', forged]) {
    assert.equal((await ask(`/pricedata/${product.productID}`, 'PUT', { fuelPrice: product.fuelPrice }, token)).status, 401);
    assert.equal((await ask('/orders/441', 'GET', undefined, token)).status, 401);
    assert.equal((await ask('/orders/999999999', 'DELETE', undefined, token)).status, 401);
    assert.equal((await ask('/orders', 'POST', {}, token)).status, 401);
  }
});

test('nobody can touch the station of someone else', unchecked, async () => {
  for (const token of [otherOwner, customer]) {
    assert.equal((await ask(`/pricedata/${product.productID}`, 'PUT', { fuelPrice: product.fuelPrice }, token)).status, 403);
    assert.equal((await ask('/orders/441', 'GET', undefined, token)).status, 403);
  }
});

test('an order needs a real amount and a real product', { todo: php && 'the PHP version accepts a negative amount' }, async () => {
  for (const quantity of [-5, 0, 101, 1.5, 'many', null]) {
    const { status } = await ask('/orders', 'POST', { productID: product.productID, username: 'user160', quantity }, customer);
    if (status === 201) await ask(`/orders/${(await ask('/orders/441', 'GET', undefined, owner)).json[0].orderID}`, 'DELETE', undefined, owner);
    assert.equal(status, 400, `quantity ${quantity}`);
  }
  assert.equal((await ask('/orders', 'POST', { productID: 999999, username: 'user160', quantity: 5 }, customer)).status, 400);
});

test('a price must be a normal price', { todo: php && 'the PHP version does not look at it' }, async () => {
  for (const fuelPrice of [-1, 0, 10, 'cheap', '', undefined]) {
    const { status } = await ask(`/pricedata/${product.productID}`, 'PUT', { fuelPrice }, owner);
    if (status === 200) await ask(`/pricedata/${product.productID}`, 'PUT', { fuelPrice: product.fuelPrice }, owner);
    assert.equal(status, 400, `price ${fuelPrice}`);
  }
});
