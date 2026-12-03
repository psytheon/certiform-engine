-- Newer Supabase projects no longer grant DML on new public tables to service_role
-- by default. The server accesses data only with the service_role key, so grant it
-- explicitly. anon/authenticated stay revoked (see 001_init.sql).
grant select, insert, update, delete on table public.submissions to service_role;
grant select, insert, update, delete on table public.certificates to service_role;
grant select, insert, update, delete on table public.members to service_role;
