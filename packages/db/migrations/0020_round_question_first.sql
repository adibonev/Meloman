-- IF NOT EXISTS: safe to re-run, like 0018. DEFAULT true keeps every
-- existing round on "question first, answers on the next press".
ALTER TABLE "rounds" ADD COLUMN IF NOT EXISTS "question_first" boolean DEFAULT true NOT NULL;
