CREATE TABLE "cinemas" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"address" text,
	"phone" varchar(20),
	"website_url" varchar(500),
	"active" boolean DEFAULT true,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "cinemas_name_key" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "movies" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"duration_minutes" integer,
	"rating" text,
	"genres" varchar(50)[],
	"synopsis" text,
	"poster_url" text,
	"trailer_url" text,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	"tmdb_id" integer,
	"vote_average" numeric(3, 1),
	"director" text,
	"country" text,
	"manual_edit" boolean DEFAULT false,
	"is_featured" boolean DEFAULT false,
	CONSTRAINT "movies_title_unique" UNIQUE("title")
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" serial PRIMARY KEY NOT NULL,
	"cinema_id" integer,
	"number" varchar(10) NOT NULL,
	"capacity" integer,
	"format" varchar(50),
	"features" varchar(100)[],
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "rooms_cinema_id_number_key" UNIQUE("cinema_id","number")
);
--> statement-breakpoint
CREATE TABLE "scraping_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"cinema_id" integer,
	"scraping_date" date NOT NULL,
	"screenings_count" integer,
	"status" varchar(20) DEFAULT 'completed',
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "screenings" (
	"id" serial PRIMARY KEY NOT NULL,
	"movie_id" integer,
	"room_id" integer,
	"date" date NOT NULL,
	"time" time NOT NULL,
	"projection_format" varchar(50),
	"language" varchar(20),
	"price" numeric(10, 2),
	"available_seats" integer,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "unique_screening_slot" UNIQUE("room_id","date","time")
);
--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_cinema_id_fkey" FOREIGN KEY ("cinema_id") REFERENCES "public"."cinemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scraping_logs" ADD CONSTRAINT "scraping_logs_cinema_id_fkey" FOREIGN KEY ("cinema_id") REFERENCES "public"."cinemas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screenings" ADD CONSTRAINT "screenings_movie_id_fkey" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screenings" ADD CONSTRAINT "screenings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_screenings_cinema_date" ON "screenings" USING btree ("date","room_id") WHERE (active = true);--> statement-breakpoint
CREATE INDEX "idx_screenings_date" ON "screenings" USING btree ("date");--> statement-breakpoint
CREATE INDEX "idx_screenings_movie_id" ON "screenings" USING btree ("movie_id");--> statement-breakpoint
CREATE INDEX "idx_screenings_room_id" ON "screenings" USING btree ("room_id");