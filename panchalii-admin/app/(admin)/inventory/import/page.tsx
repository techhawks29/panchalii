'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { apiPost, downloadFile } from '../../../../lib/api';
import { errorMessage, inr2 } from '../../../../lib/inventory';
import { useResetOnHide } from '../../../../lib/useResetOnHide';
import InventoryHeader from '../../../../components/inventory/InventoryNav';
import { useRefreshStock } from '../../../../components/inventory/AdjustStockDialog';

type Cell = string | number | boolean | Date | null | undefined;
type Field = 'sku' | 'name' | 'qty' | 'unitCost' | 'lowStockAt';
interface FileRow { row: number; sku?: Cell; name?: Cell; qty?: Cell; unitCost?: Cell; lowStockAt?: Cell }
interface PlanRow {
  row: number;
  sku: string;
  name: string;
  qty: number | null;
  unitCost: number | null;
  lowStockAt: number | null;
  status: 'ok' | 'error' | 'skip';
  error?: string;
  product?: { _id: string; name: string; sku: string };
  currentStock?: number | null;
  currentCost?: number | null;
}
interface Plan { rows: PlanRow[]; counts: { ok: number; error: number; skip: number }; applied: boolean }

// Column names people use in their own sheets, all mapped to ours.
const ALIASES: Record<Field, string[]> = {
  sku: ['sku', 'code', 'item code', 'product code', 'barcode', 'sku code'],
  name: ['name', 'saree', 'saree name', 'product', 'product name', 'item', 'item name', 'description'],
  qty: ['qty', 'quantity', 'stock', 'pieces', 'opening stock', 'opening qty', 'closing stock', 'in stock', 'count'],
  unitCost: ['unit cost', 'cost', 'cost price', 'purchase price', 'purchase rate', 'rate', 'cost per piece', 'buying price'],
  lowStockAt: ['low stock at', 'low stock', 'reorder level', 'reorder at', 'min stock', 'minimum stock'],
};
const normalise = (h: Cell) => String(h ?? '').replace(/^﻿/, '').trim().toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ');

const mapHeaders = (header: Cell[]) => {
  const index: Partial<Record<Field, number>> = {};
  header.forEach((h, i) => {
    const key = normalise(h);
    (Object.keys(ALIASES) as Field[]).forEach((field) => {
      if (index[field] === undefined && ALIASES[field].includes(key)) index[field] = i;
    });
  });
  return index;
};

async function readFile(file: File): Promise<Cell[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    return (await readSheet(file)) as Cell[][];
  }
  if (/\.(csv|txt)$/i.test(file.name)) {
    const Papa = (await import('papaparse')).default;
    return new Promise((resolve, reject) => {
      Papa.parse<string[]>(file, { skipEmptyLines: 'greedy', complete: (r) => resolve(r.data), error: reject });
    });
  }
  throw new Error('Choose an Excel (.xlsx) or CSV file. Older .xls files: open in Excel and “Save as” .xlsx first.');
}

export default function ImportPage() {
  // After an import the page starts again, so a finished result doesn't greet the next visit.
  const [version, startOver] = useResetOnHide();
  return <Importer key={version} onImported={startOver} />;
}

