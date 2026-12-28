// The API of Πρατήρια Maps on Cloudflare Workers, with a D1 (SQLite) database.
// It has the same addresses and answers as the PHP version in restApi, but it checks who is asking.
import { isPassword } from './password.js';
import { makeToken, readToken } from './token.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Max-Age': '86400',
};
const answer = (data, status = 200) => Response.json(data, { status, headers: CORS });

/** Stops the request with an error that the visitor may see. */
class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Prices as text with three decimals, so that 1.4 is shown as 1.400
const PRICE = `p.productID, p.gasStationID, p.fuelTypeID, p.fuelSubTypeID, p.fuelNormalName, p.fuelName,
  printf('%.3f', p.fuelPrice) AS fuelPrice, p.dateUpdated, p.isPremium`;

const routes = [
  ['GET', '/', () => ({ message: 'Πρατήρια Maps API' })],

  ['GET', '/gasstations', ({ all }) => all('SELECT * FROM gasstations')],

  ['GET', '/gasstations/prices/:fuel', ({ all, params }) => all(`
    SELECT ${PRICE}, g.gasStationLat, g.gasStationLong, g.gasStationOwner, g.gasStationAddress, g.ddNormalName, g.fuelCompNormalName
    FROM pricedata p JOIN gasstations g ON p.gasStationID = g.gasStationID
    WHERE p.fuelTypeID = ?`, params.fuel)],

  ['GET', '/gasstations/:station/prices', ({ all, params }) =>
    all(`SELECT ${PRICE} FROM pricedata p WHERE p.gasStationID = ?`, params.station)],

  ['GET', '/gasstations/:station/prices/:fuel', ({ all, params }) =>
    all(`SELECT ${PRICE} FROM pricedata p WHERE p.gasStationID = ? AND p.fuelTypeID = ?`, params.station, params.fuel)],

  ['GET', '/prices-summary/:fuel', ({ first, params }) => first(`
    SELECT COUNT(DISTINCT gasStationID) AS gasStationsCount,
      CASE WHEN COUNT(*) > 0 THEN printf('%.3f', MAX(fuelPrice)) END AS maxPrice,
      CASE WHEN COUNT(*) > 0 THEN printf('%.3f', MIN(fuelPrice)) END AS minPrice,
      CASE WHEN COUNT(*) > 0 THEN printf('%.3f', AVG(fuelPrice)) END AS avgPrice
    FROM pricedata WHERE fuelTypeID = ?`, params.fuel)],

  ['GET', '/gasstation/:username', async ({ first, params }) =>
    (await first('SELECT gasStationID FROM gasstations WHERE username = ?', params.username))
      ?? refuse(404, 'No gas station found for the provided username')],

  ['GET', '/products/:username', ({ all, params }) => all(`
    SELECT p.productID, p.fuelName, printf('%.3f', p.fuelPrice) AS fuelPrice
    FROM pricedata p JOIN gasstations g ON p.gasStationID = g.gasStationID
    WHERE g.username = ?`, params.username)],

  ['POST', '/login', async ({ first, body, secret }) => {
    const { username, password } = await body();
    const user = typeof username === 'string' && typeof password === 'string'
      && (await first('SELECT username, password, email FROM users WHERE username = ?', username));
    if (!user || !(await isPassword(password, user.password))) refuse(401, 'Τα στοιχεία σας δεν είναι έγκυρα.');
    const station = await first('SELECT gasStationID FROM gasstations WHERE username = ?', user.username);
    const payload = { username: user.username, isGasStationOwner: Boolean(station) };
    return { user: { username: user.username, email: user.email }, token: await makeToken(payload, await secret()), payload };
  }],

  ['POST', '/orders', async ({ first, run, body, user }) => {
    const { username } = await user();
    const { productID, quantity } = await body();
    if (productID === undefined || quantity === undefined) refuse(400, 'Missing required fields');
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100) refuse(400, 'Η ποσότητα πρέπει να είναι από 1 έως 100.');
    if (!(await first('SELECT productID FROM pricedata WHERE productID = ?', String(productID)))) refuse(400, 'Unknown product');
    // The order belongs to whoever is logged in, whatever the request says
    await run('INSERT INTO orders (productID, username, quantity) VALUES (?, ?, ?)', String(productID), username, amount);
    return answer({ message: 'Order created successfully' }, 201);
  }],

  ['GET', '/orders/:station', async ({ all, params, owner }) => {
    await owner('SELECT username FROM gasstations WHERE gasStationID = ?', params.station);
    return all(`
      SELECT o.orderID, o.quantity, p.fuelName, printf('%.3f', p.fuelPrice) AS fuelPrice, u.email
      FROM orders o JOIN pricedata p ON o.productID = p.productID JOIN users u ON o.username = u.username
      WHERE p.gasStationID = ? ORDER BY o.orderID DESC`, params.station);
  }],

  ['DELETE', '/orders/:order', async ({ run, params, owner }) => {
    await owner(`
      SELECT g.username FROM orders o JOIN pricedata p ON o.productID = p.productID
      JOIN gasstations g ON p.gasStationID = g.gasStationID WHERE o.orderID = ?`, params.order);
    await run('DELETE FROM orders WHERE orderID = ?', params.order);
    return { success: 'Order deleted' };
  }],

  ['PUT', '/pricedata/:product', async ({ run, body, params, owner }) => {
    await owner(`
      SELECT g.username FROM pricedata p JOIN gasstations g ON p.gasStationID = g.gasStationID
      WHERE p.productID = ?`, params.product);
    const price = Number(String((await body()).fuelPrice ?? '').trim().replace(',', '.') || NaN);
    if (!(price > 0 && price < 10)) refuse(400, 'Η τιμή πρέπει να είναι αριθμός από 0 έως 10.');
    await run(`UPDATE pricedata SET fuelPrice = round(?, 3), dateUpdated = datetime('now') WHERE productID = ?`, price, params.product);
    return { message: 'Fuel price updated successfully', fuelPrice: price.toFixed(3) };
  }],
];

