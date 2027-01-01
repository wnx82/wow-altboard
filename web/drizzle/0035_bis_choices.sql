CREATE TABLE "character_bis_choices" (
	"character_id" bigint NOT NULL,
	"list" text NOT NULL,
	"slot" text NOT NULL,
	"item_id" integer,
	"enchant_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_bis_choices_character_id_list_slot_pk" PRIMARY KEY("character_id","list","slot"),
	CONSTRAINT "character_bis_choices_list_check" CHECK (char_length("character_bis_choices"."list") between 3 and 80),
	CONSTRAINT "character_bis_choices_slot_check" CHECK (char_length("character_bis_choices"."slot") between 3 and 20),
	CONSTRAINT "character_bis_choices_any_check" CHECK ("character_bis_choices"."item_id" is not null or "character_bis_choices"."enchant_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "character_bis_choices" ADD CONSTRAINT "character_bis_choices_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;