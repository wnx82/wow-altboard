CREATE TABLE "shopping_items" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shopping_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"item_id" integer NOT NULL,
	"quantity" integer NOT NULL,
	"source" text,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shopping_items_item_key" UNIQUE("item_id"),
	CONSTRAINT "shopping_items_values_check" CHECK ("shopping_items"."item_id" > 0 and "shopping_items"."quantity" between 1 and 100000 and ("shopping_items"."source" is null or char_length("shopping_items"."source") between 1 and 40))
);
--> statement-breakpoint
ALTER TABLE "checklist_items" ADD COLUMN "source_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "checklist_items_source_key_idx" ON "checklist_items" USING btree ("source_key");