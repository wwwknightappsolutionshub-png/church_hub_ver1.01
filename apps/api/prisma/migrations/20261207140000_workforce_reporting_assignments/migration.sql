CREATE TABLE IF NOT EXISTS "workforce_reporting_assignments" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "serviceUnitId" TEXT NOT NULL,
    "assignedByUserId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "workforce_reporting_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "workforce_reporting_assignments_churchId_memberId_serviceUnitId_key"
  ON "workforce_reporting_assignments"("churchId", "memberId", "serviceUnitId");
CREATE INDEX IF NOT EXISTS "workforce_reporting_assignments_churchId_idx" ON "workforce_reporting_assignments"("churchId");
CREATE INDEX IF NOT EXISTS "workforce_reporting_assignments_churchId_memberId_idx" ON "workforce_reporting_assignments"("churchId", "memberId");

DO $$ BEGIN
  ALTER TABLE "workforce_reporting_assignments"
    ADD CONSTRAINT "workforce_reporting_assignments_churchId_fkey"
    FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "workforce_reporting_assignments"
    ADD CONSTRAINT "workforce_reporting_assignments_memberId_fkey"
    FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "workforce_reporting_assignments"
    ADD CONSTRAINT "workforce_reporting_assignments_serviceUnitId_fkey"
    FOREIGN KEY ("serviceUnitId") REFERENCES "service_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "workforce_reporting_assignments"
    ADD CONSTRAINT "workforce_reporting_assignments_assignedByUserId_fkey"
    FOREIGN KEY ("assignedByUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "workforce_reporting_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workforce_reporting_assignments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_hub_tenant_isolation ON "workforce_reporting_assignments";
CREATE POLICY church_hub_tenant_isolation ON "workforce_reporting_assignments"
  FOR ALL
  USING (church_hub_tenant_row_allowed("churchId"::text))
  WITH CHECK (church_hub_tenant_row_allowed("churchId"::text));