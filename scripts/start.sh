#!/bin/sh
# Safe container startup script
set -e

echo "🚀 Starting SevaSetu System Initialization..."

if [ "$RUN_DB_PUSH" = "true" ]; then
  echo "📋 Syncing Database Schema (Prisma)..."
  npx prisma db push
fi

if [ "$RUN_SEED" = "true" ]; then
  echo "🌱 Seeding Database..."
  npx prisma db seed
fi

echo "✅ Initialization complete."

echo "🌐 Starting Next.js Production Server..."
node server.js
