'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { apiGet } from '../../../../lib/api';
import { errorMessage, inr, type Purchase, type StockRow } from '../../../../lib/inventory';
import InventoryHeader from '../../../../components/inventory/InventoryNav';
import ProductPicker from '../../../../components/inventory/ProductPicker';
import BarcodeLabel, { type LabelData } from '../../../../components/inventory/BarcodeLabel';

type Item = LabelData & { id: string; copies: number };
type Layout = 'thermal' | 'a4';

const MAX_LABELS = 500;

// Print sizes: a 50×25 mm roll (one tag per page), or A4 sheets of 24 stickers (3 × 8, 64 × 34 mm).
// The A4 sheet must be a block-level grid when printing: an inline-grid can't break across pages.
const PAGE_CSS: Record<Layout, string> = {
  thermal: `
    @media print {
      @page { size: 50mm 25mm; margin: 0; }
      .label-sheet { display: block !important; padding: 0 !important; background: none !important; }
      .label-sheet .label-cell { width: 50mm !important; height: 25mm !important; outline: none !important; break-after: page; page-break-after: always; }
      .label-sheet .label-cell:last-child { break-after: auto; page-break-after: auto; }
    }`,
  a4: `
    @media print {
      @page { size: A4; margin: 13mm 6.4mm 8mm; }
      .label-sheet { display: grid !important; padding: 0 !important; background: none !important; }
      .label-sheet .label-cell { outline: none !important; }
    }`,
};

// Next keeps this page in the document after you leave it, only hidden, and a hidden <style> still
// applies. Switching it off then stops the tag paper size from following you to other printouts.
const onlyWhileShown = (style: HTMLStyleElement | null) => {
  if (style) style.media = '';
  return () => {
    if (style) style.media = 'not all';
  };
};

export default function LabelsPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96" />}>
      <Labels />
    </Suspense>
  );
}

