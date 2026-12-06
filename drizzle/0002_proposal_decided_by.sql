ALTER TABLE "enrichment_proposals" ADD COLUMN "decided_by" varchar(10);--> statement-breakpoint
ALTER TABLE "enrichment_runs" DROP COLUMN "backup_url";