#!/usr/bin/env bash
set -euo pipefail

# Script de atualização rápida na VPS Hostinger
APP_DIR="/var/www/beautyroom"

echo "==> Atualizando código da branch main..."
cd "$APP_DIR"
git fetch origin main
git checkout main
git pull --ff-only origin main

echo "==> Instalando dependências e gerando build SvelteKit (adapter-node)..."
cd "$APP_DIR/beautyroom-svelte"
npm ci
npm run build

echo "==> Recarregando aplicação no PM2..."
if pm2 describe beautyroom-web > /dev/null 2>&1; then
  pm2 reload ecosystem.config.cjs --update-env
else
  pm2 start ecosystem.config.cjs
  pm2 save
fi

echo "==> Deploy concluído com sucesso! Status:"
pm2 status beautyroom-web
