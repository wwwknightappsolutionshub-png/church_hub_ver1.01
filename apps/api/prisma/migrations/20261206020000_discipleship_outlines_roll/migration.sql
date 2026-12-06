ALTER TABLE "discipleship_enrollments" ADD COLUMN "studentNumber" TEXT;
ALTER TABLE "discipleship_enrollments" ADD COLUMN "lecturesAttended" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "discipleship_outline_files" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "storagePath" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "discipleship_outline_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "discipleship_outline_files_churchId_classId_idx" ON "discipleship_outline_files"("churchId", "classId");

ALTER TABLE "discipleship_outline_files" ADD CONSTRAINT "discipleship_outline_files_classId_fkey" FOREIGN KEY ("classId") REFERENCES "discipleship_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
