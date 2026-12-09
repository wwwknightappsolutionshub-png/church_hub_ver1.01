-- One active cell minister (leader) per user per church.
-- Clear duplicate leader assignments (keep oldest branch per user per church).
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "churchId", "leaderUserId"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS rn
  FROM "cell_branches"
  WHERE "leaderUserId" IS NOT NULL
)
UPDATE "cell_branches" AS b
SET "leaderUserId" = NULL
FROM ranked AS r
WHERE b."id" = r."id"
  AND r.rn > 1;

CREATE UNIQUE INDEX "cell_branches_church_leader_unique"
ON "cell_branches" ("churchId", "leaderUserId")
WHERE "leaderUserId" IS NOT NULL;