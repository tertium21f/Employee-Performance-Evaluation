#!/bin/sh
set -eu
echo "Applying database migrations..."
./node_modules/.bin/prisma migrate deploy
echo "Starting server..."
exec node server.js
