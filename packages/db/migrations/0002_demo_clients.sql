ALTER TABLE "workspace" ADD COLUMN "demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- The sample organisation that scripts/seed.ts adds.
UPDATE "workspace" SET "demo" = true WHERE "organization_id" = '0f1a0000-0000-4000-8000-000000000000';