function Labels() {
  const params = useSearchParams();
  const [items, setItems] = useState<Item[]>([]);
  const [layout, setLayout] = useState<Layout>('thermal');
  const [skip, setSkip] = useState('0');
  const [loading, setLoading] = useState(false);

  // Start from a purchase (one tag per piece bought) or from sarees picked on the Stock page.
  const purchaseId = params.get('purchase');
  const ids = params.get('ids');
  useEffect(() => {
    if (!purchaseId && !ids) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        let loaded: Item[] = [];
        if (purchaseId) {
          const { data } = await apiGet<{ data: Purchase }>(`/admin/inventory/purchases/${purchaseId}`);
          const byId = new Map<string, Item>();
          data.items.forEach((i) => {
            const p = typeof i.product === 'object' && i.product ? i.product : null;
            const id = p?._id ?? String(i.product);
            const existing = byId.get(id);
            if (existing) existing.copies += i.qty;
            else byId.set(id, { id, sku: p?.sku || i.sku, name: p?.name || i.name, price: p?.price ?? 0, mrp: p?.mrp, copies: i.qty });
          });
          loaded = [...byId.values()];
        } else if (ids) {
          const list = ids.split(',').filter((x) => /^[a-f0-9]{24}$/i.test(x)).slice(0, 50);
          const products = await Promise.all(
            list.map((id) => apiGet<{ data: { _id: string; name: string; sku?: string; price: number; mrp?: number } }>(`/admin/products/${id}`).then((r) => r.data))
          );
          loaded = products.map((p) => ({ id: p._id, sku: p.sku || '', name: p.name, price: p.price, mrp: p.mrp, copies: 1 }));
        }
        if (!cancelled) setItems(loaded);
      } catch (err) {
        if (!cancelled) toast.error(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [purchaseId, ids]);

  const add = (p: StockRow) => {
    setItems((xs) => {
      const found = xs.find((x) => x.id === p._id);
      if (found) return xs.map((x) => (x === found ? { ...x, copies: x.copies + 1 } : x));
      return [...xs, { id: p._id, sku: p.sku, name: p.name, price: p.price, mrp: p.mrp, copies: 1 }];
    });
  };
  const setCopies = (id: string, value: string) =>
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, copies: Math.max(0, Math.min(MAX_LABELS, Math.floor(Number(value) || 0))) } : x)));

  const labels = items.flatMap((x) => (x.sku ? Array.from({ length: x.copies }, () => x) : []));
  const total = Math.min(labels.length, MAX_LABELS);
  const blanks = layout === 'a4' ? Math.max(0, Math.min(23, Math.floor(Number(skip) || 0))) : 0;
  const noSku = items.filter((x) => !x.sku);

  return (
    <div>
      <style ref={onlyWhileShown}>{PAGE_CSS[layout]}</style>
      <InventoryHeader
        title="Price tags"
        subtitle="Barcode tags with the SKU and price. Scanning a tag finds the saree anywhere in the admin."
        actions={<button onClick={() => window.print()} disabled={!total} className="btn-primary">Print {total} tag{total === 1 ? '' : 's'}</button>}
      />

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 no-print mb-6">
        <section className="card space-y-4" aria-labelledby="tags-title">
          <h2 id="tags-title" className="font-display text-2xl text-secondary">Sarees</h2>
          <ProductPicker onPick={add} />
          {loading && <div className="skeleton h-16" />}
          {!items.length && !loading && <p className="text-sm text-tertiary">Add sarees above, or open a purchase and press Print tags to get one tag per piece bought.</p>}
          <ul className="divide-y divide-border">
            {items.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-secondary truncate">{x.name}</p>
                  <p className="text-xs text-tertiary"><span className="font-mono">{x.sku || 'No SKU'}</span> · {inr(x.price)}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-tertiary">
                  Tags
                  <input className="input w-20 py-1.5 text-right" type="number" min={0} max={MAX_LABELS} value={x.copies} onChange={(e) => setCopies(x.id, e.target.value)} aria-label={`Number of tags for ${x.name}`} />
                </label>
                <button onClick={() => setItems((xs) => xs.filter((y) => y.id !== x.id))} className="w-8 h-8 text-tertiary hover:text-error text-xl leading-none" aria-label={`Remove ${x.name}`}>×</button>
              </li>
            ))}
          </ul>
          {noSku.length > 0 && <p className="text-xs text-amber-300">{noSku.length} saree{noSku.length === 1 ? ' has' : 's have'} no SKU, so no tag. Assign SKUs on the Stock page.</p>}
          {labels.length > MAX_LABELS && <p className="text-xs text-amber-300">Up to {MAX_LABELS} tags per print; only the first {MAX_LABELS} are shown.</p>}
        </section>

        <section className="card space-y-4" aria-labelledby="layout-title">
          <h2 id="layout-title" className="font-display text-2xl text-secondary">Paper</h2>
          {([
            { value: 'thermal', label: 'Label printer, 50 × 25 mm', hint: 'One tag per label on a thermal roll. In the print dialog set the paper to 50 × 25 mm and margins to none.' },
            { value: 'a4', label: 'A4 sticker sheet, 3 × 8', hint: '24 stickers of 64 × 34 mm per sheet, on an ordinary printer. Set scale to 100% (not “fit to page”).' },
          ] as const).map((o) => (
            <label key={o.value} className={`flex gap-3 items-start p-3 border cursor-pointer ${layout === o.value ? 'border-primary bg-primary/5' : 'border-border'}`}>
              <input type="radio" name="layout" className="accent-primary mt-1" checked={layout === o.value} onChange={() => setLayout(o.value)} />
              <span>
                <span className="block text-sm font-semibold text-secondary">{o.label}</span>
                <span className="block text-xs text-tertiary">{o.hint}</span>
              </span>
            </label>
          ))}
          {layout === 'a4' && (
            <label className="block">
              <span className="label">Skip used stickers</span>
              <input className="input" type="number" min={0} max={23} value={skip} onChange={(e) => setSkip(e.target.value)} />
              <span className="block text-xs text-tertiary mt-1">For a part-used sheet: how many stickers at the top are already gone.</span>
            </label>
          )}
        </section>
      </div>

      {total > 0 && (
        <>
          <p className="text-xs text-tertiary mb-2 no-print">Preview</p>
          <div
            className="label-sheet bg-white p-4 inline-grid gap-2"
            style={layout === 'a4' ? { gridTemplateColumns: 'repeat(3, 64mm)', gridAutoRows: '33.9mm', columnGap: '2.5mm', rowGap: 0 } : { gridTemplateColumns: 'repeat(auto-fill, 50mm)', width: '100%' }}
          >
            {Array.from({ length: blanks }, (_, i) => <div key={`blank-${i}`} className="label-cell" style={{ outline: '1px dashed #d4d4d4' }} aria-hidden="true" />)}
            {labels.slice(0, MAX_LABELS).map((l, i) => (
              <div key={`${l.id}-${i}`} className="label-cell grid" style={layout === 'thermal' ? { width: '50mm', height: '25mm', outline: '1px dashed #d4d4d4' } : { outline: '1px dashed #d4d4d4', breakInside: 'avoid' }}>
                <BarcodeLabel label={l} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
