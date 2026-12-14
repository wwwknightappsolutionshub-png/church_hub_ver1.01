-- CreateTable
CREATE TABLE "user_module_tour_progress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "tourId" TEXT NOT NULL,
    "seenVersion" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_module_tour_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_module_tour_progress_userId_churchId_tourId_key" ON "user_module_tour_progress"("userId", "churchId", "tourId");

-- CreateIndex
CREATE INDEX "user_module_tour_progress_churchId_userId_idx" ON "user_module_tour_progress"("churchId", "userId");

-- AddForeignKey
ALTER TABLE "user_module_tour_progress" ADD CONSTRAINT "user_module_tour_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_module_tour_progress" ADD CONSTRAINT "user_module_tour_progress_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;