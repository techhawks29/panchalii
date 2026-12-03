'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, downloadFile } from '../../../../lib/api';
import { REASONS, billDateIN, dateIN, errorMessage, inr, inr2, pct, todayIST } from '../../../../lib/inventory';
import InventoryHeader from '../../../../components/inventory/InventoryNav';

type Tab = 'valuation' | 'purchases' | 'profit' | 'slow';
const TABS: { value: Tab; label: string }[] = [
  { value: 'valuation', label: 'Stock value' },
  { value: 'purchases', label: 'Purchases & GST' },
  { value: 'profit', label: 'Profit' },
  { value: 'slow', label: 'Slow movers' },
];

interface Valuation {
  rows: { _id: string; sku: string; name: string; category: string; isActive: boolean; stock: number; avgCost: number | null; valueAtCost: number | null; price: number; valueAtPrice: number; margin: number | null }[];
  totals: { sarees: number; pieces: number; valueAtCost: number; valueAtPrice: number; costMissing: number };
}
interface PurchasesReport {
  range: { from: string; to: string };
  rows: { _id: string; billDate: string; code: string; supplier: string; billNumber: string; pieces: number; subtotal: number; gstTotal: number; freight: number; total: number; gstClaimable: boolean }[];
  totals: { bills: number; pieces: number; subtotal: number; gstTotal: number; gstClaimable: number; freight: number; total: number };
  byRate: { rate: number; taxable: number; gst: number }[];
  bySupplier: { supplier: string; bills: number; pieces: number; total: number }[];
}
interface ProfitReport {
  range: { from: string; to: string };
  rows: { _id: string; name?: string; sku?: string; sold: number; revenue: number; cost: number; profit: number; margin: number | null; costMissing: number }[];
  totals: { sold: number; revenue: number; cost: number; profit: number; margin: number | null; costMissing: number; writeOffCost: number };
  writeOffs: { reason: string; pieces: number; cost: number }[];
}
interface SlowReport {
  days: number;
  rows: { _id: string; sku: string; name: string; isActive: boolean; stock: number; avgCost: number | null; valueAtCost: number | null; price: number; lastSoldAt: string | null; daysSince: number }[];
  totals: { sarees: number; pieces: number; valueAtCost: number };
}

const monthStart = () => `${todayIST().slice(0, 8)}01`;
const writeOffLabel = (r: string) => (r === 'count' ? 'Missing at a stock count' : REASONS.find((x) => x.value === r)?.label ?? r);

