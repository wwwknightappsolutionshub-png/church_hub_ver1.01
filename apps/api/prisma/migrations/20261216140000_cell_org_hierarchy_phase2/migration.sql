-- CreateEnum
CREATE TYPE "CellOrgLevelKey" AS ENUM ('PROVINCE', 'DISTRICT', 'ZONE');

-- CreateEnum
CREATE TYPE "CellOrgMigrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "cell_org_units" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "levelKey" "CellOrgLevelKey" NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "leaderUserId" TEXT,
    "cellProvinceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cell_org_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cell_org_unit_assistants" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "orgUnitId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cell_org_unit_assistants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cell_org_migrations" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "status" "CellOrgMigrationStatus" NOT NULL DEFAULT 'PENDING',
    "snapshot" JSONB NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "cell_org_migrations_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "cell_branches" ADD COLUMN "zoneOrgUnitId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "cell_org_units_cellProvinceId_key" ON "cell_org_units"("cellProvinceId");

-- CreateIndex
CREATE INDEX "cell_org_units_churchId_parentId_idx" ON "cell_org_units"("churchId", "parentId");

-- CreateIndex
CREATE INDEX "cell_org_units_churchId_levelKey_idx" ON "cell_org_units"("churchId", "levelKey");

-- CreateIndex
CREATE INDEX "cell_org_units_churchId_leaderUserId_idx" ON "cell_org_units"("churchId", "leaderUserId");

-- CreateIndex
CREATE UNIQUE INDEX "cell_org_unit_assistants_orgUnitId_userId_key" ON "cell_org_unit_assistants"("orgUnitId", "userId");

-- CreateIndex
CREATE INDEX "cell_org_unit_assistants_churchId_userId_idx" ON "cell_org_unit_assistants"("churchId", "userId");

-- CreateIndex
CREATE INDEX "cell_org_migrations_churchId_status_idx" ON "cell_org_migrations"("churchId", "status");

-- CreateIndex
CREATE INDEX "cell_branches_churchId_zoneOrgUnitId_idx" ON "cell_branches"("churchId", "zoneOrgUnitId");

-- AddForeignKey
ALTER TABLE "cell_org_units" ADD CONSTRAINT "cell_org_units_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_units" ADD CONSTRAINT "cell_org_units_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "cell_org_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_units" ADD CONSTRAINT "cell_org_units_leaderUserId_fkey" FOREIGN KEY ("leaderUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_units" ADD CONSTRAINT "cell_org_units_cellProvinceId_fkey" FOREIGN KEY ("cellProvinceId") REFERENCES "cell_provinces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_unit_assistants" ADD CONSTRAINT "cell_org_unit_assistants_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_unit_assistants" ADD CONSTRAINT "cell_org_unit_assistants_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "cell_org_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_unit_assistants" ADD CONSTRAINT "cell_org_unit_assistants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_org_migrations" ADD CONSTRAINT "cell_org_migrations_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_branches" ADD CONSTRAINT "cell_branches_zoneOrgUnitId_fkey" FOREIGN KEY ("zoneOrgUnitId") REFERENCES "cell_org_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;