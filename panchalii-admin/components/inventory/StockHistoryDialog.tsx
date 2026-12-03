'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import Modal from '../Modal';
import { apiGet } from '../../lib/api';
import { MOVEMENT_LABELS, REASONS, dateTimeIN, inr, inr2, type Movement, type Pagination, type StockRow } from '../../lib/inventory';

const reasonLabel = (r: string) => REASONS.find((x) => x.value === r)?.label ?? r;

function refLink(m: Movement): { href: string; label: string } | null {
  const ref = m.ref;
  if (!ref?.kind || !ref.code) return null;
  switch (ref.kind) {
    case 'purchase': return { href: `/inventory/purchases/${ref.id}`, label: ref.code };
    case 'order': return { href: `/orders/${ref.id}`, label: ref.code };
    case 'whatsappOrder': return { href: '/whatsapp-orders', label: ref.code };
    case 'count': return { href: `/inventory/counts/${ref.id}`, label: ref.code };
    default: return null;
  }
}

/** Every change to one saree's stock, newest first. */
export default function StockHistoryDialog({ productId, productName, onClose }: { productId: string; productName: string; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['inventory', 'history', productId, page],
    queryFn: () => apiGet<{ product: StockRow; data: Movement[]; pagination: Pagination }>(`/admin/inventory/products/${productId}/history?page=${page}`),
  });
  const p = data?.product;
  const rows = data?.data ?? [];

  return (
    <Modal title={`Stock history`} onClose={onClose} wide>
      <p className="text-secondary font-semibold">{productName}</p>
      {p && (
        <p className="text-xs text-tertiary mb-5">
          {p.sku || 'No SKU'} · {p.stockSet ? `${p.stock} in stock` : 'stock not entered'} · average cost {inr2(p.avgCost)} · value {inr(p.value)}
        </p>
      )}

      {isError && <p className="text-sm text-error">{(error as Error).message}</p>}
      {isLoading && <div className="skeleton h-40" />}
      {!isLoading && !rows.length && !isError && <p className="text-sm text-tertiary py-6">No stock changes yet.</p>}

      {!!rows.length && (
        <div className="overflow-x-auto -mx-6">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted">
              <tr>
                <th className="text-left px-2.5 sm:px-4 py-2 font-semibold text-tertiary">When</th>
                <th className="text-left px-2.5 sm:px-4 py-2 font-semibold text-tertiary">What</th>
                <th className="text-right px-2.5 sm:px-4 py-2 font-semibold text-tertiary">Change</th>
                <th className="text-right px-2.5 sm:px-4 py-2 font-semibold text-tertiary">Stock</th>
                <th className="text-right px-2.5 sm:px-4 py-2 font-semibold text-tertiary hidden sm:table-cell">Cost / piece</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const link = refLink(m);
                const detail = [m.reason && reasonLabel(m.reason), m.note, m.short ? `${m.short} short` : '', m.user?.name && `by ${m.user.name}`].filter(Boolean).join(' · ');
                return (
                  <tr key={m._id} className="border-b border-border last:border-0 align-top">
                    <td className="px-2.5 sm:px-4 py-2.5 text-tertiary sm:whitespace-nowrap">{dateTimeIN(m.createdAt)}</td>
                    <td className="px-2.5 sm:px-4 py-2.5">
                      <p className="text-secondary">
                        {MOVEMENT_LABELS[m.type]}
                        {link && <> · <Link href={link.href} className="text-primary hover:underline break-all sm:break-normal" onClick={onClose}>{link.label}</Link></>}
                      </p>
                      {detail && <p className="text-xs text-tertiary">{detail}</p>}
                      {m.unitPrice != null && <p className="text-xs text-tertiary">Sold at {inr2(m.unitPrice)}</p>}
                    </td>
                    <td className={`px-2.5 sm:px-4 py-2.5 text-right tabular-nums font-semibold ${m.qty > 0 ? 'text-emerald-300' : m.qty < 0 ? 'text-red-300' : 'text-tertiary'}`}>
                      {m.qty > 0 ? `+${m.qty}` : m.qty}
                    </td>
                    <td className="px-2.5 sm:px-4 py-2.5 text-right tabular-nums text-secondary">{m.stockAfter}</td>
                    <td className="px-2.5 sm:px-4 py-2.5 text-right tabular-nums text-tertiary hidden sm:table-cell">{inr2(m.unitCost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data?.pagination && data.pagination.pages > 1 && (
        <div className="flex items-center justify-between pt-4">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>← Newer</button>
          <span className="text-xs text-tertiary">{page} / {data.pagination.pages}</span>
          <button className="btn-ghost" disabled={!data.pagination.hasNext} onClick={() => setPage((x) => x + 1)}>Older →</button>
        </div>
      )}
    </Modal>
  );
}
