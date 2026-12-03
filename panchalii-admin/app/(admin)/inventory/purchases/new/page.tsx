'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPost, uploadImage } from '../../../../../lib/api';
import { errorMessage, inr, inr2, todayIST, type InventorySettings, type Purchase, type StockRow, type Supplier } from '../../../../../lib/inventory';
import { useResetOnHide } from '../../../../../lib/useResetOnHide';
import InventoryHeader from '../../../../../components/inventory/InventoryNav';
import ProductPicker from '../../../../../components/inventory/ProductPicker';
import SupplierDialog from '../../../../../components/inventory/SupplierDialog';
import { useRefreshStock } from '../../../../../components/inventory/AdjustStockDialog';

type Common = { key: string; qty: string; unitCost: string; gstRate: string };
type ExistingLine = Common & { kind: 'existing'; product: StockRow };
type NewLine = Common & { kind: 'new'; name: string; categoryId: string; price: string; mrp: string };
type Line = ExistingLine | NewLine;

const DEFAULT_GST = '5'; // most saree fabric, silk included
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const round2 = (n: number) => Math.round(n * 100) / 100;
let lineSeq = 0;
const nextKey = () => `line-${++lineSeq}`;

const lineErrors = (l: Line) => {
  const qty = num(l.qty);
  const cost = num(l.unitCost);
  const rate = num(l.gstRate);
  const e: Record<string, boolean> = {
    qty: !(Number.isInteger(qty) && qty >= 1 && qty <= 10000),
    unitCost: !(Number.isFinite(cost) && cost >= 0),
    gstRate: !(Number.isFinite(rate) && rate >= 0 && rate <= 28),
  };
  if (l.kind === 'new') {
    const price = num(l.price);
    e.name = l.name.trim().length < 2;
    e.categoryId = !l.categoryId;
    e.price = !(Number.isFinite(price) && price >= 0);
    e.mrp = l.mrp.trim() !== '' && !(num(l.mrp) >= 0);
  }
  return e;
};

export default function NewPurchasePage() {
  // Once a bill is saved or cancelled the form starts again, so it can't be recorded twice.
  const [version, startOver] = useResetOnHide();
  return <PurchaseForm key={version} onFinished={startOver} />;
}

