-- Normalized phone indexes for church-scoped contact identity (one member / one phone).

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phoneNormalized" TEXT;

CREATE INDEX IF NOT EXISTS "users_churchId_phoneNormalized_idx" ON "users"("churchId", "phoneNormalized");

CREATE TABLE IF NOT EXISTS "member_contact_phones" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_contact_phones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "member_contact_phones_churchId_normalized_key" ON "member_contact_phones"("churchId", "normalized");

CREATE INDEX IF NOT EXISTS "member_contact_phones_churchId_memberId_idx" ON "member_contact_phones"("churchId", "memberId");

ALTER TABLE "member_contact_phones" DROP CONSTRAINT IF EXISTS "member_contact_phones_churchId_fkey";
ALTER TABLE "member_contact_phones" ADD CONSTRAINT "member_contact_phones_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "member_contact_phones" DROP CONSTRAINT IF EXISTS "member_contact_phones_memberId_fkey";
ALTER TABLE "member_contact_phones" ADD CONSTRAINT "member_contact_phones_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;