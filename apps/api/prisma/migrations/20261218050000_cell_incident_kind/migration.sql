CREATE TYPE "CellIncidentKind" AS ENUM ('EVENT', 'WELFARE');

ALTER TABLE "cell_incidents"
  ADD COLUMN "kind" "CellIncidentKind" NOT NULL DEFAULT 'EVENT';