ALTER TABLE "app_settings" ADD COLUMN "watched_cooldown_spells" jsonb;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "cooldown_notice_minutes" smallint;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_cooldown_notice_check" CHECK ("app_settings"."cooldown_notice_minutes" is null or "app_settings"."cooldown_notice_minutes" between 5 and 1440);