ALTER TABLE "screenings" DROP CONSTRAINT "unique_screening_slot";--> statement-breakpoint
ALTER TABLE "screenings" ADD CONSTRAINT "unique_screening" UNIQUE("room_id","date","time","movie_id");--> statement-breakpoint
-- Cinemas whose sources never say the room: their only room becomes "General".
UPDATE "rooms" SET "number" = 'General' WHERE "number" = '1' AND "cinema_id" IN (
  SELECT "cinema_id" FROM "rooms" GROUP BY "cinema_id" HAVING count(*) = 1
);
