-- Introduce a distinct production status for the typesetting stage.
ALTER TYPE "ProductionStatus"
ADD VALUE IF NOT EXISTS 'TYPESETTING' BEFORE 'PROOFS';