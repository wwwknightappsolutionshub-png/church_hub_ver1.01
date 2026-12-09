-- CreateTable
CREATE TABLE "church_chop_attendance" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "maleCount" INTEGER NOT NULL DEFAULT 0,
    "femaleCount" INTEGER NOT NULL DEFAULT 0,
    "childrenCount" INTEGER NOT NULL DEFAULT 0,
    "testifiersCount" INTEGER NOT NULL DEFAULT 0,
    "firstTimersCount" INTEGER NOT NULL DEFAULT 0,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "church_chop_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "church_chop_attendance_churchId_meetingDate_idx" ON "church_chop_attendance"("churchId", "meetingDate");

-- CreateIndex
CREATE UNIQUE INDEX "church_chop_attendance_churchId_meetingDate_key" ON "church_chop_attendance"("churchId", "meetingDate");

-- AddForeignKey
ALTER TABLE "church_chop_attendance" ADD CONSTRAINT "church_chop_attendance_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "church_chop_attendance" ADD CONSTRAINT "church_chop_attendance_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;