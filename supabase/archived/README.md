# Migraciones archivadas — NO EJECUTAR

## 20261002_portal_security_hardening.sql (retirada 2026-12-13)

Estaba en supabase/migrations/ marcada como NO APLICADA. Si alguien corría
`supabase db push`, reemplazaba las funciones vivas del portal y revertía el
bloqueo escalonado de PIN (2/5/15 minutos) a un bloqueo plano de 5 minutos.
El contenido original queda en el historial de git (commits anteriores al
2026-12-13). No restaurarla a migrations/ ni ejecutarla en producción.
