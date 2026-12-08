-- =============================================================================
-- The relays' two direct table accesses (everything else goes through functions).
-- Older Supabase projects grant service_role every table by default; newer ones don't, and
-- there the relay lost its shared budgets and its job log.
-- =============================================================================
grant select on public.provider_usage to service_role;
grant insert on public.generation_jobs to service_role;
