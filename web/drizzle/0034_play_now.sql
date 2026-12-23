ALTER TABLE "admin_users" ADD COLUMN "home_layout" jsonb;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN "pinned_pages" jsonb;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "rest_alert_muted" jsonb;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "craft_tracker_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_state" ADD COLUMN "rested_characters" jsonb;