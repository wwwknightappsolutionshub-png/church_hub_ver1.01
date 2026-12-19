ALTER TABLE "follow_ups" ADD COLUMN IF NOT EXISTS "contactPostcode" TEXT;

CREATE INDEX IF NOT EXISTS "follow_ups_churchId_contactPostcode_idx"
  ON "follow_ups"("churchId", "contactPostcode");