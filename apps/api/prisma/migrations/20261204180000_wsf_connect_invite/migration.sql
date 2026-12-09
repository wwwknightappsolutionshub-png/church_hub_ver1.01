CREATE TABLE IF NOT EXISTS "cell_workforce_contacts" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "assignedByUserId" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cell_workforce_contacts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cell_workforce_contacts_branchId_userId_key"
  ON "cell_workforce_contacts"("branchId", "userId");
CREATE INDEX IF NOT EXISTS "cell_workforce_contacts_churchId_userId_idx"
  ON "cell_workforce_contacts"("churchId", "userId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cell_workforce_contacts_churchId_fkey') THEN
    ALTER TABLE "cell_workforce_contacts"
      ADD CONSTRAINT "cell_workforce_contacts_churchId_fkey"
      FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cell_workforce_contacts_branchId_fkey') THEN
    ALTER TABLE "cell_workforce_contacts"
      ADD CONSTRAINT "cell_workforce_contacts_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "cell_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cell_workforce_contacts_userId_fkey') THEN
    ALTER TABLE "cell_workforce_contacts"
      ADD CONSTRAINT "cell_workforce_contacts_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cell_workforce_contacts_assignedByUserId_fkey') THEN
    ALTER TABLE "cell_workforce_contacts"
      ADD CONSTRAINT "cell_workforce_contacts_assignedByUserId_fkey"
      FOREIGN KEY ("assignedByUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "cell_wsf_invites" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "scheduledAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "cell_wsf_invites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cell_wsf_invites_branchId_key" ON "cell_wsf_invites"("branchId");
CREATE INDEX IF NOT EXISTS "cell_wsf_invites_scheduledAt_idx" ON "cell_wsf_invites"("scheduledAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cell_wsf_invites_churchId_fkey') THEN
    ALTER TABLE "cell_wsf_invites"
      ADD CONSTRAINT "cell_wsf_invites_churchId_fkey"
      FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cell_wsf_invites_branchId_fkey') THEN
    ALTER TABLE "cell_wsf_invites"
      ADD CONSTRAINT "cell_wsf_invites_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "cell_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
