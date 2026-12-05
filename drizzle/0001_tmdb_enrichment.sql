CREATE TABLE "enrichment_proposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"movie_id" integer NOT NULL,
	"kind" varchar(20) NOT NULL,
	"field" varchar(50),
	"current_value" jsonb,
	"proposed_value" jsonb,
	"issue_code" varchar(50),
	"message" text,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enrichment_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"status" varchar(20) DEFAULT 'running' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"processed" integer DEFAULT 0 NOT NULL,
	"backup_url" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"applied_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "movie_changes" (
	"id" serial PRIMARY KEY NOT NULL,
	"movie_id" integer NOT NULL,
	"run_id" integer,
	"field" varchar(50) NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"source" varchar(20) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reverted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "movies" ADD COLUMN "original_language" varchar(10);--> statement-breakpoint
ALTER TABLE "movies" ADD COLUMN "release_date" date;--> statement-breakpoint
ALTER TABLE "movies" ADD COLUMN "tmdb_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrichment_proposals" ADD CONSTRAINT "enrichment_proposals_run_id_enrichment_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."enrichment_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrichment_proposals" ADD CONSTRAINT "enrichment_proposals_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_changes" ADD CONSTRAINT "movie_changes_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movie_changes" ADD CONSTRAINT "movie_changes_run_id_enrichment_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."enrichment_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_enrichment_proposals_run" ON "enrichment_proposals" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "idx_enrichment_proposals_movie" ON "enrichment_proposals" USING btree ("movie_id");--> statement-breakpoint
CREATE INDEX "idx_movie_changes_movie" ON "movie_changes" USING btree ("movie_id");--> statement-breakpoint
CREATE INDEX "idx_movie_changes_run" ON "movie_changes" USING btree ("run_id");