# The API on Cloudflare

The same REST API as the PHP version in `restApi`, for Cloudflare Workers with a D1 (SQLite) database. The free plan is
enough: it does not fall asleep, and the database stays. When the free amount of a day is used up, requests fail until
midnight UTC. It never costs money by itself.

## Try it on your own computer

Needs only [Node.js](https://nodejs.org), no account.

```bash
cd worker
npm install
npm run dev
```

The API is now on http://127.0.0.1:8787, for example http://127.0.0.1:8787/prices-summary/1. `bash ci/test-worker.sh`
runs the tests.

## Put it online

Once, with a free [Cloudflare account](https://dash.cloudflare.com/sign-up):

1. `npx wrangler login`
2. `npx wrangler d1 create gas-station-maps`, and put the `database_id` that it shows in `wrangler.toml`
3. `npm run fill` fills the database with the sample data
4. `npm run deploy` shows the address of the API
5. Put that address in `config.js` on the branch `gh-pages`

After a change in the code only `npm run deploy` is needed. `npm run fill` starts again from the sample data: orders and
changed prices are lost, and everyone has to log in again.

## Addresses

| | | Who |
|---|---|---|
| `POST /login` | `username`, `password`; gives a `token` for one day | everyone |
| `GET /gasstations` | all stations | everyone |
| `GET /gasstations/prices/{fuel}` | prices of one fuel, with their stations | everyone |
| `GET /gasstations/{station}/prices` | prices of one station | everyone |
| `GET /gasstations/{station}/prices/{fuel}` | the same for one fuel | everyone |
| `GET /prices-summary/{fuel}` | highest, lowest and average price | everyone |
| `GET /gasstation/{username}` | the station of an owner | everyone |
| `GET /products/{username}` | the products of an owner | everyone |
| `POST /orders` | `productID`, `quantity` from 1 to 100 | logged in |
| `GET /orders/{station}` | the orders of a station | its owner |
| `DELETE /orders/{order}` | removes an order | the owner of the station |
| `PUT /pricedata/{product}` | `fuelPrice` | the owner of the station |

Send the token as `Authorization: Bearer <token>`.
