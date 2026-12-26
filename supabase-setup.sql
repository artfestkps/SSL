-- Run once in the Supabase SQL Editor, then configure DATABASE_URL on Render.
-- The row contains private admin and manager keys. Never make it publicly readable.
CREATE TABLE IF NOT EXISTS public.ssl_portal_state (
  id smallint PRIMARY KEY CHECK (id = 1),
  payload jsonb NOT NULL
);

ALTER TABLE public.ssl_portal_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ssl_portal_state FROM PUBLIC, anon, authenticated;
