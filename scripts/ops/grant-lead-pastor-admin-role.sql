-- Backfill: lead platform PASTOR missing ADMIN user role (not ASSISTANT_PASTOR).
-- Replace :user_id with users.id, then user must re-login.

INSERT INTO "user_roles" ("userId", "roleId")
SELECT :user_id, r.id
FROM roles r
WHERE r.name = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM "user_roles" ur
    JOIN roles pr ON pr.id = ur."roleId"
    WHERE ur."userId" = :user_id AND pr.name = 'ADMIN'
  );

-- Optional: align member profile roles when userId is linked on members
UPDATE members m
SET roles = (
  SELECT ARRAY(
    SELECT DISTINCT unnest(m.roles || ARRAY['ADMIN', 'PASTOR']::text[])
  )
)
WHERE m."userId" = :user_id
  AND NOT ('ADMIN' = ANY (m.roles));