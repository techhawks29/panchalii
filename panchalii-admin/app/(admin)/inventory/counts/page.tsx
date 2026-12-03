'use client';
import { useLayoutEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPost } from '../../../../lib/api';
import { dateIN, errorMessage, type Paginated } from '../../../../lib/inventory';
import InventoryHeader from '../../../../components/inventory/InventoryNav';
import Modal from '../../../../components/Modal';

interface CountSummary {
  _id: string;
  code: string;
  name: string;
  status: 'draft' | 'final';
  lineCount: number;
  countedCount: number;
  differences: number;
  createdBy?: { name: string };
  createdAt: string;
  finalizedAt?: string;
}

export default function CountsPage() {
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  // Next keeps a page you leave, hidden: don't come back to the dialog that started the last count.
  useLayoutEffect(() => () => setCreating(false), []);
  const { data, isLoading } = useQuery({
    queryKey: ['inventory', 'counts', page],
    queryFn: () => apiGet<Paginated<CountSummary>>(`/admin/inventory/counts?page=${page}`),
  });
  const rows = data?.data ?? [];
  const pagination = data?.pagination;

  return (
    <div>
      <InventoryHeader
        title="Stock counts"
        subtitle="Count what's on the shelf and compare it with the books. Finalizing corrects the differences."
        actions={<button onClick={() => setCreating(true)} className="btn-primary">+ New count</button>}
      />

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted">
            <tr>
              <th className="text-left px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Count</th>
              <th className="text-left px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden sm:table-cell">Status</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Counted</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Differences</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden md:table-cell">Started</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 4 }).map((_, i) => (
              <tr key={i} className="border-b border-border"><td colSpan={5} className="px-2.5 sm:px-4 py-3"><div className="skeleton h-8" /></td></tr>
            ))}
            {rows.map((c) => (
              <tr key={c._id} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors">
                <td className="px-2.5 sm:px-4 py-3">
                  <Link href={`/inventory/counts/${c._id}`} className="font-semibold text-secondary hover:text-primary">{c.name}</Link>
                  <p className="text-xs text-tertiary">{c.code}<span className="sm:hidden"> · {c.status === 'final' ? 'Final' : 'In progress'}</span></p>
                </td>
                <td className="px-2.5 sm:px-4 py-3 hidden sm:table-cell">
                  <span className={`badge ${c.status === 'final' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'}`}>
                    {c.status === 'final' ? `Final · ${dateIN(c.finalizedAt)}` : 'In progress'}
                  </span>
                </td>
                <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums text-secondary">{c.countedCount} / {c.lineCount}</td>
                <td className={`px-2.5 sm:px-4 py-3 text-right tabular-nums ${c.differences ? 'text-amber-300' : 'text-tertiary'}`}>{c.differences}</td>
                <td className="px-2.5 sm:px-4 py-3 text-right text-tertiary hidden md:table-cell">{dateIN(c.createdAt)}{c.createdBy?.name && ` · ${c.createdBy.name}`}</td>
              </tr>
            ))}
            {!isLoading && !rows.length && (
              <tr><td colSpan={5} className="px-2.5 sm:px-4 py-12 text-center text-tertiary">No stock counts yet. Counting once a month catches missing or miscounted pieces early.</td></tr>
            )}
          </tbody>
        </table>
        {pagination && pagination.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/50">
            <p className="text-sm text-tertiary">{pagination.total} counts</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((x) => Math.max(1, x - 1))} disabled={page === 1} className="btn-ghost text-sm py-1 px-3">← Prev</button>
              <span className="text-sm text-tertiary">{page} / {pagination.pages}</span>
              <button onClick={() => setPage((x) => Math.min(pagination.pages, x + 1))} disabled={page === pagination.pages} className="btn-ghost text-sm py-1 px-3">Next →</button>
            </div>
          </div>
        )}
      </div>

      {creating && <NewCountDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewCountDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'all' | 'category' | 'empty'>('all');
  const [categoryId, setCategoryId] = useState('');
  const [saving, setSaving] = useState(false);
  const categories = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiGet<{ data: { _id: string; name: string }[] }>('/admin/categories'),
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiPost<{ data: { _id: string } }>('/admin/inventory/counts', {
        name: name.trim(),
        scope,
        ...(scope === 'category' && { categoryId }),
      });
      router.push(`/inventory/counts/${res.data._id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };

  const scopes = [
    { value: 'all', label: 'Every saree', hint: 'All sarees on the store, plus hidden ones that still have stock.' },
    { value: 'category', label: 'One category', hint: 'Count a shelf or section at a time.' },
    { value: 'empty', label: 'Start empty', hint: 'Scan tags as you go; each saree is added when scanned.' },
  ] as const;

  return (
    <Modal title="New stock count" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="label">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Optional, e.g. Silk shelf, December" />
        </label>
        <fieldset className="space-y-2">
          <legend className="label">What to count</legend>
          {scopes.map((s) => (
            <label key={s.value} className={`flex gap-3 items-start p-3 border cursor-pointer ${scope === s.value ? 'border-primary bg-primary/5' : 'border-border'}`}>
              <input type="radio" name="scope" className="accent-primary mt-1" checked={scope === s.value} onChange={() => setScope(s.value)} />
              <span>
                <span className="block text-sm font-semibold text-secondary">{s.label}</span>
                <span className="block text-xs text-tertiary">{s.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {scope === 'category' && (
          <label className="block">
            <span className="label">Category</span>
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
              <option value="">Choose</option>
              {(categories.data?.data ?? []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={saving || (scope === 'category' && !categoryId)}>{saving ? 'Starting…' : 'Start counting'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
