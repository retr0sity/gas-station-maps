-- Starts again from nothing: orders and changed prices are lost.
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS pricedata;
DROP TABLE IF EXISTS gasstations;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS settings;

CREATE TABLE users (
  username TEXT PRIMARY KEY,
  password TEXT NOT NULL,
  email TEXT
);

CREATE TABLE gasstations (
  gasStationID INTEGER PRIMARY KEY,
  gasStationLat REAL,
  gasStationLong REAL,
  fuelCompID INTEGER,
  fuelCompNormalName TEXT,
  gasStationOwner TEXT,
  ddID TEXT,
  ddNormalName TEXT,
  municipalityID TEXT,
  municipalityNormalName TEXT,
  countyID TEXT,
  countyName TEXT,
  gasStationAddress TEXT,
  phone1 TEXT,
  username TEXT REFERENCES users (username) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX stations_by_user ON gasstations (username);

CREATE TABLE pricedata (
  productID INTEGER PRIMARY KEY,
  gasStationID INTEGER REFERENCES gasstations (gasStationID) ON DELETE CASCADE ON UPDATE CASCADE,
  fuelTypeID INTEGER,
  fuelSubTypeID INTEGER,
  fuelNormalName TEXT,
  fuelName TEXT,
  fuelPrice REAL,
  dateUpdated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  isPremium INTEGER
);
CREATE INDEX prices_by_station ON pricedata (gasStationID);
CREATE INDEX prices_by_fuel ON pricedata (fuelTypeID);

CREATE TABLE orders (
  orderID INTEGER PRIMARY KEY AUTOINCREMENT,
  productID INTEGER REFERENCES pricedata (productID) ON DELETE CASCADE ON UPDATE CASCADE,
  username TEXT REFERENCES users (username) ON DELETE CASCADE ON UPDATE CASCADE,
  quantity INTEGER,
  order_when TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX orders_by_product ON orders (productID);

CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO settings VALUES ('token secret', hex(randomblob(32)));
