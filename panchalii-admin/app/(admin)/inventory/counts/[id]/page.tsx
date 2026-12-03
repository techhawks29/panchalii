'use client';
import { useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost } from '../../../../../lib/api';
import { dateTimeIN, errorMessage, type StockRow } from '../../../../../lib/inventory';
import InventoryHeader from '../../../../../components/inventory/InventoryNav';
import ProductPicker from '../../../../../components/inventory/ProductPicker';
import Modal from '../../../../../components/Modal';
import { useRefreshStock } from '../../../../../components/inventory/AdjustStockDialog';

interface CountLine {
  product: string;
  name: string;
  sku: string;
  expected: number | null;
  counted: number | null;
  countedAt?: string;
  image: string;
  isActive: boolean;
  current: number;
  stockSet: boolean;
}

interface StockCount {
  _id: string;
  code: string;
  name: string;
  status: 'draft' | 'final';
  lines: CountLine[];
  createdBy?: { name: string };
  createdAt: string;
  finalizedAt?: string;
  finalizedBy?: { name: string };
}

const VIEWS = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'Not counted' },
  { value: 'diff', label: 'Differences' },
] as const;

const diffOf = (l: CountLine) => (l.counted == null ? null : l.counted - (l.expected ?? 0));
const without = (edits: Record<string, string>, key: string) => Object.fromEntries(Object.entries(edits).filter(([k]) => k !== key));

