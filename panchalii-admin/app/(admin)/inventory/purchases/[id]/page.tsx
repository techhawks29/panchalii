'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPost } from '../../../../../lib/api';
import { billDateIN, dateTimeIN, errorMessage, inr2, type Purchase, type PurchaseItem } from '../../../../../lib/inventory';
import InventoryHeader from '../../../../../components/inventory/InventoryNav';
import Modal from '../../../../../components/Modal';
import { useRefreshStock } from '../../../../../components/inventory/AdjustStockDialog';

const productOf = (i: PurchaseItem) => (typeof i.product === 'object' && i.product ? i.product : null);
const nameOf = (x: { name: string } | string | null | undefined) => (x && typeof x === 'object' ? x.name : '');

export default function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [voiding, setVoiding] = useState(false);

  const { data: p, isLoading, isError, error } = useQuery({
    queryKey: ['inventory', 'purchase', id],
    queryFn: () => apiGet<{ data: Purchase }>(`/admin/inventory/purchases/${id}`).then((r) => r.data),
  });

  if (isLoading) return <div><InventoryHeader title="Purchase" /><div className="card"><div className="skeleton h-64" /></div></div>;
  if (isError || !p) return <div><InventoryHeader title="Purchase" /><p className="text-tertiary">{isError ? (error as Error).message : 'Purchase not found'}</p></div>;

  const supplier = typeof p.supplier === 'object' ? p.supplier : null;
  const drafts = p.items.filter((i) => productOf(i) && !productOf(i)!.isActive);

  return (
    <div>
      <InventoryHeader
        title={p.code}
        subtitle={<>{billDateIN(p.billDate)}{p.billNumber && ` · bill ${p.billNumber}`}{p.supplierName && ` · ${p.supplierName}`}</>}
        actions={
          <>
            <Link href="/inventory/purchases" className="btn-ghost">← Purchases</Link>
            {!p.voidedAt && <Link href={`/inventory/labels?purchase=${p._id}`} className="btn-secondary">Print tags</Link>}
            {!p.voidedAt && <button onClick={() => setVoiding(true)} className="btn-danger">Void</button>}
          </>
        }
      />

      {p.voidedAt && (
        <div className="card border-error/50 mb-6">
          <p className="text-secondary font-semibold">Voided {dateTimeIN(p.voidedAt)}{nameOf(p.voidedBy) && ` by ${nameOf(p.voidedBy)}`}</p>
          <p className="text-sm text-tertiary">Its pieces were taken back out of stock.{p.voidReason && ` Reason: ${p.voidReason}`}</p>
        </div>
      )}

      {drafts.length > 0 && !p.voidedAt && (
        <div className="card border-primary/40 mb-6">
          <p className="text-secondary font-semibold mb-1">New sarees on this bill are drafts</p>
          <p className="text-sm text-tertiary mb-3">They&apos;re hidden from the store. Add photos and a description, then tick “Visible on store”.</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {drafts.map((i) => <li key={productOf(i)!._id}><Link href={`/products/${productOf(i)!._id}/edit`} className="text-primary hover:underline">{i.name}</Link></li>)}
          </ul>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <section className="card p-0 overflow-x-auto" aria-label="Sarees on this bill">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-tertiary">Saree</th>
                  <th className="text-right px-4 py-3 font-semibold text-tertiary">Pieces</th>
                  <th className="text-right px-4 py-3 font-semibold text-tertiary">Cost</th>
                  <th className="text-right px-4 py-3 font-semibold text-tertiary hidden sm:table-cell">GST</th>
                  <th className="text-right px-4 py-3 font-semibold text-tertiary">Landed / piece</th>
                </tr>
              </thead>
              <tbody>
                {p.items.map((i, n) => {
                  const prod = productOf(i);
                  return (
                    <tr key={n} className="border-b border-border last:border-0 align-top">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-12 bg-muted shrink-0 relative overflow-hidden">
                            {prod?.images?.[0] && <Image src={prod.images[0]} alt="" fill sizes="40px" className="object-cover" />}
                          </div>
                          <div className="min-w-0">
                            {prod ? <Link href={`/products/${prod._id}/edit`} className="text-secondary font-semibold hover:text-primary line-clamp-1">{i.name}</Link> : <p className="text-secondary font-semibold">{i.name}</p>}
                            <p className="text-xs text-tertiary"><span className="font-mono">{i.sku || 'No SKU'}</span>{prod && !prod.isActive && <span className="badge ml-2 bg-white/5 text-tertiary">Draft</span>}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-secondary">{i.qty}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-secondary">{inr2(i.unitCost)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-tertiary hidden sm:table-cell whitespace-nowrap">{i.gstRate}% · {inr2(i.gstAmount)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <p className="text-secondary font-semibold">{inr2(Math.round(i.landedCost * 100) / 100)}</p>
                        {i.freightShare > 0 && <p className="text-xs text-tertiary whitespace-nowrap">incl. freight {inr2(Math.round((i.freightShare / i.qty) * 100) / 100)}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {p.billImages.length > 0 && (
            <section className="card" aria-labelledby="photos">
              <h2 id="photos" className="font-display text-2xl text-secondary mb-4">Bill photos</h2>
              <div className="flex flex-wrap gap-3">
                {p.billImages.map((url, n) => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="relative w-28 h-36 border border-border block hover:border-primary">
                    <Image src={url} alt={`Bill photo ${n + 1}`} fill sizes="112px" className="object-cover" />
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-6">
          <section className="card" aria-labelledby="totals">
            <h2 id="totals" className="font-display text-2xl text-secondary mb-4">Totals</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-tertiary">Pieces</dt><dd className="text-secondary tabular-nums">{p.pieces}</dd></div>
              <div className="flex justify-between"><dt className="text-tertiary">Before GST</dt><dd className="text-secondary tabular-nums">{inr2(p.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-tertiary">GST</dt><dd className="text-secondary tabular-nums">{inr2(p.gstTotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-tertiary">Freight</dt><dd className="text-secondary tabular-nums">{inr2(p.freight)}</dd></div>
              <div className="flex justify-between pt-2 border-t border-border font-semibold"><dt className="text-secondary">Bill total</dt><dd className="text-primary tabular-nums">{inr2(p.total)}</dd></div>
            </dl>
            <p className="text-xs text-tertiary mt-4">
              {p.gstClaimable ? 'GST marked as claimable, so it isn’t part of the cost per piece.' : 'GST can’t be claimed on this bill, so it’s included in the cost per piece.'}
            </p>
          </section>

          <section className="card" aria-labelledby="supplier">
            <h2 id="supplier" className="font-display text-2xl text-secondary mb-3">Supplier</h2>
            {supplier ? (
              <div className="text-sm space-y-1">
                <p className="text-secondary font-semibold">{supplier.name}</p>
                {supplier.city && <p className="text-tertiary">{supplier.city}</p>}
                {supplier.phone && <p className="text-tertiary">{supplier.phone}</p>}
                {supplier.gstin && <p className="text-tertiary font-mono">GSTIN {supplier.gstin}</p>}
              </div>
            ) : (
              <p className="text-sm text-tertiary">{p.supplierName || 'No supplier recorded'}</p>
            )}
          </section>

          <section className="card text-sm space-y-1" aria-label="Record">
            <p className="text-tertiary">Recorded {dateTimeIN(p.createdAt)}{nameOf(p.createdBy) && ` by ${nameOf(p.createdBy)}`}</p>
            {p.notes && <p className="text-secondary whitespace-pre-line pt-2">{p.notes}</p>}
          </section>
        </div>
      </div>

      {voiding && <VoidDialog purchase={p} onClose={() => setVoiding(false)} />}
    </div>
  );
}

function VoidDialog({ purchase, onClose }: { purchase: Purchase; onClose: () => void }) {
  const refresh = useRefreshStock();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiPost(`/admin/inventory/purchases/${purchase._id}/void`, { reason: reason.trim() });
      toast.success(`${purchase.code} voided; its pieces are out of stock again`);
      refresh();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Void ${purchase.code}?`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-tertiary">
          This takes the bill&apos;s {purchase.pieces} piece{purchase.pieces === 1 ? '' : 's'} back out of stock and removes it from the purchase reports. Use it for a bill entered by mistake, then record it again correctly.
          Pieces sold since can&apos;t be voided; record an adjustment instead.
        </p>
        <label className="block">
          <span className="label">Reason</span>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. wrong cost entered" autoFocus />
        </label>
        <div className="flex gap-3">
          <button type="submit" className="btn-danger" disabled={saving}>{saving ? 'Voiding…' : 'Void purchase'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Keep it</button>
        </div>
      </form>
    </Modal>
  );
}
