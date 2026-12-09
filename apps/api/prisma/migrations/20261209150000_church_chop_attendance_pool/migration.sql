-- CreateEnum
CREATE TYPE "ChurchChopPoolSubmissionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- CreateTable
CREATE TABLE "church_chop_attendance_pool" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "maleCount" INTEGER NOT NULL DEFAULT 0,
    "femaleCount" INTEGER NOT NULL DEFAULT 0,
    "childrenCount" INTEGER NOT NULL DEFAULT 0,
    "testifiersCount" INTEGER NOT NULL DEFAULT 0,
    "firstTimersCount" INTEGER NOT NULL DEFAULT 0,
    "submittedByUserId" TEXT NOT NULL,
    "deviceKeyHash" TEXT NOT NULL,
    "status" "ChurchChopPoolSubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "church_chop_attendance_pool_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "church_chop_attendance_pool_churchId_status_idx" ON "church_chop_attendance_pool"("churchId", "status");

-- CreateIndex
CREATE INDEX "church_chop_attendance_pool_churchId_meetingDate_idx" ON "church_chop_attendance_pool"("churchId", "meetingDate");

-- CreateIndex
CREATE INDEX "church_chop_attendance_pool_churchId_submittedByUserId_crea_idx" ON "church_chop_attendance_pool"("churchId", "submittedByUserId", "createdAt");

-- CreateIndex
CREATE INDEX "church_chop_attendance_pool_churchId_deviceKeyHash_createdA_idx" ON "church_chop_attendance_pool"("churchId", "deviceKeyHash", "createdAt");

-- AddForeignKey
ALTER TABLE "church_chop_attendance_pool" ADD CONSTRAINT "church_chop_attendance_pool_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "church_chop_attendance_pool" ADD CONSTRAINT "church_chop_attendance_pool_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "church_chop_attendance_pool" ADD CONSTRAINT "church_chop_attendance_pool_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;