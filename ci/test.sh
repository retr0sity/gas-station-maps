#!/bin/bash
# Fills an empty test database with the sample data, starts the PHP version of the API and tests it. Same as on GitHub.
# Needs php, composer, node, and a MySQL or MariaDB server on this computer that allows root without a password.
# It throws away the database "gas_station_test" at the start; other databases are not touched.
set -e
cd "$(dirname "$0")/.."
export MYSQLHOST=127.0.0.1 MYSQLDATABASE=gas_station_test MYSQLUSER=root MYSQLPASSWORD=

node ci/check-repo.js
mysql -h 127.0.0.1 -u root -e "DROP DATABASE IF EXISTS gas_station_test; CREATE DATABASE gas_station_test CHARACTER SET utf8mb4"
for table in users gasstations pricedata orders; do
  mysql -h 127.0.0.1 -u root --default-character-set=utf8mb4 gas_station_test < "prathriadb_$table.sql"
done

[ -f restApi/restApi/vendor/autoload.php ] || composer install --working-dir=restApi/restApi --no-interaction --quiet
php -S 127.0.0.1:8080 -t restApi/restApi/public > /tmp/api.log 2>&1 &
trap "kill $!" EXIT
for i in $(seq 50); do curl -s -o /dev/null http://127.0.0.1:8080/ && break; sleep 0.1; done
API=http://127.0.0.1:8080 API_KIND=php node --test tests/api.test.js || { tail -20 /tmp/api.log; exit 1; }
