CREATE TABLE "category_adjustment" (
	"category_id" uuid NOT NULL,
	"from_month" date NOT NULL,
	"is_adjustment" boolean NOT NULL,
	CONSTRAINT "category_adjustment_category_id_from_month_pk" PRIMARY KEY("category_id","from_month"),
	CONSTRAINT "category_adjustment_month_start" CHECK (EXTRACT(DAY FROM "category_adjustment"."from_month") = 1)
);
--> statement-breakpoint
CREATE TABLE "category_fixed" (
	"category_id" uuid NOT NULL,
	"from_month" date NOT NULL,
	"fixed_cents" bigint,
	"fixed_ct" text,
	CONSTRAINT "category_fixed_category_id_from_month_pk" PRIMARY KEY("category_id","from_month"),
	CONSTRAINT "category_fixed_plain_xor_ct" CHECK (("category_fixed"."fixed_cents" IS NULL) <> ("category_fixed"."fixed_ct" IS NULL)),
	CONSTRAINT "category_fixed_month_start" CHECK (EXTRACT(DAY FROM "category_fixed"."from_month") = 1)
);
--> statement-breakpoint
ALTER TABLE "category_adjustment" ADD CONSTRAINT "category_adjustment_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_fixed" ADD CONSTRAINT "category_fixed_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE cascade ON UPDATE no action;