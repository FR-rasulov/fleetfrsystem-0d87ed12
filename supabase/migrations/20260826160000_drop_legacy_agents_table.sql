-- Drop the legacy agents table — no longer referenced by any UI.
-- Cases.agent_id remains as a bare UUID column (no FK) for backward compat.
-- Shifts.agent_id already lost its FK to agents in an earlier migration.
DROP TABLE public.agents CASCADE;
