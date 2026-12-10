CREATE TABLE "character_bis_specs" (
	"character_id" bigint PRIMARY KEY NOT NULL,
	"spec" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_bis_specs_spec_check" CHECK (char_length("character_bis_specs"."spec") between 3 and 60)
);
--> statement-breakpoint
CREATE TABLE "wowhead_guides" (
	"key" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"title" text,
	"modified_at" timestamp with time zone,
	"data" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "wowhead_guides_key_check" CHECK (char_length("wowhead_guides"."key") between 3 and 60)
);
--> statement-breakpoint
ALTER TABLE "character_bis_specs" ADD CONSTRAINT "character_bis_specs_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;