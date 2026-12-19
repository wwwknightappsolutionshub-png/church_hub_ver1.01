-- Phase 1: Cell Membership Leads
ALTER TYPE "CelebrationEmailTemplateKind" ADD VALUE 'CELL_WELCOME';

ALTER TABLE "follow_ups"
  ADD COLUMN "contactAddressLine" TEXT,
  ADD COLUMN "contactAddressSource" TEXT,
  ADD COLUMN "cellMembershipLeadAssignedAt" TIMESTAMP(3);