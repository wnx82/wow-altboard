CREATE TABLE "character_cooldowns" (
	"character_id" bigint NOT NULL,
	"spell_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"machine_id" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_cooldowns_character_id_spell_id_pk" PRIMARY KEY("character_id","spell_id")
);
--> statement-breakpoint
CREATE TABLE "cooldown_group_labels" (
	"label" text PRIMARY KEY NOT NULL,
	"group_id" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cooldown_groups" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cooldown_groups_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"label" text NOT NULL,
	"duration_seconds" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cooldown_groups_duration_check" CHECK ("cooldown_groups"."duration_seconds" is null or "cooldown_groups"."duration_seconds" > 0)
);
--> statement-breakpoint
CREATE TABLE "cooldown_imports" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cooldown_imports_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"account_id" bigint NOT NULL,
	"machine_id" bigint NOT NULL,
	"sync_run_id" bigint,
	"file_hash" text NOT NULL,
	"file_modified_at" timestamp with time zone NOT NULL,
	"addon_version" text,
	"characters_count" integer NOT NULL,
	"cooldowns_count" integer NOT NULL,
	"uses_created" integer NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cooldown_imports_account_machine_file_key" UNIQUE("account_id","machine_id","file_hash")
);
--> statement-breakpoint
CREATE TABLE "cooldown_spells" (
	"spell_id" integer PRIMARY KEY NOT NULL,
	"group_id" bigint NOT NULL,
	"icon" integer,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cooldown_uses" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cooldown_uses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"character_id" bigint NOT NULL,
	"spell_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"machine_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cooldown_uses_character_spell_expires_key" UNIQUE("character_id","spell_id","expires_at")
);
--> statement-breakpoint
ALTER TABLE "character_cooldowns" ADD CONSTRAINT "character_cooldowns_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_cooldowns" ADD CONSTRAINT "character_cooldowns_spell_id_cooldown_spells_spell_id_fk" FOREIGN KEY ("spell_id") REFERENCES "public"."cooldown_spells"("spell_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_cooldowns" ADD CONSTRAINT "character_cooldowns_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_group_labels" ADD CONSTRAINT "cooldown_group_labels_group_id_cooldown_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."cooldown_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_imports" ADD CONSTRAINT "cooldown_imports_account_id_wow_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wow_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_imports" ADD CONSTRAINT "cooldown_imports_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_imports" ADD CONSTRAINT "cooldown_imports_sync_run_id_sync_runs_id_fk" FOREIGN KEY ("sync_run_id") REFERENCES "public"."sync_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_spells" ADD CONSTRAINT "cooldown_spells_group_id_cooldown_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."cooldown_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_uses" ADD CONSTRAINT "cooldown_uses_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_uses" ADD CONSTRAINT "cooldown_uses_spell_id_cooldown_spells_spell_id_fk" FOREIGN KEY ("spell_id") REFERENCES "public"."cooldown_spells"("spell_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cooldown_uses" ADD CONSTRAINT "cooldown_uses_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "character_cooldowns_spell_idx" ON "character_cooldowns" USING btree ("spell_id");--> statement-breakpoint
CREATE INDEX "cooldown_group_labels_group_idx" ON "cooldown_group_labels" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "cooldown_imports_account_modified_idx" ON "cooldown_imports" USING btree ("account_id","file_modified_at");--> statement-breakpoint
CREATE INDEX "cooldown_spells_group_idx" ON "cooldown_spells" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "cooldown_uses_character_expires_idx" ON "cooldown_uses" USING btree ("character_id","expires_at");--> statement-breakpoint
CREATE INDEX "cooldown_uses_spell_idx" ON "cooldown_uses" USING btree ("spell_id");