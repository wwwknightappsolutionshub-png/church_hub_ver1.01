-- Add Assistant Pastor assignable role (church officers).
INSERT INTO "roles" ("id", "name", "description", "scope", "isSystem")
SELECT gen_random_uuid(), 'ASSISTANT_PASTOR', 'Assistant pastor — church-wide pastoral access below the lead pastor', 'TENANT', false
WHERE NOT EXISTS (SELECT 1 FROM "roles" WHERE "name" = 'ASSISTANT_PASTOR');