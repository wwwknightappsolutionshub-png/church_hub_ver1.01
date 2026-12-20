-- Multi-tenant magic link batches: invalidate sibling tokens on consume.
ALTER TABLE "auth_link_tokens" ADD COLUMN "batchId" TEXT;

CREATE INDEX "auth_link_tokens_batchId_purpose_idx" ON "auth_link_tokens"("batchId", "purpose");