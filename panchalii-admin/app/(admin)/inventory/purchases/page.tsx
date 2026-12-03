'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../../../../lib/api';
import { billDateIN, inr, type Paginated, type Purchase, type Supplier } from '../../../../lib/inventory';
import InventoryHeader from '../../../../components/inventory/InventoryNav';

export default function PurchasesPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96" />}>
      <Purchases />
    </Suspense>
  );
}

function Purchases() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  // The supplier lives in the address, so a supplier's bill count always opens that supplier's bills.
  const supplier = params.get('supplier') ?? '';
  const setSupplier = (id: string) => router.replace(id ? `${pathname}?supplier=${id}` : pathname, { scroll: false });
  const [pagedFor, setPagedFor] = useState(supplier);
  if (pagedFor !== supplier) {
    setPagedFor(supplier);
    setPage(1);
  }

  useEffect(() => {
    // Effects run again when you come back to the page, so only a new search goes to page 1.
    if (text.trim() === search) return;
    const t = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [text, search]);

  const suppliers = useQuery({
    queryKey: ['inventory', 'suppliers', 'all'],
    queryFn: () => apiGet<{ data: Supplier[] }>('/admin/inventory/suppliers?all=true').then((r) => r.data),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['inventory', 'purchases', { search, supplier, from, to, page }],
    queryFn: () =>
      apiGet<Paginated<Purchase>>(
        `/admin/inventory/purchases?page=${page}&limit=20&search=${encodeURIComponent(search)}&supplier=${encodeURIComponent(supplier)}&from=${from}&to=${to}`
      ),
    placeholderData: (prev) => prev,
  });

  const rows = data?.data ?? [];
  const pagination = data?.pagination;

  return (
    <div>
      <InventoryHeader
        title="Purchases"
        subtitle="Every bill you record adds its pieces to stock at their landed cost."
        actions={<Link href="/inventory/purchases/new" className="btn-primary">+ Record purchase</Link>}
      />

      <div className="card mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="label">Search</span>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Bill no., supplier, saree, SKU" />
        </label>
        <label className="block">
          <span className="label">Supplier</span>
          <select className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">All suppliers</option>
            {(suppliers.data ?? []).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">From</span>
          <input className="input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        </label>
        <label className="block">
          <span className="label">To</span>
          <input className="input" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        </label>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted">
            <tr>
              <th className="text-left px-4 py-3 font-semibold text-tertiary">Bill</th>
              <th className="text-left px-4 py-3 font-semibold text-tertiary hidden md:table-cell">Supplier</th>
              <th className="text-right px-4 py-3 font-semibold text-tertiary">Pieces</th>
              <th className="text-right px-4 py-3 font-semibold text-tertiary hidden lg:table-cell">Before GST</th>
              <th className="text-right px-4 py-3 font-semibold text-tertiary hidden lg:table-cell">GST</th>
              <th className="text-right px-4 py-3 font-semibold text-tertiary">Total</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 6 }).map((_, i) => (
              <tr key={i} className="border-b border-border"><td colSpan={6} className="px-4 py-3"><div className="skeleton h-8" /></td></tr>
            ))}
            {rows.map((p) => (
              <tr key={p._id} className={`border-b border-border last:border-0 hover:bg-muted/50 transition-colors ${p.voidedAt ? 'opacity-60' : ''}`}>
                <td className="px-4 py-3">
                  <Link href={`/inventory/purchases/${p._id}`} className="font-semibold text-secondary hover:text-primary">{p.code}</Link>
                  {p.voidedAt && <span className="badge ml-2 bg-red-400/10 text-red-300">Voided</span>}
                  <p className="text-xs text-tertiary">{billDateIN(p.billDate)}{p.billNumber && ` · bill ${p.billNumber}`}</p>
                  <p className="text-xs text-tertiary md:hidden">{p.supplierName || 'No supplier'}</p>
                </td>
                <td className="px-4 py-3 hidden md:table-cell text-secondary">{p.supplierName || <span className="text-tertiary">—</span>}</td>
                <td className="px-4 py-3 text-right tabular-nums text-secondary">{p.pieces}</td>
                <td className="px-4 py-3 text-right tabular-nums text-tertiary hidden lg:table-cell">{inr(p.subtotal)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-tertiary hidden lg:table-cell">{inr(p.gstTotal)}</td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-secondary">{inr(p.total)}</td>
              </tr>
            ))}
            {!isLoading && !rows.length && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-tertiary">
                  {search || supplier || from || to ? 'No purchases match these filters' : <>No purchases yet. <Link href="/inventory/purchases/new" className="text-primary hover:underline">Record the first bill</Link></>}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {pagination && pagination.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/50">
            <p className="text-sm text-tertiary">{pagination.total} purchases</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((x) => Math.max(1, x - 1))} disabled={page === 1} className="btn-ghost text-sm py-1 px-3">← Prev</button>
              <span className="text-sm text-tertiary">{page} / {pagination.pages}</span>
              <button onClick={() => setPage((x) => Math.min(pagination.pages, x + 1))} disabled={page === pagination.pages} className="btn-ghost text-sm py-1 px-3">Next →</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
