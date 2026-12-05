# Preserved duplicate migration drafts

These two local files were exact copies of migrations already present in
`supabase/migrations` and therefore must not be applied again:

- `duplicate-local-036_open_pools_while_driver_pending.sql` duplicates
  `../migrations/037_open_pools_while_driver_pending.sql`.
- `duplicate-local-037_restore_mandis_schema_cache.sql` duplicates
  `../migrations/038_restore_mandis_schema_cache.sql`.

They are kept here to preserve the existing working-tree files. Supabase only
applies files from `supabase/migrations`.
