'use client';
import { useState } from 'react';
import Modal from '../Modal';

/**
 * Confirms a cancel or refund. If the order's pieces were taken out of stock, staff choose whether
 * they go back on the shelf (like Shopify's Restock option); a damaged return can be left out.
 */
export default function RestockDialog({
  code,
  status,
  stockDeducted,
  busy,
  onConfirm,
  onClose,
}: {
  code: string;
  status: string;
  stockDeducted: boolean;
  busy?: boolean;
  onConfirm: (restock: boolean) => void;
  onClose: () => void;
}) {
  const [restock, setRestock] = useState(true);
  return (
    <Modal title={`Mark ${code} as ${status}?`} onClose={onClose}>
      {stockDeducted ? (
        <label className="flex gap-3 items-start cursor-pointer mb-5">
          <input type="checkbox" className="accent-primary w-4 h-4 mt-0.5" checked={restock} onChange={(e) => setRestock(e.target.checked)} autoFocus />
          <span>
            <span className="block text-sm font-semibold text-secondary">Put the pieces back in stock</span>
            <span className="block text-xs text-tertiary">Untick if a saree came back damaged and can&apos;t be sold again. It&apos;s then recorded as damaged in the stock history.</span>
          </span>
        </label>
      ) : (
        <p className="text-sm text-tertiary mb-5">No stock was taken out for this order, so stock doesn&apos;t change.</p>
      )}
      <div className="flex gap-3">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => onConfirm(stockDeducted ? restock : true)}>
          {busy ? 'Saving…' : `Mark ${status}`}
        </button>
        <button type="button" className="btn-ghost" onClick={onClose}>Back</button>
      </div>
    </Modal>
  );
}