function PurchaseForm({ onFinished }: { onFinished: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const refreshStock = useRefreshStock();

  const [supplierId, setSupplierId] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState(todayIST);
  const [gstOverride, setGstOverride] = useState<boolean | null>(null);
  const [freight, setFreight] = useState('');
  const [notes, setNotes] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const saved = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const settings = useQuery({
    queryKey: ['inventory', 'settings'],
    queryFn: () => apiGet<{ data: InventorySettings }>('/admin/inventory/settings').then((r) => r.data),
  });
  const suppliers = useQuery({
    queryKey: ['inventory', 'suppliers', 'active'],
    queryFn: () => apiGet<{ data: Supplier[] }>('/admin/inventory/suppliers').then((r) => r.data),
  });
  const categories = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiGet<{ data: { _id: string; name: string }[] }>('/admin/categories'),
  });

  const gstClaimable = gstOverride ?? settings.data?.gstRegistered ?? false;

  // Don't lose a half-entered bill to a stray click on the back button.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (lines.length && !saved.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [lines.length]);

  const addProduct = (p: StockRow) => {
    setLines((ls) => {
      const existing = ls.find((l) => l.kind === 'existing' && l.product._id === p._id);
      if (existing) {
        // Scanning the same tag again means one more piece.
        toast.message(`${p.name}: ${(num(existing.qty) || 0) + 1} pieces`);
        return ls.map((l) => (l === existing ? { ...l, qty: String((num(l.qty) || 0) + 1) } : l));
      }
      return [...ls, { key: nextKey(), kind: 'existing', product: p, qty: '1', unitCost: '', gstRate: DEFAULT_GST }];
    });
  };

  const addNewSaree = () =>
    setLines((ls) => [...ls, { key: nextKey(), kind: 'new', name: '', categoryId: '', price: '', mrp: '', qty: '1', unitCost: '', gstRate: DEFAULT_GST }]);

  const update = (key: string, patch: Partial<NewLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? ({ ...l, ...patch } as Line) : l)));
  const remove = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  // The same sums the API makes: freight shared by value; GST added to cost only when it can't be claimed.
  const calc = useMemo(() => {
    const f = Math.max(0, num(freight) || 0);
    const parsed = lines.map((l) => {
      const qty = num(l.qty);
      const cost = num(l.unitCost);
      const rate = num(l.gstRate);
      const ok = Number.isInteger(qty) && qty >= 1 && cost >= 0 && rate >= 0 && rate <= 28;
      return { ok, qty, cost, rate };
    });
    const subtotal = parsed.reduce((s, p) => s + (p.ok ? p.qty * p.cost : 0), 0);
    const pieces = parsed.reduce((s, p) => s + (p.ok ? p.qty : 0), 0);
    const perLine = parsed.map((p) => {
      if (!p.ok) return null;
      const base = p.qty * p.cost;
      const share = subtotal > 0 ? (f * base) / subtotal : pieces ? (f * p.qty) / pieces : 0;
      const gst = round2((base * p.rate) / 100);
      return { base, gst, landed: p.cost + share / p.qty + (gstClaimable ? 0 : gst / p.qty) };
    });
    const gstTotal = round2(perLine.reduce((s, x) => s + (x?.gst ?? 0), 0));
    return { freight: f, subtotal, pieces, perLine, gstTotal, total: round2(subtotal + gstTotal + f) };
  }, [lines, freight, gstClaimable]);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 10 - images.length;
    if (room <= 0) return toast.error('Up to 10 photos per bill');
    setUploading(true);
    try {
      const urls = await Promise.all(Array.from(files).slice(0, room).map((f) => uploadImage(f).then((r) => r.url)));
      setImages((prev) => [...prev, ...urls]);
    } catch (err) {
      toast.error(errorMessage(err, 'Upload failed'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const freightValid = freight.trim() === '' || num(freight) >= 0;
  const errors = lines.map(lineErrors);
  const hasErrors = errors.some((e) => Object.values(e).some(Boolean)) || !freightValid || !billDate;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!lines.length) return toast.error('Add at least one saree');
    if (hasErrors) return toast.error('Fix the highlighted fields');
    setSaving(true);
    try {
      const res = await apiPost<{ data: Purchase }>('/admin/inventory/purchases', {
        supplierId: supplierId || null,
        billNumber: billNumber.trim(),
        billDate,
        gstClaimable,
        freight: calc.freight,
        notes: notes.trim(),
        billImages: images,
        items: lines.map((l) => ({
          ...(l.kind === 'existing'
            ? { productId: l.product._id }
            : { newProduct: { name: l.name.trim(), categoryId: l.categoryId, price: num(l.price), mrp: l.mrp.trim() === '' ? null : num(l.mrp) } }),
          qty: num(l.qty),
          unitCost: num(l.unitCost),
          gstRate: num(l.gstRate),
        })),
      });
      saved.current = true;
      toast.success(`${res.data.code} saved: ${res.data.pieces} piece${res.data.pieces === 1 ? '' : 's'} added to stock`);
      refreshStock();
      qc.invalidateQueries({ queryKey: ['inventory'] });
      onFinished();
      router.push(`/inventory/purchases/${res.data._id}`);
      // `saving` stays on: a second press before the bill's page appears would record it again.
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  };

  const bad = (flag: boolean | undefined) => (tried && flag ? 'border-error focus:border-error' : '');

  return (
    <div>
      <InventoryHeader title="Record a purchase" subtitle="Enter the bill as printed. Stock and average cost update when you save." />

      <form onSubmit={submit} className="space-y-6 pb-28">
        {/* Bill */}
        <section className="card space-y-4" aria-labelledby="bill-title">
          <h2 id="bill-title" className="font-display text-2xl text-secondary">Bill</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="label" htmlFor="supplier">Supplier</label>
              <div className="flex gap-2">
                <select id="supplier" className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">No supplier</option>
                  {(suppliers.data ?? []).map((s) => <option key={s._id} value={s._id}>{s.name}{s.city ? `, ${s.city}` : ''}</option>)}
                </select>
                <button type="button" className="btn-ghost whitespace-nowrap" onClick={() => setAddingSupplier(true)}>+ New</button>
              </div>
            </div>
            <label className="block">
              <span className="label">Bill number</span>
              <input className="input" value={billNumber} onChange={(e) => setBillNumber(e.target.value)} maxLength={60} placeholder="As printed" />
            </label>
            <label className="block">
              <span className="label">Bill date</span>
              <input className={`input ${bad(!billDate)}`} type="date" value={billDate} max={todayIST()} onChange={(e) => setBillDate(e.target.value)} required />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-start">
            <label className="flex gap-3 items-start cursor-pointer lg:col-span-3">
              <input type="checkbox" className="accent-primary w-4 h-4 mt-0.5" checked={gstClaimable} onChange={(e) => setGstOverride(e.target.checked)} />
              <span>
                <span className="block text-sm font-semibold text-secondary">GST on this bill can be claimed</span>
                <span className="block text-xs text-tertiary">
                  Tick only if Panchalii is registered for GST and will claim this bill&apos;s GST back. Otherwise the GST is part of what each saree cost you, and it&apos;s added to the cost per piece.
                </span>
              </span>
            </label>
            <label className="block">
              <span className="label">Freight / transport (₹)</span>
              <input className={`input ${bad(!freightValid)}`} type="number" inputMode="decimal" min={0} step="0.01" value={freight} onChange={(e) => setFreight(e.target.value)} placeholder="0" />
              <span className="block text-xs text-tertiary mt-1">Shared across the sarees by value</span>
            </label>
          </div>
        </section>

        {/* Lines */}
        <section className="card space-y-4" aria-labelledby="lines-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="lines-title" className="font-display text-2xl text-secondary">Sarees on this bill</h2>
            <button type="button" className="btn-ghost" onClick={addNewSaree}>+ New saree (draft)</button>
          </div>
          <ProductPicker onPick={addProduct} autoFocus />

          {!lines.length && <p className="text-sm text-tertiary py-4">Search or scan to add sarees. For a design you&apos;ve never stocked, use “New saree”: it&apos;s saved as a draft, hidden from the store until you add photos.</p>}

          <div className="space-y-3">
            {lines.map((l, i) => {
              const e = tried ? errors[i] : {};
              const c = calc.perLine[i];
              return (
                <div key={l.key} className="border border-border p-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_84px_130px_84px_150px_32px] lg:items-start">
                  {l.kind === 'existing' ? (
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-12 bg-muted shrink-0 relative overflow-hidden">
                        {l.product.image && <Image src={l.product.image} alt="" fill sizes="40px" className="object-cover" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-secondary truncate">{l.product.name}</p>
                        <p className="text-xs text-tertiary">
                          <span className="font-mono">{l.product.sku || 'No SKU'}</span> · {l.product.stockSet ? `${l.product.stock} in stock` : 'stock not entered'}
                          {l.product.avgCost != null && ` · avg ${inr2(l.product.avgCost)}`}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block sm:col-span-2">
                        <span className="label">New saree name</span>
                        <input className={`input ${bad(e.name)}`} value={l.name} onChange={(ev) => update(l.key, { name: ev.target.value })} placeholder="e.g. Kanjivaram silk, maroon with gold zari" maxLength={200} />
                      </label>
                      <label className="block">
                        <span className="label">Category</span>
                        <select className={`input ${bad(e.categoryId)}`} value={l.categoryId} onChange={(ev) => update(l.key, { categoryId: ev.target.value })}>
                          <option value="">Choose</option>
                          {(categories.data?.data ?? []).map((cat) => <option key={cat._id} value={cat._id}>{cat.name}</option>)}
                        </select>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="label">Selling price</span>
                          <input className={`input ${bad(e.price)}`} type="number" inputMode="decimal" min={0} value={l.price} onChange={(ev) => update(l.key, { price: ev.target.value })} />
                        </label>
                        <label className="block">
                          <span className="label">MRP</span>
                          <input className={`input ${bad(e.mrp)}`} type="number" inputMode="decimal" min={0} value={l.mrp} onChange={(ev) => update(l.key, { mrp: ev.target.value })} placeholder="Optional" />
                        </label>
                      </div>
                    </div>
                  )}
                  <label className="block">
                    <span className="label">Pieces</span>
                    <input className={`input ${bad(e.qty)}`} type="number" inputMode="numeric" min={1} step={1} value={l.qty} onChange={(ev) => update(l.key, { qty: ev.target.value })} />
                  </label>
                  <label className="block">
                    <span className="label">Cost / piece</span>
                    <input className={`input ${bad(e.unitCost)}`} type="number" inputMode="decimal" min={0} step="0.01" value={l.unitCost} onChange={(ev) => update(l.key, { unitCost: ev.target.value })} placeholder="Before GST" />
                  </label>
                  <label className="block">
                    <span className="label">GST %</span>
                    <input className={`input ${bad(e.gstRate)}`} type="number" inputMode="decimal" min={0} max={28} step="0.01" list="gst-rates" value={l.gstRate} onChange={(ev) => update(l.key, { gstRate: ev.target.value })} />
                  </label>
                  <div className="text-sm">
                    <span className="label">Landed / piece</span>
                    <p className="text-secondary font-semibold tabular-nums py-2.5">{c ? inr2(round2(c.landed)) : '—'}</p>
                    {c && <p className="text-xs text-tertiary tabular-nums -mt-2">Line {inr(c.base + c.gst)}</p>}
                  </div>
                  <button type="button" onClick={() => remove(l.key)} className="justify-self-end lg:mt-7 w-8 h-8 text-tertiary hover:text-error text-xl leading-none" aria-label={`Remove ${l.kind === 'existing' ? l.product.name : 'new saree'}`}>×</button>
                </div>
              );
            })}
          </div>
          <datalist id="gst-rates">
            <option value="0" />
            <option value="5" />
            <option value="12" />
            <option value="18" />
          </datalist>
        </section>

        {/* Photos and notes */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card" aria-labelledby="photos-title">
            <h2 id="photos-title" className="font-display text-2xl text-secondary mb-1">Bill photos</h2>
            <p className="text-sm text-tertiary mb-4">Keep a picture of the paper bill for your accountant.</p>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
            <div className="flex flex-wrap gap-3">
              {images.map((url) => (
                <div key={url} className="relative w-20 h-24 border border-border group">
                  <Image src={url} alt="Bill photo" fill sizes="80px" className="object-cover" />
                  <button type="button" onClick={() => setImages((xs) => xs.filter((x) => x !== url))} className="absolute top-1 right-1 w-5 h-5 bg-error rounded-full text-white text-xs flex items-center justify-center" aria-label="Remove photo">×</button>
                </div>
              ))}
              {images.length < 10 && (
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="w-20 h-24 border-2 border-dashed border-border text-tertiary hover:border-primary hover:text-primary text-xs">
                  {uploading ? 'Uploading…' : '+ Photo'}
                </button>
              )}
            </div>
          </section>
          <section className="card" aria-labelledby="notes-title">
            <h2 id="notes-title" className="font-display text-2xl text-secondary mb-4">Notes</h2>
            <textarea className="input min-h-28" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Optional: payment terms, transport details…" aria-labelledby="notes-title" />
          </section>
        </div>

        {/* Totals */}
        <div className="fixed bottom-0 left-0 right-0 lg:left-64 z-30 bg-sidebar/95 backdrop-blur border-t border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <div><dt className="inline text-tertiary">Pieces </dt><dd className="inline text-secondary font-semibold tabular-nums">{calc.pieces}</dd></div>
              <div><dt className="inline text-tertiary">Before GST </dt><dd className="inline text-secondary tabular-nums">{inr2(round2(calc.subtotal))}</dd></div>
              <div><dt className="inline text-tertiary">GST </dt><dd className="inline text-secondary tabular-nums">{inr2(calc.gstTotal)}{gstClaimable ? ' (claimable)' : ''}</dd></div>
              <div><dt className="inline text-tertiary">Freight </dt><dd className="inline text-secondary tabular-nums">{inr2(calc.freight)}</dd></div>
              <div><dt className="inline text-tertiary">Bill total </dt><dd className="inline text-primary font-semibold tabular-nums">{inr2(calc.total)}</dd></div>
            </dl>
            <div className="flex gap-2 ml-auto">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  onFinished();
                  router.push('/inventory/purchases');
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving || uploading}>{saving ? 'Saving…' : 'Save purchase'}</button>
            </div>
          </div>
        </div>
      </form>

      {addingSupplier && (
        <SupplierDialog
          onClose={() => setAddingSupplier(false)}
          onSaved={(s) => {
            qc.invalidateQueries({ queryKey: ['inventory', 'suppliers'] });
            setSupplierId(s._id);
            setAddingSupplier(false);
          }}
        />
      )}
    </div>
  );
}
