CREATE TYPE "public"."media_type" AS ENUM('image', 'audio', 'video');--> statement-breakpoint
ALTER TYPE "public"."question_type" ADD VALUE 'emoji';--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "media_type" "media_type";--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "option_images" jsonb;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "parent_question_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "sub_index" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "is_wager" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "max_wager" integer;--> statement-breakpoint
ALTER TABLE "answers" ADD COLUMN "wager" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_parent_question_id_questions_id_fk" FOREIGN KEY ("parent_question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "questions_parent_idx" ON "questions" USING btree ("parent_question_id");