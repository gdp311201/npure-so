-- ============================================================
-- FIX MIGRATION: Add 'retur' clause to chk_qty_nonzero
-- NPURE SO — stock_transactions
-- Date: 2026-12-15
-- ============================================================
-- PROBLEM: chk_qty_nonzero is a COMBO type+qty CHECK constraint:
--   ((type='initial_stock' AND qty>=0) OR (type='sell_in' AND qty>0)
--    OR (type='sell_out' AND qty>0) OR (type='adjustment' AND qty<>0))
-- It had NO clause for type='retur', so EVERY retur insert failed
-- the constraint regardless of qty value (even qty=3 was rejected).
--
-- This was missed by the earlier migration (20261215000000_add_retur_type.sql)
-- because the schema SQL file showed chk_qty_nonzero as just "qty <> 0",
-- but the actual DB had this more complex combo constraint.
--
-- FIX: replace chk_qty_nonzero with a version that includes a retur clause.
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================

BEGIN;

ALTER TABLE public.stock_transactions
  DROP CONSTRAINT IF EXISTS chk_qty_nonzero;

ALTER TABLE public.stock_transactions
  ADD CONSTRAINT chk_qty_nonzero CHECK (
    ((type = 'initial_stock') AND (qty >= 0)) OR
    ((type = 'sell_in')       AND (qty > 0))  OR
    ((type = 'sell_out')      AND (qty > 0))  OR
    ((type = 'adjustment')    AND (qty <> 0)) OR
    ((type = 'retur')         AND (qty > 0))
  );

-- Verify
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.stock_transactions'::regclass
  AND conname = 'chk_qty_nonzero';

COMMIT;
