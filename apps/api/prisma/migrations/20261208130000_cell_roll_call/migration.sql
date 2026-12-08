-- CreateEnum
CREATE TYPE "CellRollCallStatus" AS ENUM ('PRESENT', 'ABSENT', 'EXCUSED');

-- CreateTable
CREATE TABLE "cell_roll_call_sessions" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cell_roll_call_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cell_roll_call_entries" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" "CellRollCallStatus" NOT NULL,

    CONSTRAINT "cell_roll_call_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cell_roll_call_sessions_churchId_branchId_meetingDate_key" ON "cell_roll_call_sessions"("churchId", "branchId", "meetingDate");

-- CreateIndex
CREATE INDEX "cell_roll_call_sessions_churchId_branchId_idx" ON "cell_roll_call_sessions"("churchId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "cell_roll_call_entries_sessionId_memberId_key" ON "cell_roll_call_entries"("sessionId", "memberId");

-- CreateIndex
CREATE INDEX "cell_roll_call_entries_churchId_memberId_idx" ON "cell_roll_call_entries"("churchId", "memberId");

-- AddForeignKey
ALTER TABLE "cell_roll_call_sessions" ADD CONSTRAINT "cell_roll_call_sessions_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_roll_call_sessions" ADD CONSTRAINT "cell_roll_call_sessions_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "cell_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_roll_call_sessions" ADD CONSTRAINT "cell_roll_call_sessions_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_roll_call_entries" ADD CONSTRAINT "cell_roll_call_entries_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_roll_call_entries" ADD CONSTRAINT "cell_roll_call_entries_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "cell_roll_call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cell_roll_call_entries" ADD CONSTRAINT "cell_roll_call_entries_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;