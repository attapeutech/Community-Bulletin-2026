ALTER TABLE "screen_devices" ADD COLUMN "assigned_by" text;--> statement-breakpoint
ALTER TABLE "screen_devices" ADD COLUMN "showing_since" timestamp;--> statement-breakpoint
ALTER TABLE "screen_devices" ADD COLUMN "signed_in" boolean DEFAULT false NOT NULL;