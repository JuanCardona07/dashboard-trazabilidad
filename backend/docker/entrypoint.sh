#!/usr/bin/env sh
set -e

echo "⏳ Verificando conexión a la BD..."
if printf 'select 1;' | npx prisma db execute --stdin >/dev/null 2>&1; then
  echo "✅ BD lista"
else
  echo "⚠️ BD no disponible en la comprobación única — continuaré de todas formas" >&2
fi

echo "⏳ Aplicando migraciones (deploy)…"
if npx prisma migrate deploy >/dev/null 2>&1; then
  echo "✅ Migraciones aplicadas"
else
  echo "⚠️ No se pudieron aplicar migraciones (BD no disponible o error). Se omiten." >&2
fi

if [ "$DO_SEED" = "true" ]; then
  echo "🌱 Ejecutando seed…"
  node prisma/seed.js >/dev/null 2>&1 || echo "⚠️ Seed falló o DB no disponible; se omitió." >&2
fi

echo "🚀 Iniciando servidor…"
exec node server.js