export default function CountDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const refreshStock = useRefreshStock();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [view, setView] = useState<(typeof VIEWS)[number]['value']>('all');
  const [filterText, setFilterText] = useState('');
  const [finalizing, setFinalizing] = useState(false);
  const [lastScanned, setLastScanned] = useState('');

  const { data: count, isLoading, isError, error } = useQuery({
    queryKey: ['inventory', 'count', id],
    queryFn: () => apiGet<{ data: StockCount }>(`/admin/inventory/counts/${id}`).then((r) => r.data),
  });

  const lines = useMemo(() => count?.lines ?? [], [count]);
  const draft = count?.status === 'draft';

  const stats = useMemo(() => {
    const counted = lines.filter((l) => l.counted != null);
    const diffs = counted.filter((l) => diffOf(l) !== 0);
    return { total: lines.length, counted: counted.length, diffs: diffs.length, net: counted.reduce((s, l) => s + (diffOf(l) ?? 0), 0) };
  }, [lines]);

  const visible = useMemo(() => {
    const term = filterText.trim().toLowerCase();
    return lines.filter((l) => {
      if (view === 'todo' && l.counted != null) return false;
      if (view === 'diff' && !diffOf(l)) return false;
      return !term || l.name.toLowerCase().includes(term) || l.sku.toLowerCase().includes(term);
    });
  }, [lines, view, filterText]);

  const save = async (productId: string, counted: number | null) => {
    try {
      await apiPatch(`/admin/inventory/counts/${id}`, { lines: [{ productId, counted }] });
      await qc.invalidateQueries({ queryKey: ['inventory', 'count', id] });
      setEdits((x) => without(x, productId));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const commit = (l: CountLine) => {
    const text = edits[l.product];
    if (text === undefined) return;
    const value = text.trim() === '' ? null : Number(text);
    if (value !== null && !(Number.isInteger(value) && value >= 0)) {
      toast.error('Enter a whole number, 0 or more');
      return;
    }
    if (value === l.counted) {
      setEdits((x) => without(x, l.product));
      return;
    }
    save(l.product, value);
  };

  // Each scan is one piece. The server does the adding, so quick scans (or two people counting) all count.
  const onScan = async (p: StockRow) => {
    setLastScanned(p._id);
    try {
      const res = await apiPatch<{ data: { added: { counted: number }[] } }>(`/admin/inventory/counts/${id}`, { lines: [{ productId: p._id, add: 1 }] });
      setEdits((x) => without(x, p._id));
      toast.success(`${p.name}: ${res.data.added[0].counted} counted`);
      await qc.invalidateQueries({ queryKey: ['inventory', 'count', id] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async () => {
    if (!confirm('Delete this count? Nothing has been changed yet, so stock stays as it is.')) return;
    try {
      await apiDelete(`/admin/inventory/counts/${id}`);
      qc.invalidateQueries({ queryKey: ['inventory', 'counts'] });
      router.push('/inventory/counts');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (isLoading) return <div><InventoryHeader title="Stock count" /><div className="card"><div className="skeleton h-64" /></div></div>;
  if (isError || !count) return <div><InventoryHeader title="Stock count" /><p className="text-tertiary">{isError ? (error as Error).message : 'Not found'}</p></div>;

  return (
    <div>
      <InventoryHeader
        title={count.name}
        subtitle={
          count.status === 'final'
            ? `${count.code} · finalized ${dateTimeIN(count.finalizedAt)}${count.finalizedBy?.name ? ` by ${count.finalizedBy.name}` : ''}`
            : `${count.code} · started ${dateTimeIN(count.createdAt)}${count.createdBy?.name ? ` by ${count.createdBy.name}` : ''}`
        }
        actions={
          <>
            <Link href="/inventory/counts" className="btn-ghost">← Counts</Link>
            {draft && <button onClick={remove} className="btn-ghost text-error">Delete</button>}
            {draft && <button onClick={() => setFinalizing(true)} disabled={!stats.counted} className="btn-primary">Finalize</button>}
          </>
        }
      />

      <div className="grid grid-cols-3 gap-px bg-border border border-border mb-6">
        <div className="bg-card px-5 py-4"><p className="label !mb-1">Counted</p><p className="font-display text-3xl text-secondary tabular-nums">{stats.counted} <span className="text-lg text-tertiary">/ {stats.total}</span></p></div>
        <div className="bg-card px-5 py-4"><p className="label !mb-1">Differences</p><p className={`font-display text-3xl tabular-nums ${stats.diffs ? 'text-amber-300' : 'text-secondary'}`}>{stats.diffs}</p></div>
        <div className="bg-card px-5 py-4"><p className="label !mb-1">Net pieces</p><p className={`font-display text-3xl tabular-nums ${stats.net < 0 ? 'text-red-300' : stats.net > 0 ? 'text-emerald-300' : 'text-secondary'}`}>{stats.net > 0 ? `+${stats.net}` : stats.net}</p></div>
      </div>

      {draft && (
        <div className="card mb-4">
          <p className="label">Scan each piece</p>
          <ProductPicker onPick={onScan} autoFocus placeholder="Scan a tag (or search) to count one piece" />
          <p className="text-xs text-tertiary mt-2">Every scan adds 1 to that saree. You can also type the number in the Counted column.</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              onClick={() => setView(v.value)}
              aria-pressed={view === v.value}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${view === v.value ? 'bg-primary text-ink' : 'border border-border text-tertiary hover:border-primary hover:text-secondary'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <input className="input sm:max-w-xs sm:ml-auto" value={filterText} onChange={(e) => setFilterText(e.target.value)} placeholder="Filter this list" aria-label="Filter sarees" />
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted">
            <tr>
              <th className="text-left px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Saree</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden sm:table-cell">Books</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary w-20 sm:w-36">Counted</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary"><span className="sm:hidden">Diff.</span><span className="hidden sm:inline">Difference</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((l) => {
              const d = diffOf(l);
              const books = l.counted != null ? l.expected ?? 0 : l.current;
              return (
                <tr key={l.product} className={`border-b border-border last:border-0 ${lastScanned === l.product ? 'bg-primary/[0.07]' : ''}`}>
                  <td className="px-2.5 sm:px-4 py-2.5">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className="w-8 h-10 sm:w-9 sm:h-11 bg-muted shrink-0 relative overflow-hidden">
                        {l.image && <Image src={l.image} alt="" fill sizes="36px" className="object-cover" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-secondary line-clamp-2 sm:line-clamp-1">{l.name}</p>
                        <p className="text-xs text-tertiary"><span className="font-mono">{l.sku || 'No SKU'}</span>{!l.stockSet && ' · stock not entered'}{!l.isActive && ' · hidden'}<span className="sm:hidden"> · books {books}</span></p>
                      </div>
                    </div>
                  </td>
                  <td className="px-2.5 sm:px-4 py-2.5 text-right tabular-nums text-tertiary hidden sm:table-cell">
                    {books}
                    {draft && l.counted != null && l.current !== l.expected && <p className="text-[11px]">now {l.current}</p>}
                  </td>
                  <td className="px-2.5 sm:px-4 py-2.5 text-right">
                    {draft ? (
                      <input
                        className="input w-16 sm:w-24 text-right tabular-nums py-1.5 ml-auto"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        value={edits[l.product] ?? (l.counted ?? '')}
                        onChange={(e) => setEdits((x) => ({ ...x, [l.product]: e.target.value }))}
                        onBlur={() => commit(l)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
                        aria-label={`Counted pieces of ${l.name}`}
                        placeholder="—"
                      />
                    ) : (
                      <span className="tabular-nums text-secondary">{l.counted ?? '—'}</span>
                    )}
                  </td>
                  <td className={`px-2.5 sm:px-4 py-2.5 text-right tabular-nums font-semibold ${d == null || d === 0 ? 'text-tertiary' : d < 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                    {d == null ? '—' : d > 0 ? `+${d}` : d === 0 ? '✓' : d}
                  </td>
                </tr>
              );
            })}
            {!visible.length && (
              <tr><td colSpan={4} className="px-2.5 sm:px-4 py-12 text-center text-tertiary">{lines.length ? 'Nothing in this view' : 'Scan a tag to add the first saree'}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {finalizing && (
        <FinalizeDialog
          countId={id}
          stats={stats}
          onClose={() => setFinalizing(false)}
          onDone={() => {
            refreshStock();
            setFinalizing(false);
          }}
        />
      )}
    </div>
  );
}

function FinalizeDialog({ countId, stats, onClose, onDone }: { countId: string; stats: { total: number; counted: number; diffs: number; net: number }; onClose: () => void; onDone: () => void }) {
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      const res = await apiPost<{ data: { changed: number; net: number } }>(`/admin/inventory/counts/${countId}/finalize`);
      toast.success(res.data.changed ? `Stock corrected for ${res.data.changed} saree${res.data.changed === 1 ? '' : 's'}` : 'Count finalized: no differences');
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };
  const uncounted = stats.total - stats.counted;
  return (
    <Modal title="Finalize this count?" onClose={onClose}>
      <ul className="text-sm text-secondary space-y-1 mb-4">
        <li>{stats.counted} saree{stats.counted === 1 ? '' : 's'} counted</li>
        <li>{stats.diffs} with a difference, net {stats.net > 0 ? `+${stats.net}` : stats.net} piece{Math.abs(stats.net) === 1 ? '' : 's'}</li>
        {uncounted > 0 && <li className="text-tertiary">{uncounted} not counted: their stock stays as it is</li>}
      </ul>
      <p className="text-sm text-tertiary mb-5">Each difference is recorded in the saree&apos;s stock history as a count correction. Sales made after a saree was counted are kept. A finalized count can&apos;t be changed.</p>
      <div className="flex gap-3">
        <button onClick={submit} className="btn-primary" disabled={saving}>{saving ? 'Finalizing…' : 'Finalize'}</button>
        <button onClick={onClose} className="btn-ghost">Keep counting</button>
      </div>
    </Modal>
  );
}