function Importer({ onImported }: { onImported: () => void }) {
  const refresh = useRefreshStock();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<FileRow[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<'' | 'read' | 'check' | 'apply' | 'template'>('');
  const [onlyProblems, setOnlyProblems] = useState(false);

  const reset = () => {
    setRows([]);
    setPlan(null);
    setFileName('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const check = async (fileRows: FileRow[]) => {
    setBusy('check');
    try {
      const res = await apiPost<{ data: Plan }>('/admin/inventory/import', { dryRun: true, rows: fileRows });
      setPlan(res.data);
      setOnlyProblems(res.data.counts.error > 0);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setPlan(null);
    setBusy('read');
    try {
      const sheet = (await readFile(file)).filter((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ''));
      if (sheet.length < 2) throw new Error('The file has no rows under the header.');
      const index = mapHeaders(sheet[0]);
      if (index.qty === undefined || (index.sku === undefined && index.name === undefined)) {
        throw new Error('The first row needs a “qty” column, and a “sku” or “name” column. Download the template to see the layout.');
      }
      if (sheet.length - 1 > 5000) throw new Error('Up to 5,000 rows at a time. Split the file and import it in parts.');
      const pick = (r: Cell[], f: Field) => (index[f] === undefined ? undefined : r[index[f]!] ?? null);
      const parsed = sheet.slice(1).map((r, i) => ({
        row: i + 2,
        sku: pick(r, 'sku'),
        name: pick(r, 'name'),
        qty: pick(r, 'qty'),
        unitCost: pick(r, 'unitCost'),
        lowStockAt: pick(r, 'lowStockAt'),
      }));
      setFileName(file.name);
      setRows(parsed);
      setBusy('');
      await check(parsed);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not read the file'));
      reset();
      setBusy('');
    }
  };

  const apply = async () => {
    if (!plan || plan.counts.error || !plan.counts.ok) return;
    setBusy('apply');
    try {
      const res = await apiPost<{ data: Plan }>('/admin/inventory/import', { dryRun: false, rows });
      setPlan(res.data);
      toast.success(`Opening stock saved for ${res.data.counts.ok} saree${res.data.counts.ok === 1 ? '' : 's'}`);
      refresh();
      onImported();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const template = async () => {
    setBusy('template');
    try {
      await downloadFile('/admin/inventory/import/template', 'panchalii-opening-stock.csv');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const shown = plan ? (onlyProblems ? plan.rows.filter((r) => r.status === 'error') : plan.rows.filter((r) => r.status !== 'skip')) : [];

  return (
    <div>
      <InventoryHeader title="Import opening stock" subtitle="Enter everything you have in one go from an Excel or CSV sheet." />

      <ol className="grid md:grid-cols-3 gap-px bg-border border border-border mb-6">
        <li className="bg-card p-5">
          <p className="eyebrow mb-2">Step 1</p>
          <p className="text-sm text-secondary font-semibold mb-1">Download the template</p>
          <p className="text-sm text-tertiary mb-4">It lists every saree with its SKU. Open it in Excel or Google Sheets.</p>
          <button onClick={template} disabled={!!busy} className="btn-secondary px-4 py-2">{busy === 'template' ? 'Preparing…' : 'Download template'}</button>
        </li>
        <li className="bg-card p-5">
          <p className="eyebrow mb-2">Step 2</p>
          <p className="text-sm text-secondary font-semibold mb-1">Fill in qty and unit_cost</p>
          <p className="text-sm text-tertiary">qty is the pieces you have now (0 is fine). unit_cost is what one piece cost you, including GST you can&apos;t claim back. Leave qty blank to skip a saree.</p>
        </li>
        <li className="bg-card p-5">
          <p className="eyebrow mb-2">Step 3</p>
          <p className="text-sm text-secondary font-semibold mb-1">Upload and check</p>
          <p className="text-sm text-tertiary mb-4">Nothing changes until you press Import. Your own sheet works too if it has sku or name, and qty, columns.</p>
          <input ref={fileRef} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <button onClick={() => fileRef.current?.click()} disabled={!!busy} className="btn-primary px-4 py-2">{busy === 'read' || busy === 'check' ? 'Checking…' : 'Choose file'}</button>
        </li>
      </ol>

      {plan && (
        <section className="card" aria-labelledby="preview-title">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
            <div>
              <h2 id="preview-title" className="font-display text-2xl text-secondary">{plan.applied ? 'Imported' : 'Check before importing'}</h2>
              <p className="text-sm text-tertiary">{fileName}: {plan.counts.ok} ready · <span className={plan.counts.error ? 'text-error' : ''}>{plan.counts.error} with problems</span> · {plan.counts.skip} skipped (no qty)</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {plan.applied ? (
                <>
                  <Link href="/inventory" className="btn-primary">Back to stock</Link>
                  <button onClick={reset} className="btn-ghost">Import another file</button>
                </>
              ) : (
                <>
                  <button onClick={reset} className="btn-ghost">Cancel</button>
                  <button onClick={apply} disabled={!!busy || plan.counts.error > 0 || !plan.counts.ok} className="btn-primary">
                    {busy === 'apply' ? 'Importing…' : `Import ${plan.counts.ok} saree${plan.counts.ok === 1 ? '' : 's'}`}
                  </button>
                </>
              )}
            </div>
          </div>
          {!plan.applied && plan.counts.error > 0 && (
            <p className="text-sm text-error mb-4">Fix the rows with problems in your file, then choose it again. Nothing is imported until every row is fine.</p>
          )}
          {plan.counts.error > 0 && (
            <label className="flex items-center gap-2 text-sm text-tertiary mb-3 cursor-pointer">
              <input type="checkbox" className="accent-primary w-4 h-4" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Show only rows with problems
            </label>
          )}
          <div className="overflow-x-auto -mx-6">
            <table className="w-full text-sm">
              <thead className="border-y border-border bg-muted">
                <tr>
                  <th className="text-left px-4 py-2 font-semibold text-tertiary">Row</th>
                  <th className="text-left px-4 py-2 font-semibold text-tertiary">Saree</th>
                  <th className="text-right px-4 py-2 font-semibold text-tertiary">Stock</th>
                  <th className="text-right px-4 py-2 font-semibold text-tertiary">Cost / piece</th>
                  <th className="text-left px-4 py-2 font-semibold text-tertiary">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 500).map((r) => (
                  <tr key={r.row} className="border-b border-border last:border-0 align-top">
                    <td className="px-4 py-2 text-tertiary tabular-nums">{r.row}</td>
                    <td className="px-4 py-2">
                      <p className="text-secondary">{r.product?.name ?? (r.name || '—')}</p>
                      <p className="text-xs text-tertiary font-mono">{r.product?.sku || r.sku || '—'}</p>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-secondary whitespace-nowrap">
                      {r.currentStock != null && <span className="text-tertiary">{r.currentStock} → </span>}
                      {r.qty ?? '—'}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-secondary">{r.unitCost == null ? <span className="text-tertiary">{r.currentCost != null ? `keep ${inr2(r.currentCost)}` : '—'}</span> : inr2(r.unitCost)}</td>
                    <td className="px-4 py-2">
                      {r.status === 'error' ? <span className="text-error">{r.error}</span> : <span className="text-emerald-300">{plan.applied ? 'Saved' : 'Ready'}</span>}
                    </td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-tertiary">No rows with a quantity</td></tr>}
              </tbody>
            </table>
          </div>
          {shown.length > 500 && <p className="text-xs text-tertiary mt-3">Showing the first 500 of {shown.length} rows.</p>}
        </section>
      )}
    </div>
  );
}
