'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPatch } from '../../../../lib/api';
import { billDateIN, errorMessage, inr, type Supplier } from '../../../../lib/inventory';
import InventoryHeader from '../../../../components/inventory/InventoryNav';
import SupplierDialog from '../../../../components/inventory/SupplierDialog';

export default function SuppliersPage() {
  const qc = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);

  const { data = [], isLoading } = useQuery({
    queryKey: ['inventory', 'suppliers', showAll ? 'all' : 'active'],
    queryFn: () => apiGet<{ data: Supplier[] }>(`/admin/inventory/suppliers${showAll ? '?all=true' : ''}`).then((r) => r.data),
  });

  const term = text.trim().toLowerCase();
  const rows = term ? data.filter((s) => [s.name, s.city, s.phone, s.gstin].some((v) => v?.toLowerCase().includes(term))) : data;

  const toggleActive = async (s: Supplier) => {
    try {
      await apiPatch(`/admin/inventory/suppliers/${s._id}`, { isActive: !s.isActive });
      toast.success(s.isActive ? `${s.name} hidden from the purchase form` : `${s.name} is active again`);
      qc.invalidateQueries({ queryKey: ['inventory', 'suppliers'] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div>
      <InventoryHeader
        title="Suppliers"
        subtitle="Weavers, wholesalers and mills you buy from, with what you've spent with each."
        actions={<button onClick={() => setEditing('new')} className="btn-primary">+ New supplier</button>}
      />

      <div className="card mb-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <input className="input sm:max-w-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search name, city, phone or GSTIN" aria-label="Search suppliers" />
        <label className="flex items-center gap-2 text-sm text-tertiary cursor-pointer sm:ml-auto">
          <input type="checkbox" className="accent-primary w-4 h-4" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show hidden suppliers
        </label>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted">
            <tr>
              <th className="text-left px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Supplier</th>
              <th className="text-left px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden md:table-cell">Contact</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Bills</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden sm:table-cell">Pieces</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Spent</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden lg:table-cell">Last bill</th>
              <th className="px-2.5 sm:px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 4 }).map((_, i) => (
              <tr key={i} className="border-b border-border"><td colSpan={7} className="px-2.5 sm:px-4 py-3"><div className="skeleton h-8" /></td></tr>
            ))}
            {rows.map((s) => (
              <tr key={s._id} className={`border-b border-border last:border-0 hover:bg-muted/50 transition-colors ${s.isActive ? '' : 'opacity-60'}`}>
                <td className="px-2.5 sm:px-4 py-3">
                  <p className="text-secondary font-semibold">{s.name}{!s.isActive && <span className="badge ml-2 bg-white/5 text-tertiary">Hidden</span>}</p>
                  <p className="text-xs text-tertiary">{[s.city, s.gstin && `GSTIN ${s.gstin}`].filter(Boolean).join(' · ') || '—'}</p>
                </td>
                <td className="px-2.5 sm:px-4 py-3 hidden md:table-cell text-tertiary">{s.phone || '—'}</td>
                <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums">
                  {s.bills ? <Link href={`/inventory/purchases?supplier=${s._id}`} className="text-secondary hover:text-primary">{s.bills}</Link> : <span className="text-tertiary">0</span>}
                </td>
                <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums text-tertiary hidden sm:table-cell">{s.pieces ?? 0}</td>
                <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums text-secondary">{inr(s.spent ?? 0)}</td>
                <td className="px-2.5 sm:px-4 py-3 text-right text-tertiary hidden lg:table-cell">{s.lastBillDate ? billDateIN(s.lastBillDate) : '—'}</td>
                <td className="px-2.5 sm:px-4 py-3">
                  <div className="flex justify-end gap-3 text-xs font-semibold whitespace-nowrap">
                    <button onClick={() => setEditing(s)} className="text-primary hover:underline">Edit</button>
                    <button onClick={() => toggleActive(s)} className="text-tertiary hover:text-secondary hover:underline">{s.isActive ? 'Hide' : 'Show'}</button>
                  </div>
                </td>
              </tr>
            ))}
            {!isLoading && !rows.length && (
              <tr><td colSpan={7} className="px-2.5 sm:px-4 py-12 text-center text-tertiary">{term ? `No supplier matches “${text.trim()}”` : 'No suppliers yet'}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <SupplierDialog
          supplier={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['inventory', 'suppliers'] });
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
