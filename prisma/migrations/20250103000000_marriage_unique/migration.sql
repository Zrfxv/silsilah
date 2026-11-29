-- Remove duplicate marriages of the same couple (keep the oldest id) before adding the unique index.
DELETE FROM "Marriage" a USING "Marriage" b
WHERE a."husbandId" = b."husbandId" AND a."wifeId" = b."wifeId" AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "Marriage_husbandId_wifeId_key" ON "Marriage"("husbandId", "wifeId");
