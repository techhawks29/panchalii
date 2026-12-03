'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import Modal from '../Modal';
import { apiPost } from '../../lib/api';
import { REASONS, errorMessage, inr2, type StockRow } from '../../lib/inventory';

export type StockTarget = Pick<StockRow, '_id' | 'name' | 'sku' | 'stock' | 'stockSet' | 'avgCost'>;
type Mode = 'opening' | 'add' | 'remove' | 'set';

const MODE_LABELS: Record<Mode, string> = { opening: 'Opening stock', add: 'Add', remove: 'Remove', set: 'Set to' };

/** Refresh everything that shows stock after a change. */
export function useRefreshStock() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['inventory'] });
    qc.invalidateQueries({ queryKey: ['admin-products'] });
    qc.invalidateQueries({ queryKey: ['admin-product'] });
    qc.invalidateQueries({ queryKey: ['analytics'] });
  };
}

/**
 * Enter a saree's opening stock (with its cost), or adjust stock that's already entered:
 * pieces damaged, lost, given away, or a correction. Every change shows in the stock history.
 */
export default function AdjustStockDialog({
  product,
  trackingEnabled,
  onClose,
}: {
  product: StockTarget;
  trackingEnabled: boolean;
  onClose: () => void;
}) {
  const refresh = useRefreshStock();
  // Opening stock can be entered until tracking starts; after that only for a saree that has none yet.
  const openingAllowed = !trackingEnabled || !product.stockSet;
  const modes: Mode[] = [...(openingAllowed ? ['opening' as const] : []), ...(product.stockSet ? (['add', 'remove', 'set'] as const) : [])];

  const [mode, setMode] = useState<Mode>(openingAllowed ? 'opening' : 'remove');
  const [qty, setQty] = useState(mode === 'opening' && product.stockSet ? String(product.stock) : '');
  const [cost, setCost] = useState(product.avgCost != null ? String(Math.round(product.avgCost * 100) / 100) : '');
  const [reason, setReason] = useState<string>('damaged');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const n = qty === '' ? NaN : Number(qty);
  const valid = Number.isInteger(n) && (mode === 'add' || mode === 'remove' ? n >= 1 : n >= 0) && (mode !== 'remove' || n <= product.stock);
  const costValue = cost.trim() === '' ? null : Number(cost);
  const costValid = costValue === null || (Number.isFinite(costValue) && costValue >= 0);
  const after = !Number.isInteger(n) ? null : mode === 'add' ? product.stock + n : mode === 'remove' ? product.stock - n : n;

  const switchMode = (m: Mode) => {
    setMode(m);
    setQty(m === 'opening' && product.stockSet ? String(product.stock) : m === 'set' ? String(product.stock) : '');
    setReason(m === 'set' ? 'correction' : m === 'add' ? 'correction' : 'damaged');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !costValid) return;
    setSaving(true);
    try {
      const res = mode === 'opening'
        ? await apiPost<{ data: { stock: number } }>('/admin/inventory/opening', { productId: product._id, qty: n, unitCost: costValue })
        : await apiPost<{ data: { stock: number } }>('/admin/inventory/adjust', {
            productId: product._id,
            mode: mode === 'set' ? 'set' : 'change',
            qty: mode === 'remove' ? -n : n,
            reason,
            note: note.trim(),
          });
      toast.success(`${product.name}: ${res.data.stock} in stock`);
      refresh();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Stock" onClose={onClose}>
      <p className="text-secondary font-semibold">{product.name}</p>
      <p className="text-xs text-tertiary mb-5">
        {product.sku || 'No SKU'} · {product.stockSet ? `${product.stock} in stock` : 'stock not entered yet'}
        {product.avgCost != null && ` · average cost ${inr2(product.avgCost)}`}
      </p>

      {modes.length > 1 && (
        <div className="flex flex-wrap gap-px bg-border border border-border mb-5" role="radiogroup" aria-label="What to do">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => switchMode(m)}
              className={`flex-1 px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${mode === m ? 'bg-primary text-ink' : 'bg-card text-tertiary hover:text-secondary'}`}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="space-y-4">
        {mode === 'opening' ? (
          <>
            <p className="text-sm text-tertiary">Count the pieces you have now and enter what one piece cost you. Leave the cost blank if you don&apos;t know it; reports will flag it as missing.</p>
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="label">Pieces in hand</span>
                <input className="input" type="number" inputMode="numeric" min={0} step={1} value={qty} onChange={(e) => setQty(e.target.value)} autoFocus required />
              </label>
              <label className="block">
                <span className="label">Cost per piece (₹)</span>
                <input className="input" type="number" inputMode="decimal" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Optional" />
              </label>
            </div>
            {!costValid && <p className="text-xs text-error">Cost must be a number, 0 or more.</p>}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="label">{mode === 'set' ? 'Stock should be' : mode === 'add' ? 'Pieces to add' : 'Pieces to remove'}</span>
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={mode === 'set' ? 0 : 1}
                  max={mode === 'remove' ? product.stock : undefined}
                  step={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  autoFocus
                  required
                />
              </label>
              <label className="block">
                <span className="label">Reason</span>
                <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                  {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="label">Note</span>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Optional, e.g. stain on the pallu" />
            </label>
            {mode === 'add' && <p className="text-xs text-tertiary">Bought new pieces? Record a purchase instead, so the cost and supplier are kept.</p>}
            {mode === 'remove' && Number.isInteger(n) && n > product.stock && <p className="text-xs text-error">Only {product.stock} in stock.</p>}
          </>
        )}

        {after != null && valid && (
          <p className="text-sm text-secondary">
            Stock: <span className="tabular-nums">{product.stockSet ? product.stock : '—'}</span> → <strong className="tabular-nums">{after}</strong>
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <button type="submit" className="btn-primary" disabled={!valid || !costValid || saving}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
