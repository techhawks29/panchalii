'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPost, apiPut } from '../../../lib/api';
import {
  STATUS_BADGE,
  errorMessage,
  inr,
  inr2,
  pct,
  type InventorySettings,
  type Kpis,
  type Paginated,
  type StockRow,
} from '../../../lib/inventory';
import InventoryHeader from '../../../components/inventory/InventoryNav';
import ScanButton from '../../../components/inventory/ScanButton';
import AdjustStockDialog, { useRefreshStock } from '../../../components/inventory/AdjustStockDialog';
import StockHistoryDialog from '../../../components/inventory/StockHistoryDialog';
import Modal from '../../../components/Modal';

type Summary = { settings: InventorySettings; kpis: Kpis };

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'low', label: 'Low stock' },
  { value: 'out', label: 'Sold out' },
  { value: 'slow', label: 'Slow movers' },
  { value: 'nocost', label: 'Cost missing' },
  { value: 'unset', label: 'Not entered' },
  { value: 'draft', label: 'Drafts' },
];

const SORTS = [
  { value: 'name', label: 'Name' },
  { value: 'stock', label: 'Stock, lowest first' },
  { value: 'value', label: 'Value, highest first' },
  { value: 'recent', label: 'Recently changed' },
];

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96" />}>
      <InventoryContent />
    </Suspense>
  );
}

function InventoryContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter = FILTERS.some((f) => f.value === params.get('filter')) ? params.get('filter')! : 'all';

  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('name');
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState<StockRow | null>(null);
  const [historyOf, setHistoryOf] = useState<StockRow | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // A new filter starts at page 1, whether it came from a chip here or a link on the dashboard.
  const [pagedFor, setPagedFor] = useState(filter);
  if (pagedFor !== filter) {
    setPagedFor(filter);
    setPage(1);
  }

  useEffect(() => {
    // Effects run again when you come back to the page, so only a new search goes to page 1.
    if (text.trim() === search) return;
    const t = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [text, search]);

  const setFilter = (value: string) => router.replace(value === 'all' ? pathname : `${pathname}?filter=${value}`, { scroll: false });

  const summaryQuery = useQuery({
    queryKey: ['inventory', 'summary'],
    queryFn: () => apiGet<{ data: Summary }>('/admin/inventory/summary').then((r) => r.data),
  });
  const listQuery = useQuery({
    queryKey: ['inventory', 'products', { search, filter, sort, page }],
    queryFn: () =>
      apiGet<Paginated<StockRow>>(`/admin/inventory/products?page=${page}&limit=25&filter=${filter}&sort=${sort}&search=${encodeURIComponent(search)}`),
    placeholderData: (prev) => prev,
  });

  const settings = summaryQuery.data?.settings;
  const k = summaryQuery.data?.kpis;
  const rows = listQuery.data?.data ?? [];
  const pagination = listQuery.data?.pagination;

  return (
    <div>
      <InventoryHeader
        title="Stock"
        subtitle={settings?.trackingEnabled ? 'Orders take stock out automatically and the store shows sold out at 0.' : 'Tracking is off: the store ignores these numbers until you start tracking.'}
        actions={
          <>
            <button onClick={() => setSettingsOpen(true)} className="btn-ghost">Settings</button>
            <Link href="/inventory/purchases/new" className="btn-primary">+ Record purchase</Link>
          </>
        }
      />

      {settings && k && !settings.trackingEnabled && <SetupSteps kpis={k} onShowUnset={() => setFilter('unset')} />}

      {/* Figures */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-border border border-border mb-6">
        <Stat label="Stock value at cost" value={k ? inr(k.valueAtCost) : null} sub={k ? `${k.pieces} pieces · ${k.sarees} sarees` : ''} />
        <Stat
          label="Value at selling price"
          value={k ? inr(k.valueAtPrice) : null}
          sub={k && k.valueAtPrice ? (k.costMissing ? 'At today’s prices' : `${pct(1 - k.valueAtCost / k.valueAtPrice)} margin if all sold`) : ' '}
        />
        <Stat
          label="Low stock · sold out"
          value={k ? `${k.lowStock} · ${k.soldOut}` : null}
          sub={<span className="flex gap-3"><button className="hover:underline" onClick={() => setFilter('low')}>Low</button><button className="hover:underline" onClick={() => setFilter('out')}>Sold out</button></span>}
        />
        <Stat
          label="Slow movers"
          value={k ? k.slow : null}
          sub={<button className="hover:underline" onClick={() => setFilter('slow')}>No sale in {settings?.slowAfterDays ?? 90} days</button>}
        />
      </div>
      {k && k.costMissing > 0 && (
        <p className="text-sm text-amber-300 mb-6">
          {k.costMissing} saree{k.costMissing === 1 ? ' has' : 's have'} stock without a cost, so the value above leaves {k.costMissing === 1 ? 'it' : 'them'} out.{' '}
          <button className="underline" onClick={() => setFilter('nocost')}>Show</button>
        </p>
      )}

      {/* Controls */}
      <div className="card mb-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search by name or SKU, or scan a tag"
            className="input sm:max-w-md"
            aria-label="Search sarees"
            spellCheck={false}
          />
          <ScanButton onScan={(code) => setText(code)} />
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className="input sm:w-56 sm:ml-auto" aria-label="Sort by">
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              aria-pressed={filter === f.value}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${filter === f.value ? 'bg-primary text-ink' : 'border border-border text-tertiary hover:border-primary hover:text-secondary'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Stock table */}
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted">
            <tr>
              <th className="text-left px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Saree</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary">Stock</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden md:table-cell">Avg cost</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden md:table-cell">Price</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden lg:table-cell">Margin</th>
              <th className="text-right px-2.5 sm:px-4 py-3 font-semibold text-tertiary hidden lg:table-cell">Value</th>
              <th className="px-2.5 sm:px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {listQuery.isLoading && Array.from({ length: 8 }).map((_, i) => (
              <tr key={i} className="border-b border-border">
                <td className="px-2.5 sm:px-4 py-3" colSpan={7}><div className="skeleton h-10 w-full" /></td>
              </tr>
            ))}
            {rows.map((p) => {
              const badge = STATUS_BADGE[p.status];
              return (
                <tr key={p._id} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors">
                  <td className="px-2.5 sm:px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-12 bg-muted overflow-hidden shrink-0 relative">
                        {p.image && <Image src={p.image} alt="" fill sizes="40px" className="object-cover" />}
                      </div>
                      <div className="min-w-0">
                        <Link href={`/products/${p._id}/edit`} className="font-semibold text-secondary hover:text-primary line-clamp-2 sm:line-clamp-1">{p.name}</Link>
                        <p className="text-xs text-tertiary">
                          <span className="font-mono">{p.sku || 'No SKU'}</span>
                          {p.category && ` · ${p.category}`}
                          {!p.isActive && <span className="badge ml-2 bg-white/5 text-tertiary">Draft</span>}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-2.5 sm:px-4 py-3 text-right whitespace-nowrap">
                    <p className="font-semibold text-secondary tabular-nums">{p.stockSet ? p.stock : '—'}</p>
                    <span className={`badge ${badge.className}`}>{badge.label}</span>
                  </td>
                  <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums hidden md:table-cell">
                    {p.avgCost == null ? <span className="text-amber-300 text-xs">{p.stock > 0 ? 'Cost missing' : '—'}</span> : <span className="text-secondary">{inr2(p.avgCost)}</span>}
                  </td>
                  <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums text-secondary hidden md:table-cell">{inr(p.price)}</td>
                  <td className={`px-2.5 sm:px-4 py-3 text-right tabular-nums hidden lg:table-cell ${p.margin != null && p.margin < 0 ? 'text-red-300' : 'text-tertiary'}`}>{pct(p.margin)}</td>
                  <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums text-secondary hidden lg:table-cell">{p.value == null ? '—' : inr(p.value)}</td>
                  <td className="px-2.5 sm:px-4 py-3">
                    <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3 text-xs font-semibold whitespace-nowrap">
                      <button onClick={() => setAdjusting(p)} className="text-primary hover:underline">{p.stockSet ? 'Adjust' : 'Enter stock'}</button>
                      <button onClick={() => setHistoryOf(p)} className="text-tertiary hover:text-secondary hover:underline">History</button>
                      {p.sku && <Link href={`/inventory/labels?ids=${p._id}`} className="text-tertiary hover:text-secondary hover:underline hidden sm:inline">Tag</Link>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!listQuery.isLoading && !rows.length && (
              <tr><td colSpan={7} className="px-2.5 sm:px-4 py-12 text-center text-tertiary">{search ? `No saree matches “${search}”` : 'Nothing here'}</td></tr>
            )}
          </tbody>
        </table>
        {pagination && pagination.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/50">
            <p className="text-sm text-tertiary">{pagination.total} sarees</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((x) => Math.max(1, x - 1))} disabled={page === 1} className="btn-ghost text-sm py-1 px-3">← Prev</button>
              <span className="text-sm text-tertiary">{page} / {pagination.pages}</span>
              <button onClick={() => setPage((x) => Math.min(pagination.pages, x + 1))} disabled={page === pagination.pages} className="btn-ghost text-sm py-1 px-3">Next →</button>
            </div>
          </div>
        )}
      </div>

      {adjusting && <AdjustStockDialog product={adjusting} trackingEnabled={!!settings?.trackingEnabled} onClose={() => setAdjusting(null)} />}
      {historyOf && <StockHistoryDialog productId={historyOf._id} productName={historyOf.name} onClose={() => setHistoryOf(null)} />}
      {settingsOpen && settings && <SettingsDialog settings={settings} notEntered={k?.notEntered ?? 0} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div className="bg-card px-6 py-5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-tertiary">{label}</p>
      {value == null ? <div className="skeleton h-9 w-28 mt-3" /> : <p className="font-display text-4xl text-secondary mt-3 leading-none tabular-nums">{value}</p>}
      <div className="text-xs text-primary/80 mt-3 min-h-4">{sub}</div>
    </div>
  );
}

/** Shown until tracking starts: SKUs, opening stock, then Start tracking. */
function SetupSteps({ kpis, onShowUnset }: { kpis: Kpis; onShowUnset: () => void }) {
  const refresh = useRefreshStock();
  const [busy, setBusy] = useState('');

  const assignSkus = async () => {
    setBusy('skus');
    try {
      const res = await apiPost<{ data: { assigned: number } }>('/admin/inventory/assign-skus');
      toast.success(`${res.data.assigned} SKU${res.data.assigned === 1 ? '' : 's'} assigned`);
      refresh();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(''); }
  };

  const start = async () => {
    if (!confirm('Start tracking? From now on the store shows a saree as sold out when its stock reaches 0, and orders take stock out automatically.')) return;
    setBusy('start');
    try {
      await apiPut('/admin/inventory/settings', { trackingEnabled: true });
      toast.success('Stock tracking is on');
      refresh();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(''); }
  };

  const steps = [
    {
      done: kpis.withoutSku === 0,
      title: 'Give every saree a SKU',
      body: kpis.withoutSku ? `${kpis.withoutSku} saree${kpis.withoutSku === 1 ? ' has' : 's have'} no SKU. The SKU is the code on the barcode tag.` : 'Every saree has a SKU.',
      action: kpis.withoutSku > 0 && <button onClick={assignSkus} disabled={!!busy} className="btn-secondary px-4 py-2">{busy === 'skus' ? 'Assigning…' : 'Assign SKUs'}</button>,
    },
    {
      done: kpis.notEntered === 0,
      title: 'Enter the stock you have now',
      body: kpis.notEntered
        ? `${kpis.notEntered} saree${kpis.notEntered === 1 ? '' : 's'} on the store still need${kpis.notEntered === 1 ? 's' : ''} a count (0 is fine), ideally with the cost per piece.`
        : 'Every saree on the store has its stock entered.',
      action: kpis.notEntered > 0 && (
        <div className="flex flex-wrap gap-2">
          <Link href="/inventory/import" className="btn-secondary px-4 py-2">Import from Excel</Link>
          <button onClick={onShowUnset} className="btn-ghost">Type them in</button>
        </div>
      ),
    },
    {
      done: false,
      title: 'Start tracking',
      body: 'The store then follows real stock: sold out at 0, no overselling, and orders and cancellations update stock by themselves.',
      action: <button onClick={start} disabled={!!busy || kpis.notEntered > 0} className="btn-primary px-4 py-2">{busy === 'start' ? 'Starting…' : 'Start tracking'}</button>,
    },
  ];

  return (
    <section className="card mb-6 border-primary/40" aria-labelledby="setup-title">
      <h2 id="setup-title" className="font-display text-2xl text-secondary mb-1">Set up stock tracking</h2>
      <p className="text-sm text-tertiary mb-5">Three steps. Until you finish, the store keeps working exactly as before.</p>
      <ol className="grid md:grid-cols-3 gap-px bg-border border border-border">
        {steps.map((s, i) => (
          <li key={s.title} className="bg-card p-5 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold ${s.done ? 'bg-emerald-400/15 text-emerald-300' : 'border border-primary/60 text-primary'}`} aria-hidden="true">
                {s.done ? '✓' : i + 1}
              </span>
              <h3 className="font-body text-sm font-semibold text-secondary">{s.title}{s.done && <span className="sr-only"> (done)</span>}</h3>
            </div>
            <p className="text-sm text-tertiary flex-1">{s.body}</p>
            {!s.done && s.action}
          </li>
        ))}
      </ol>
    </section>
  );
}

function SettingsDialog({ settings, notEntered, onClose }: { settings: InventorySettings; notEntered: number; onClose: () => void }) {
  const refresh = useRefreshStock();
  const [tracking, setTracking] = useState(settings.trackingEnabled);
  const [gst, setGst] = useState(settings.gstRegistered);
  const [low, setLow] = useState(String(settings.defaultLowStockAt));
  const [slow, setSlow] = useState(String(settings.slowAfterDays));
  const [prefix, setPrefix] = useState(settings.skuPrefix);
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracking && settings.trackingEnabled && !confirm('Stop tracking? The store will stop following stock: nothing sells out by itself and orders no longer change stock.')) return;
    setSaving(true);
    try {
      await apiPut('/admin/inventory/settings', {
        trackingEnabled: tracking,
        gstRegistered: gst,
        defaultLowStockAt: Number(low),
        slowAfterDays: Number(slow),
        skuPrefix: prefix.trim(),
      });
      toast.success('Settings saved');
      refresh();
      onClose();
    } catch (err) { toast.error(errorMessage(err)); } finally { setSaving(false); }
  };

  return (
    <Modal title="Inventory settings" onClose={onClose}>
      <form onSubmit={save} className="space-y-5">
        <label className="flex gap-3 items-start cursor-pointer">
          <input type="checkbox" className="accent-primary w-4 h-4 mt-0.5" checked={tracking} onChange={(e) => setTracking(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold text-secondary">Track stock</span>
            <span className="block text-xs text-tertiary">The store follows real stock: sold out at 0, and orders take stock out.{!settings.trackingEnabled && notEntered > 0 && ` ${notEntered} saree${notEntered === 1 ? '' : 's'} on the store still need${notEntered === 1 ? 's' : ''} stock entered first.`}</span>
          </span>
        </label>
        <label className="flex gap-3 items-start cursor-pointer">
          <input type="checkbox" className="accent-primary w-4 h-4 mt-0.5" checked={gst} onChange={(e) => setGst(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold text-secondary">Registered for GST</span>
            <span className="block text-xs text-tertiary">When on, new purchase bills start with “GST can be claimed” ticked, so the GST isn&apos;t added to the cost per piece. Each bill can still be changed.</span>
          </span>
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="label">Low stock at</span>
            <input className="input" type="number" min={0} max={1000} step={1} value={low} onChange={(e) => setLow(e.target.value)} required />
            <span className="block text-xs text-tertiary mt-1">pieces or fewer, unless a saree has its own level</span>
          </label>
          <label className="block">
            <span className="label">Slow mover after</span>
            <input className="input" type="number" min={7} max={730} step={1} value={slow} onChange={(e) => setSlow(e.target.value)} required />
            <span className="block text-xs text-tertiary mt-1">days without a sale</span>
          </label>
        </div>
        <label className="block">
          <span className="label">SKU prefix</span>
          <input className="input uppercase" value={prefix} onChange={(e) => setPrefix(e.target.value)} pattern="[A-Za-z0-9]{1,6}" maxLength={6} required />
          <span className="block text-xs text-tertiary mt-1">New SKUs look like {prefix.trim().toUpperCase() || 'PCH'}-00001. Existing SKUs don&apos;t change.</span>
        </label>
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
