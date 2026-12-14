-- ============================================================
-- MIGRATION: Add 'retur' transaction type to stock_transactions
-- NPURE SO — return-to-supplier stock movement
-- Date: 2026-12-15
-- ============================================================
-- Adds 'retur' as a new stock movement type.
-- Stock impact: retur REDUCES stock.
--   qty is stored as a POSITIVE integer (units returned to supplier);
--   the stock calc functions apply -qty.
-- Distinct from 'adjustment' (which is auto-generated only by Stock Opname).
-- ============================================================
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run (idempotent).
-- ============================================================

BEGIN;

-- 1. Update type CHECK constraint to include 'retur'
ALTER TABLE public.stock_transactions
  DROP CONSTRAINT IF EXISTS stock_transactions_type_check;

ALTER TABLE public.stock_transactions
  ADD CONSTRAINT stock_transactions_type_check
    CHECK (type IN ('initial_stock', 'sell_in', 'sell_out', 'adjustment', 'retur'));

-- 2. Enforce retur qty must be positive (the -qty is applied in calc)
ALTER TABLE public.stock_transactions
  DROP CONSTRAINT IF EXISTS chk_retur_positive;
ALTER TABLE public.stock_transactions
  ADD CONSTRAINT chk_retur_positive
    CHECK (type <> 'retur' OR qty > 0);

-- 3. Update get_current_stock to handle retur (-qty)
CREATE OR REPLACE FUNCTION public.get_current_stock(p_product_id UUID)
RETURNS INTEGER AS $$
  SELECT COALESCE(SUM(
    CASE
      WHEN type = 'initial_stock' THEN qty
      WHEN type = 'sell_in' THEN qty
      WHEN type = 'sell_out' THEN -qty
      WHEN type = 'adjustment' THEN qty
      WHEN type = 'retur' THEN -qty
      ELSE 0
    END
  ), 0)::INTEGER
  FROM public.stock_transactions
  WHERE product_id = p_product_id
    AND is_deleted = false;
$$ LANGUAGE sql STABLE;

COMMENT ON FUNCTION public.get_current_stock IS
  'Calculates current stock = SUM(initial_stock + sell_in - sell_out + adjustment - retur).';

-- 4. Update get_stock_at_date to handle retur (-qty)
CREATE OR REPLACE FUNCTION public.get_stock_at_date(
  p_product_id UUID,
  p_date DATE
) RETURNS INTEGER AS $$
  SELECT COALESCE(SUM(
    CASE
      WHEN type = 'initial_stock' THEN qty
      WHEN type = 'sell_in' THEN qty
      WHEN type = 'sell_out' THEN -qty
      WHEN type = 'adjustment' THEN qty
      WHEN type = 'retur' THEN -qty
      ELSE 0
    END
  ), 0)::INTEGER
  FROM public.stock_transactions
  WHERE product_id = p_product_id
    AND transaction_date <= p_date
    AND is_deleted = false;
$$ LANGUAGE sql STABLE;

COMMENT ON FUNCTION public.get_stock_at_date IS
  'Calculates stock at a given date = SUM(initial_stock + sell_in - sell_out + adjustment - retur) up to that date.';

-- 5. Update DELETE RLS policy to allow retur deletion (for corrections)
DROP POLICY IF EXISTS "stock_tx_delete_all_types" ON public.stock_transactions;
CREATE POLICY "stock_tx_delete_all_types"
  ON public.stock_transactions FOR DELETE TO authenticated
  USING (type IN ('adjustment', 'sell_in', 'sell_out', 'retur'));

-- 6. Verify
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE tablename = 'stock_transactions' AND cmd = 'delete';

COMMIT;
