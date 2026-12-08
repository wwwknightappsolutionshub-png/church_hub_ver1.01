-- One active cell minister (leader) per user per church
CREATE UNIQUE INDEX "cell_branches_church_leader_unique"
ON "cell_branches" ("churchId", "leaderUserId")
WHERE "leaderUserId" IS NOT NULL;