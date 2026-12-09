-- Cell-scoped teaching uploads. Null branchId remains the church-wide outline.
ALTER TABLE "cell_teaching_resources" ADD COLUMN IF NOT EXISTS "branchId" TEXT;

CREATE INDEX IF NOT EXISTS "cell_teaching_resources_churchId_branchId_idx"
  ON "cell_teaching_resources"("churchId", "branchId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cell_teaching_resources_branchId_fkey'
  ) THEN
    ALTER TABLE "cell_teaching_resources"
      ADD CONSTRAINT "cell_teaching_resources_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "cell_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
