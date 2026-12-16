-- CreateEnum
CREATE TYPE "CellReportPackageLevel" AS ENUM ('ZONE', 'DISTRICT', 'PROVINCE');

-- CreateEnum
CREATE TYPE "CellReportPackagePeriod" AS ENUM ('WEEKLY', 'QUARTERLY');

-- CreateEnum
CREATE TYPE "CellReportPackageStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "CellReportPackageItemType" AS ENUM ('BRANCH_REPORT', 'CHILD_PACKAGE');

-- CreateTable
CREATE TABLE "cell_report_packages" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "orgUnitId" TEXT NOT NULL,
    "levelKey" "CellReportPackageLevel" NOT NULL,
    "periodKind" "CellReportPackagePeriod" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" "CellReportPackageStatus" NOT NULL DEFAULT 'DRAFT',
    "summary" JSONB NOT NULL DEFAULT '{}',
    "submittedAt" TIMESTAMP(3),
    "submittedForUserId" TEXT,
    "actorUserId" TEXT,
    "onBehalf" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cell_report_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cell_report_package_items" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "itemType" "CellReportPackageItemType" NOT NULL,
    "branchReportId" TEXT,
    "childPackageId" TEXT,

    CONSTRAINT "cell_report_package_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cell_report_packages_churchId_orgUnitId_periodKind_periodStart_key" ON "cell_report_packages"("churchId", "orgUnitId", "periodKind", "periodStart");

-- CreateIndex
CREATE INDEX "cell_report_packages_churchId_levelKey_periodStart_idx" ON "cell_report_packages"("churchId", "levelKey", "periodStart");

-- CreateIndex
CREATE INDEX "cell_report_packages_churchId_orgUnitId_status_idx" ON "cell_report_packages"("churchId", "orgUnitId", "status");

-- CreateIndex
CREATE INDEX "cell_report_package_items_churchId_packageId_idx" ON "cell_report_package_items"("churchId", "packageId");

-- CreateIndex
CREATE INDEX "cell_report_package_items_churchId_branchReportId_idx" ON "cell_report_package_items"("churchId", "branchReportId");

-- CreateIndex
CREATE INDEX "cell_report_package_items_churchId_childPackageId_idx" ON "cell_report_package_items"("churchId", "childPackageId");

-- AddForeignKey
ALTER TABLE "cell_report_packages" ADD CONSTRAINT "cell_report_packages_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_report_packages" ADD CONSTRAINT "cell_report_packages_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "cell_org_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_report_package_items" ADD CONSTRAINT "cell_report_package_items_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_report_package_items" ADD CONSTRAINT "cell_report_package_items_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "cell_report_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_report_package_items" ADD CONSTRAINT "cell_report_package_items_branchReportId_fkey" FOREIGN KEY ("branchReportId") REFERENCES "cell_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_report_package_items" ADD CONSTRAINT "cell_report_package_items_childPackageId_fkey" FOREIGN KEY ("childPackageId") REFERENCES "cell_report_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;