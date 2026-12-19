-- AlterEnum
ALTER TYPE "CellReportPackageStatus" ADD VALUE 'RETURNED';

-- AlterEnum
ALTER TYPE "CellFormKind" ADD VALUE 'MONTHLY_CELL_REPORT';
ALTER TYPE "CellFormKind" ADD VALUE 'QUARTERLY_CELL_REPORT';

-- AlterTable
ALTER TABLE "cell_report_packages" ADD COLUMN "returnedAt" TIMESTAMP(3),
ADD COLUMN "returnedByUserId" TEXT,
ADD COLUMN "returnReason" TEXT;