function refuse(status, message) {
  throw new Refusal(status, message);
}

function findRoute(method, path) {
  const parts = path.split('/');
  let otherMethod = false;
  for (const [routeMethod, pattern, handler] of routes) {
    const names = pattern.split('/');
    if (names.length !== parts.length || !names.every((n, i) => n.startsWith(':') ? parts[i] : n === parts[i])) continue;
    if (routeMethod !== method) { otherMethod = true; continue; }
    return [handler, Object.fromEntries(names.flatMap((n, i) => (n.startsWith(':') ? [[n.slice(1), decodeURIComponent(parts[i])]] : [])))];
  }
  return refuse(otherMethod ? 405 : 404, otherMethod ? 'Method not allowed' : 'Not found');
}

async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const path = new URL(request.url).pathname.replace(/(.)\/$/, '$1');
  const [handler, params] = findRoute(request.method, path);

  const query = (sql, values) => env.DB.prepare(sql).bind(...values);
  const first = (sql, ...values) => query(sql, values).first();
  // Made at random when the database was filled, so nobody has to know it
  const secret = async () => (await first("SELECT value FROM settings WHERE name = 'token secret'")).value;
  const user = async () => {
    const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    return (token && (await readToken(token, await secret()))) || refuse(401, 'Συνδεθείτε πρώτα.');
  };

  const result = await handler({
    params, first, secret, user,
    all: async (sql, ...values) => (await query(sql, values).all()).results,
    run: (sql, ...values) => query(sql, values).run(),
    // Only goes on if the query gives the name of the person who is logged in
    owner: async (sql, ...values) => {
      const { username } = await user();
      const found = (await first(sql, ...values)) ?? refuse(404, 'Not found');
      if (found.username !== username) refuse(403, 'Δεν είναι το πρατήριό σας.');
    },
    body: async () => {
      try {
        const type = request.headers.get('Content-Type') ?? '';
        const data = type.includes('json') ? await request.json() : Object.fromEntries(new URLSearchParams(await request.text()));
        if (data && typeof data === 'object') return data;
      } catch { /* not readable */ }
      return refuse(400, 'The request cannot be read');
    },
  });
  return result instanceof Response ? result : answer(result);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      if (error instanceof Refusal) return answer({ message: error.message }, error.status);
      if (error instanceof URIError) return answer({ message: 'Not found' }, 404);
      console.error(error);
      return answer({ message: 'Something went wrong' }, 500);
    }
  },
};
