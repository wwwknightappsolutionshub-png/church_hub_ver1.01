CREATE TABLE "discipleship_classes" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CLOSED',
  "completedAt" TIMESTAMP(3),
  "completedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "discipleship_classes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "discipleship_classes_churchId_code_key" ON "discipleship_classes"("churchId", "code");
CREATE INDEX "discipleship_classes_churchId_status_idx" ON "discipleship_classes"("churchId", "status");

CREATE TABLE "discipleship_enrollments" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "discipleship_enrollments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "discipleship_enrollments_classId_memberId_key" ON "discipleship_enrollments"("classId", "memberId");
CREATE INDEX "discipleship_enrollments_churchId_memberId_status_idx" ON "discipleship_enrollments"("churchId", "memberId", "status");

CREATE TABLE "discipleship_teachers" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "discipleship_teachers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "discipleship_teachers_classId_userId_key" ON "discipleship_teachers"("classId", "userId");
CREATE INDEX "discipleship_teachers_churchId_userId_idx" ON "discipleship_teachers"("churchId", "userId");

CREATE TABLE "discipleship_lessons" (
  "id" TEXT NOT NULL,
  "churchId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "discipleship_lessons_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "discipleship_lessons_classId_sortOrder_idx" ON "discipleship_lessons"("classId", "sortOrder");

ALTER TABLE "discipleship_classes" ADD CONSTRAINT "discipleship_classes_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discipleship_enrollments" ADD CONSTRAINT "discipleship_enrollments_classId_fkey" FOREIGN KEY ("classId") REFERENCES "discipleship_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discipleship_enrollments" ADD CONSTRAINT "discipleship_enrollments_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discipleship_teachers" ADD CONSTRAINT "discipleship_teachers_classId_fkey" FOREIGN KEY ("classId") REFERENCES "discipleship_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discipleship_teachers" ADD CONSTRAINT "discipleship_teachers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discipleship_lessons" ADD CONSTRAINT "discipleship_lessons_classId_fkey" FOREIGN KEY ("classId") REFERENCES "discipleship_classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
