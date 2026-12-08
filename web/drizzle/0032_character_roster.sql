CREATE TABLE "roster_heritage" (
	"account_id" bigint NOT NULL,
	"skill_line" integer NOT NULL,
	"slot_id" bigint,
	"checked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roster_heritage_account_id_skill_line_pk" PRIMARY KEY("account_id","skill_line"),
	CONSTRAINT "roster_heritage_skill_line_check" CHECK ("roster_heritage"."skill_line" > 0)
);
--> statement-breakpoint
CREATE TABLE "roster_slots" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "roster_slots_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"account_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"class" text NOT NULL,
	"profession_1" integer,
	"profession_2" integer,
	"character_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roster_slots_values_check" CHECK (char_length("roster_slots"."class") between 1 and 20 and "roster_slots"."position" >= 0 and ("roster_slots"."profession_1" is null or "roster_slots"."profession_1" > 0) and ("roster_slots"."profession_2" is null or "roster_slots"."profession_2" > 0) and ("roster_slots"."profession_1" is null or "roster_slots"."profession_2" is null or "roster_slots"."profession_1" <> "roster_slots"."profession_2"))
);
--> statement-breakpoint
ALTER TABLE "roster_heritage" ADD CONSTRAINT "roster_heritage_account_id_wow_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wow_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_heritage" ADD CONSTRAINT "roster_heritage_slot_id_roster_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."roster_slots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_slots" ADD CONSTRAINT "roster_slots_account_id_wow_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wow_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_slots" ADD CONSTRAINT "roster_slots_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roster_slots_account_idx" ON "roster_slots" USING btree ("account_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "roster_slots_character_idx" ON "roster_slots" USING btree ("character_id");