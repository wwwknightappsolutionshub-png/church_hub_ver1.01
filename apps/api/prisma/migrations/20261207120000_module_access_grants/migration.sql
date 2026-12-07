CREATE TABLE IF NOT EXISTS "module_access_grants" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "moduleKey" TEXT NOT NULL,
    "effect" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "module_access_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "module_access_grants_churchId_subjectType_subjectKey_moduleKey_key"
  ON "module_access_grants"("churchId", "subjectType", "subjectKey", "moduleKey");
CREATE INDEX IF NOT EXISTS "module_access_grants_churchId_idx" ON "module_access_grants"("churchId");

DO $$ BEGIN
  ALTER TABLE "module_access_grants"
    ADD CONSTRAINT "module_access_grants_churchId_fkey"
    FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "module_access_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "module_access_grants" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_hub_tenant_isolation ON "module_access_grants";
CREATE POLICY church_hub_tenant_isolation ON "module_access_grants"
  FOR ALL
  USING (church_hub_tenant_row_allowed("churchId"::text))
  WITH CHECK (church_hub_tenant_row_allowed("churchId"::text));