export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>('valuation');
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(todayIST);
  const [days, setDays] = useState('');
  const [downloading, setDownloading] = useState(false);

  const ranged = tab === 'purchases' || tab === 'profit';
  const daysValid = Number.isInteger(Number(days)) && Number(days) >= 7 && Number(days) <= 730;
  const query = tab === 'slow' ? (daysValid ? `?days=${days}` : '') : ranged ? `?from=${from}&to=${to}` : '';

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['inventory', 'report', tab, query],
    queryFn: () => apiGet<{ data: unknown }>(`/admin/inventory/reports/${tab}${query}`).then((r) => r.data),
    enabled: !ranged || (!!from && !!to && from <= to),
  });

  const download = async () => {
    setDownloading(true);
    try {
      await downloadFile(`/admin/inventory/reports/${tab}${query}${query ? '&' : '?'}format=csv`, `${tab}-report.csv`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      <InventoryHeader
        title="Reports"
        actions={<button onClick={download} disabled={downloading} className="btn-secondary">{downloading ? 'Preparing…' : 'Download CSV'}</button>}
      />

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Report">
          {TABS.map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => setTab(t.value)}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${tab === t.value ? 'bg-primary text-ink' : 'border border-border text-tertiary hover:border-primary hover:text-secondary'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {ranged && (
          <div className="flex flex-wrap items-end gap-3 sm:ml-auto">
            <label className="block"><span className="label">From</span><input className="input py-2" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="block"><span className="label">To</span><input className="input py-2" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        )}
        {tab === 'slow' && (
          <label className="block sm:ml-auto">
            <span className="label">No sale in (days)</span>
            <input className="input py-2 w-32" type="number" min={7} max={730} value={days} onChange={(e) => setDays(e.target.value)} placeholder={String((data as SlowReport | undefined)?.days ?? 90)} />
          </label>
        )}
      </div>

      {isError && <p className="text-error text-sm">{(error as Error).message}</p>}
      {isLoading && <div className="card"><div className="skeleton h-64" /></div>}
      {data != null && tab === 'valuation' && <ValuationView d={data as Valuation} />}
      {data != null && tab === 'purchases' && <PurchasesView d={data as PurchasesReport} />}
      {data != null && tab === 'profit' && <ProfitView d={data as ProfitReport} />}
      {data != null && tab === 'slow' && <SlowView d={data as SlowReport} />}
    </div>
  );
}

function Figures({ items }: { items: { label: string; value: React.ReactNode; tone?: string }[] }) {
  return (
    <div className={`grid grid-cols-2 ${items.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-px bg-border border border-border mb-6`}>
      {items.map((f, i) => (
        // On two columns an odd last figure takes the whole row, so no empty cell shows.
        <div key={f.label} className={`bg-card px-5 py-4 ${i === items.length - 1 && items.length % 2 ? 'col-span-2 lg:col-span-1' : ''}`}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-tertiary">{f.label}</p>
          <p className={`font-display text-3xl mt-2 leading-none tabular-nums ${f.tone ?? 'text-secondary'}`}>{f.value}</p>
        </div>
      ))}
    </div>
  );
}

function Table({ head, children, empty }: { head: { label: string; right?: boolean; hide?: string }[]; children: React.ReactNode; empty?: string | false }) {
  return (
    <div className="card p-0 overflow-x-auto mb-6">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-muted">
          <tr>{head.map((h) => <th key={h.label} className={`px-2.5 sm:px-4 py-3 font-semibold text-tertiary ${h.right ? 'text-right' : 'text-left'} ${h.hide ?? ''}`}>{h.label}</th>)}</tr>
        </thead>
        <tbody>
          {children}
          {empty && <tr><td colSpan={head.length} className="px-4 py-10 text-center text-tertiary">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const td = 'px-2.5 sm:px-4 py-2.5';
const num = `${td} text-right tabular-nums`;

function ValuationView({ d }: { d: Valuation }) {
  return (
    <>
      <Figures items={[
        { label: 'Value at cost', value: inr(d.totals.valueAtCost) },
        { label: 'Value at price', value: inr(d.totals.valueAtPrice) },
        { label: 'Pieces', value: d.totals.pieces },
        { label: 'Cost missing', value: d.totals.costMissing, tone: d.totals.costMissing ? 'text-amber-300' : undefined },
      ]} />
      {d.totals.costMissing > 0 && <p className="text-sm text-amber-300 -mt-3 mb-6">Sarees without a cost aren&apos;t in the value at cost. Enter their cost, or record a purchase, to include them.</p>}
      <Table
        head={[{ label: 'Saree' }, { label: 'Pieces', right: true }, { label: 'Avg cost', right: true }, { label: 'Value at cost', right: true }, { label: 'Price', right: true, hide: 'hidden md:table-cell' }, { label: 'Margin', right: true, hide: 'hidden md:table-cell' }]}
        empty={!d.rows.length && 'No stock entered yet'}
      >
        {d.rows.map((r) => (
          <tr key={r._id} className="border-b border-border last:border-0">
            <td className={td}><p className="text-secondary">{r.name}</p><p className="text-xs text-tertiary"><span className="font-mono">{r.sku || '—'}</span>{r.category && ` · ${r.category}`}{!r.isActive && ' · hidden'}</p></td>
            <td className={`${num} text-secondary`}>{r.stock}</td>
            <td className={num}>{r.avgCost == null ? <span className="text-amber-300 text-xs">Missing</span> : inr2(r.avgCost)}</td>
            <td className={`${num} text-secondary`}>{inr(r.valueAtCost)}</td>
            <td className={`${num} text-tertiary hidden md:table-cell`}>{inr(r.price)}</td>
            <td className={`${num} hidden md:table-cell ${r.margin != null && r.margin < 0 ? 'text-red-300' : 'text-tertiary'}`}>{pct(r.margin)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function PurchasesView({ d }: { d: PurchasesReport }) {
  return (
    <>
      <Figures items={[
        { label: 'Bills', value: d.totals.bills },
        { label: 'Pieces', value: d.totals.pieces },
        { label: 'Before GST', value: inr(d.totals.subtotal) },
        { label: 'GST paid', value: inr(d.totals.gstTotal) },
        { label: 'Total spent', value: inr(d.totals.total) },
      ]} />
      <p className="text-sm text-tertiary -mt-3 mb-6">
        {inr2(d.totals.gstClaimable)} of the GST is on bills marked claimable. Freight {inr2(d.totals.freight)}. Your accountant can use the CSV for GST returns.
      </p>
      <div className="grid lg:grid-cols-2 gap-6">
        <div>
          <h2 className="font-display text-2xl text-secondary mb-3">GST by rate</h2>
          <Table head={[{ label: 'Rate' }, { label: 'Taxable value', right: true }, { label: 'GST', right: true }]} empty={!d.byRate.length && 'No bills in this period'}>
            {d.byRate.map((r) => (
              <tr key={r.rate} className="border-b border-border last:border-0">
                <td className={`${td} text-secondary`}>{r.rate}%</td>
                <td className={`${num} text-secondary`}>{inr2(r.taxable)}</td>
                <td className={`${num} text-secondary`}>{inr2(r.gst)}</td>
              </tr>
            ))}
          </Table>
        </div>
        <div>
          <h2 className="font-display text-2xl text-secondary mb-3">By supplier</h2>
          <Table head={[{ label: 'Supplier' }, { label: 'Bills', right: true }, { label: 'Pieces', right: true }, { label: 'Total', right: true }]} empty={!d.bySupplier.length && 'No bills in this period'}>
            {d.bySupplier.map((s) => (
              <tr key={s.supplier} className="border-b border-border last:border-0">
                <td className={`${td} text-secondary`}>{s.supplier}</td>
                <td className={num}>{s.bills}</td>
                <td className={num}>{s.pieces}</td>
                <td className={`${num} text-secondary`}>{inr(s.total)}</td>
              </tr>
            ))}
          </Table>
        </div>
      </div>
      <h2 className="font-display text-2xl text-secondary mb-3">Bills</h2>
      <Table
        head={[{ label: 'Date' }, { label: 'Bill' }, { label: 'Pieces', right: true, hide: 'hidden sm:table-cell' }, { label: 'Before GST', right: true, hide: 'hidden md:table-cell' }, { label: 'GST', right: true }, { label: 'Total', right: true }]}
        empty={!d.rows.length && 'No bills in this period'}
      >
        {d.rows.map((r) => (
          <tr key={r._id} className="border-b border-border last:border-0">
            <td className={`${td} text-tertiary whitespace-nowrap`}>{billDateIN(r.billDate)}</td>
            <td className={td}><p className="text-secondary">{r.code} · {r.supplier}</p><p className="text-xs text-tertiary">{r.billNumber ? `Bill ${r.billNumber}` : 'No bill number'}{r.gstClaimable ? ' · GST claimable' : ''}</p></td>
            <td className={`${num} hidden sm:table-cell`}>{r.pieces}</td>
            <td className={`${num} hidden md:table-cell`}>{inr2(r.subtotal)}</td>
            <td className={num}>{inr2(r.gstTotal)}</td>
            <td className={`${num} text-secondary`}>{inr2(r.total)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function ProfitView({ d }: { d: ProfitReport }) {
  return (
    <>
      <Figures items={[
        { label: 'Pieces sold', value: d.totals.sold },
        { label: 'Sales', value: inr(d.totals.revenue) },
        { label: 'Cost of sarees', value: inr(d.totals.cost) },
        { label: 'Gross profit', value: inr(d.totals.profit), tone: d.totals.profit < 0 ? 'text-red-300' : 'text-emerald-300' },
        { label: 'Margin', value: pct(d.totals.margin) },
      ]} />
      <p className="text-sm text-tertiary -mt-3 mb-6">
        Sales are the sarees&apos; selling prices (before shipping and coupons), less returns. Cost is the average cost when each piece left stock.
        {d.totals.costMissing > 0 && <span className="text-amber-300"> {d.totals.costMissing} piece{d.totals.costMissing === 1 ? '' : 's'} sold without a known cost, so the profit is overstated.</span>}
      </p>
      <Table
        head={[{ label: 'Saree' }, { label: 'Sold', right: true }, { label: 'Sales', right: true }, { label: 'Cost', right: true, hide: 'hidden md:table-cell' }, { label: 'Profit', right: true }, { label: 'Margin', right: true, hide: 'hidden md:table-cell' }]}
        empty={!d.rows.length && 'No sales recorded in this period. Sales are recorded once stock tracking is on.'}
      >
        {d.rows.map((r) => (
          <tr key={r._id} className="border-b border-border last:border-0">
            <td className={td}><p className="text-secondary">{r.name ?? 'Deleted saree'}</p><p className="text-xs text-tertiary font-mono">{r.sku || '—'}</p></td>
            <td className={num}>{r.sold}</td>
            <td className={`${num} text-secondary`}>{inr(r.revenue)}</td>
            <td className={`${num} hidden md:table-cell`}>{inr(r.cost)}{r.costMissing > 0 && <span className="text-amber-300 text-xs"> ({r.costMissing} no cost)</span>}</td>
            <td className={`${num} ${r.profit < 0 ? 'text-red-300' : 'text-secondary'}`}>{inr(r.profit)}</td>
            <td className={`${num} text-tertiary hidden md:table-cell`}>{pct(r.margin)}</td>
          </tr>
        ))}
      </Table>
      <h2 className="font-display text-2xl text-secondary mb-3">Written off</h2>
      <Table head={[{ label: 'Reason' }, { label: 'Pieces', right: true }, { label: 'At cost', right: true }]} empty={!d.writeOffs.length && 'Nothing written off in this period'}>
        {d.writeOffs.map((w) => (
          <tr key={w.reason} className="border-b border-border last:border-0">
            <td className={`${td} text-secondary`}>{writeOffLabel(w.reason)}</td>
            <td className={num}>{w.pieces}</td>
            <td className={`${num} text-secondary`}>{inr(w.cost)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function SlowView({ d }: { d: SlowReport }) {
  return (
    <>
      <Figures items={[
        { label: `No sale in ${d.days} days`, value: d.totals.sarees },
        { label: 'Pieces', value: d.totals.pieces },
        { label: 'Money tied up (cost)', value: inr(d.totals.valueAtCost) },
      ]} />
      <p className="text-sm text-tertiary -mt-3 mb-6">Ideas: feature them on the home page, bundle them, or offer a festive discount.</p>
      <Table
        head={[{ label: 'Saree' }, { label: 'Pieces', right: true }, { label: 'Value at cost', right: true, hide: 'hidden md:table-cell' }, { label: 'Last sold', right: true }, { label: 'Days', right: true }]}
        empty={!d.rows.length && `Every saree in stock has sold within ${d.days} days`}
      >
        {d.rows.map((r) => (
          <tr key={r._id} className="border-b border-border last:border-0">
            <td className={td}><p className="text-secondary">{r.name}</p><p className="text-xs text-tertiary"><span className="font-mono">{r.sku || '—'}</span> · {inr(r.price)}{!r.isActive && ' · hidden'}</p></td>
            <td className={num}>{r.stock}</td>
            <td className={`${num} hidden md:table-cell`}>{inr(r.valueAtCost)}</td>
            <td className={`${num} text-tertiary`}>{r.lastSoldAt ? dateIN(r.lastSoldAt) : 'Never'}</td>
            <td className={`${num} text-amber-300`}>{r.daysSince}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
