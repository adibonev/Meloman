-- IF NOT EXISTS: safe to re-run (the shared dev DB got this value before
-- the migration journal did).
ALTER TYPE "public"."game_session_status" ADD VALUE IF NOT EXISTS 'round_intro';
