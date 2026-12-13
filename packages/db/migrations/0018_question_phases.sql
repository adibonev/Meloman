-- IF NOT EXISTS: safe to re-run (the shared dev DB got these values before
-- the migration journal did).
ALTER TYPE "public"."game_session_status" ADD VALUE IF NOT EXISTS 'listening' BEFORE 'active';--> statement-breakpoint
ALTER TYPE "public"."game_session_status" ADD VALUE IF NOT EXISTS 'reading' BEFORE 'active';
