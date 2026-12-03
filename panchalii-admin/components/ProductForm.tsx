'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, uploadImage } from '../lib/api';
import { errorMessage, inr, inr2, type InventorySettings } from '../lib/inventory';
import { useResetOnHide } from '../lib/useResetOnHide';
import AdjustStockDialog from './inventory/AdjustStockDialog';
import StockHistoryDialog from './inventory/StockHistoryDialog';

// Optional numbers stay strings in the form, so an empty box means "not set" rather than NaN.
const optionalNumber = (whole: boolean) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0 && (!whole || Number.isInteger(Number(v)))), whole ? 'A whole number, 0 or more' : 'A number, 0 or more');

const schema = z
  .object({
    name: z.string().trim().min(3, 'At least 3 characters'),
    description: z.string().trim(),
    price: z.number({ message: 'Enter the selling price' }).positive('Enter the selling price'),
    mrp: optionalNumber(false),
    sku: z.string().trim().max(40).regex(/^[A-Za-z0-9-]*$/, 'Letters, digits and dashes only'),
    lowStockAt: optionalNumber(true),
    fabric: z.string().optional(),
    weave: z.string().optional(),
    occasion: z.string().optional(),
    colourName: z.string().optional(),
    colourHex: z.string().optional(),
    category: z.string().min(1, 'Select a category'),
    tags: z.string().optional(),
    inStock: z.boolean(),
    isFeatured: z.boolean(),
    isActive: z.boolean(),
    openingQty: optionalNumber(true),
    openingCost: optionalNumber(false),
  })
  .superRefine((v, ctx) => {
    // A draft (not on the store) can be saved half-finished; a visible saree needs a proper description.
    if (v.isActive && v.description.length < 10) {
      ctx.addIssue({ code: 'custom', path: ['description'], message: 'Add a description (10+ characters) before showing it on the store' });
    }
  });
type FormValues = z.infer<typeof schema>;

interface ProductData {
  _id: string;
  name: string;
  description: string;
  price: number;
  mrp?: number;
  sku?: string;
  fabric?: string;
  weave?: string;
  occasion?: string[];
  colour?: { name: string; hex: string };
  category?: { _id: string; name: string } | string;
  tags?: string[];
  inStock: boolean;
  isFeatured: boolean;
  isActive: boolean;
  images: string[];
  lowStockAt?: number | null;
  stock: number;
  stockSet: boolean;
  avgCost?: number | null;
  lowAt: number;
}

const list = (s?: string) => (s ? s.split(',').map((t) => t.trim()).filter(Boolean) : []);

export default function ProductForm({ productId }: { productId?: string }) {
  // Once a saree is saved or the changes are cancelled the form starts again, so a new saree
  // can't be added twice and an edit starts from the saved copy.
  const [version, startOver] = useResetOnHide();
  return <SareeForm key={version} productId={productId} onFinished={startOver} />;
}

function SareeForm({ productId, onFinished }: { productId?: string; onFinished: () => void }) {
  const editing = !!productId;
  const router = useRouter();
  const qc = useQueryClient();
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dialog, setDialog] = useState<'adjust' | 'history' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: catData } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiGet<{ data: { _id: string; name: string }[] }>('/admin/categories'),
  });
  const productQuery = useQuery({
    queryKey: ['admin-product', productId],
    queryFn: () => apiGet<{ data: ProductData; inventory: { trackingEnabled: boolean } }>(`/admin/products/${productId}`),
    enabled: editing,
  });
  const settingsQuery = useQuery({
    queryKey: ['inventory', 'settings'],
    queryFn: () => apiGet<{ data: InventorySettings }>('/admin/inventory/settings').then((r) => r.data),
    enabled: !editing,
  });
  const product = productQuery.data?.data;
  const trackingEnabled = editing ? !!productQuery.data?.inventory.trackingEnabled : !!settingsQuery.data?.trackingEnabled;
  const defaultLow = settingsQuery.data?.defaultLowStockAt;

  const { register, handleSubmit, reset, control, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '', description: '', mrp: '', sku: '', lowStockAt: '', fabric: '', weave: '', occasion: '', colourName: '', colourHex: '#000000',
      category: '', tags: '', inStock: true, isFeatured: false, isActive: true, openingQty: '', openingCost: '',
    },
  });

  // Fill the form once. Later refetches (after a stock adjustment) update the stock panel only,
  // so they don't wipe edits that haven't been saved.
  const filled = useRef(false);
  useEffect(() => {
    if (!product || filled.current) return;
    filled.current = true;
    reset({
      name: product.name,
      description: product.description ?? '',
      price: product.price,
      mrp: product.mrp ? String(product.mrp) : '',
      sku: product.sku ?? '',
      lowStockAt: product.lowStockAt != null ? String(product.lowStockAt) : '',
      fabric: product.fabric ?? '',
      weave: product.weave ?? '',
      occasion: product.occasion?.join(', ') ?? '',
      colourName: product.colour?.name ?? '',
      colourHex: product.colour?.hex ?? '#000000',
      category: typeof product.category === 'object' ? product.category?._id : product.category ?? '',
      tags: product.tags?.join(', ') ?? '',
      inStock: product.inStock,
      isFeatured: product.isFeatured,
      isActive: product.isActive,
      openingQty: '',
      openingCost: '',
    });
    setImages(product.images ?? []);
  }, [product, reset]);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all(Array.from(files).map((f) => uploadImage(f).then((r) => r.url)));
      setImages((prev) => [...prev, ...urls]);
    } catch (err) {
      toast.error(errorMessage(err, 'Upload failed'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onSubmit = async (v: FormValues) => {
    if (v.isActive && !images.length) {
      toast.error('Add at least one photo before showing this saree on the store');
      return;
    }
    const body = {
      name: v.name,
      description: v.description,
      price: v.price,
      mrp: v.mrp === '' ? 0 : Number(v.mrp),
      sku: v.sku,
      lowStockAt: v.lowStockAt === '' ? null : Number(v.lowStockAt),
      fabric: v.fabric,
      weave: v.weave,
      category: v.category,
      images,
      colour: v.colourName ? { name: v.colourName, hex: v.colourHex ?? '#000000' } : undefined,
      tags: list(v.tags),
      occasion: list(v.occasion),
      isFeatured: v.isFeatured,
      isActive: v.isActive,
      // While tracking is on, in stock follows the stock count.
      ...(!trackingEnabled && { inStock: v.inStock }),
      ...(!editing && v.openingQty !== '' && { openingStock: { qty: Number(v.openingQty), unitCost: v.openingCost === '' ? null : Number(v.openingCost) } }),
    };
    try {
      if (editing) {
        await apiPatch(`/admin/products/${productId}`, body);
        toast.success('Saree saved');
      } else {
        await apiPost('/admin/products', body);
        toast.success(v.isActive ? 'Saree added. It shows on the website within a minute.' : 'Saree saved as a draft');
      }
      qc.invalidateQueries({ queryKey: ['admin-products'] });
      qc.invalidateQueries({ queryKey: ['admin-product', productId] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      setLeaving(true); // keeps the button off until the next page appears
      onFinished();
      router.push('/products');
    } catch (err) {
      toast.error(errorMessage(err, editing ? 'Save failed' : 'Could not add the saree'));
    }
  };

  const isActive = useWatch({ control, name: 'isActive' });

  if (editing && productQuery.isLoading) return <div className="card max-w-3xl"><div className="skeleton h-96" /></div>;
  if (editing && productQuery.isError) return <p className="text-error">{(productQuery.error as Error).message}</p>;

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-display text-4xl text-secondary">{editing ? 'Edit Saree' : 'New Saree'}</h1>
        <button onClick={() => router.back()} className="btn-ghost">← Back</button>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Images */}
        <div className="card">
          <h2 className="font-display text-2xl font-medium text-secondary mb-4">Saree Photos</h2>
          <div
            className="border-2 border-dashed border-border rounded-sm p-8 text-center cursor-pointer hover:border-primary transition-colors"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
          >
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
            {uploading ? (
              <p className="text-tertiary">Uploading…</p>
            ) : (
              <>
                <svg className="w-8 h-8 mx-auto mb-3 text-primary" fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M12 4v12M7 9l5-5 5 5" /></svg>
                <p className="font-semibold text-secondary">Drag & drop photos here</p>
                <p className="text-sm text-tertiary">or click to browse · JPG, PNG, WebP</p>
              </>
            )}
          </div>
          {images.length > 0 && (
            <div className="flex flex-wrap gap-3 mt-4">
              {images.map((url, i) => (
                <div key={url} className="relative w-20 h-24 rounded-sm overflow-hidden border border-border group">
                  <Image src={url} alt="" fill sizes="80px" className="object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((imgs) => imgs.filter((_, j) => j !== i))}
                    className="absolute top-1 right-1 w-5 h-5 bg-error rounded-full text-white text-xs opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity flex items-center justify-center"
                    aria-label="Remove photo"
                  >×</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Basic info */}
        <div className="card space-y-4">
          <h2 className="font-display text-2xl font-medium text-secondary">Basic Information</h2>
          <div>
            <label className="label" htmlFor="name">Saree name *</label>
            <input id="name" {...register('name')} placeholder="e.g. Banarasi Silk Saree in Red" className="input" />
            {errors.name && <p className="text-xs text-error mt-1">{errors.name.message}</p>}
          </div>
          <div>
            <label className="label" htmlFor="description">Description {isActive && '*'}</label>
            <textarea id="description" {...register('description')} rows={4} placeholder="Describe the saree — material, finish, craftsmanship…" className="input resize-none" />
            {errors.description && <p className="text-xs text-error mt-1">{errors.description.message}</p>}
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="category">Category *</label>
              <select id="category" {...register('category')} className="input">
                <option value="">Select category</option>
                {(catData?.data ?? []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
              {errors.category && <p className="text-xs text-error mt-1">{errors.category.message}</p>}
            </div>
            <div>
              <label className="label" htmlFor="fabric">Fabric</label>
              <input id="fabric" {...register('fabric')} placeholder="e.g. Silk, Cotton, Georgette" className="input" />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="weave">Weave / Work</label>
              <input id="weave" {...register('weave')} placeholder="e.g. Banarasi, Kanjivaram" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="occasion">Occasion (comma-separated)</label>
              <input id="occasion" {...register('occasion')} placeholder="Wedding, Festive, Casual" className="input" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="colourName">Colour Name</label>
              <input id="colourName" {...register('colourName')} placeholder="e.g. Deep Red" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="colourHex">Colour</label>
              <input id="colourHex" {...register('colourHex')} type="color" className="input h-10 p-1 cursor-pointer" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="tags">Tags (comma-separated)</label>
            <input id="tags" {...register('tags')} placeholder="bridal, bestseller, new-arrival" className="input" />
          </div>
        </div>

        {/* Price */}
        <div className="card space-y-4">
          <h2 className="font-display text-2xl font-medium text-secondary">Price</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="label" htmlFor="price">Selling price (₹) *</label>
              <input id="price" {...register('price', { valueAsNumber: true })} type="number" min={0} step="any" placeholder="4999" className="input" />
              {errors.price && <p className="text-xs text-error mt-1">{errors.price.message}</p>}
            </div>
            <div>
              <label className="label" htmlFor="mrp">MRP (₹)</label>
              <input id="mrp" {...register('mrp')} type="number" min={0} step="any" placeholder="6999" className="input" />
              {errors.mrp && <p className="text-xs text-error mt-1">{errors.mrp.message}</p>}
            </div>
            <div>
              <label className="label" htmlFor="sku">SKU</label>
              <input id="sku" {...register('sku')} placeholder={editing ? '' : 'Assigned automatically'} className="input font-mono uppercase" spellCheck={false} />
              {errors.sku && <p className="text-xs text-error mt-1">{errors.sku.message}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input {...register('isActive')} type="checkbox" className="accent-primary w-4 h-4" />
              <span className="text-sm font-semibold text-secondary">Visible on store</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input {...register('isFeatured')} type="checkbox" className="accent-primary w-4 h-4" />
              <span className="text-sm font-semibold text-secondary">Featured on Homepage</span>
            </label>
            {!trackingEnabled && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input {...register('inStock')} type="checkbox" className="accent-primary w-4 h-4" />
                <span className="text-sm font-semibold text-secondary">In stock</span>
              </label>
            )}
          </div>
          {!isActive && <p className="text-xs text-tertiary">Drafts are hidden from the store. Untick to hide a saree without deleting it.</p>}
        </div>

        {/* Stock */}
        <div className="card space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl font-medium text-secondary">Stock</h2>
            <Link href="/inventory" className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary hover:text-primary-light">Inventory →</Link>
          </div>
          {editing && product ? (
            <>
              <dl className="grid grid-cols-3 gap-px bg-border border border-border">
                <div className="bg-card px-4 py-3"><dt className="label !mb-1">In stock</dt><dd className="font-display text-3xl text-secondary tabular-nums">{product.stockSet ? product.stock : '—'}</dd></div>
                <div className="bg-card px-4 py-3"><dt className="label !mb-1">Average cost</dt><dd className="font-display text-3xl text-secondary tabular-nums">{inr2(product.avgCost ?? null)}</dd></div>
                <div className="bg-card px-4 py-3"><dt className="label !mb-1">Value</dt><dd className="font-display text-3xl text-secondary tabular-nums">{product.avgCost != null ? inr(product.stock * product.avgCost) : '—'}</dd></div>
              </dl>
              <p className="text-xs text-tertiary">
                {trackingEnabled
                  ? 'Stock changes through purchases, orders, adjustments and stock counts, so every change is in the history.'
                  : 'Tracking is off: the store uses the In stock tick above until you start tracking on the Inventory page.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href="/inventory/purchases/new" className="btn-secondary px-4 py-2">Record purchase</Link>
                <button type="button" onClick={() => setDialog('adjust')} className="btn-ghost">{product.stockSet ? 'Adjust stock' : 'Enter stock'}</button>
                <button type="button" onClick={() => setDialog('history')} className="btn-ghost">History</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-tertiary">
                Pieces you have right now, and what one cost you. Leave blank if you&apos;ll record a purchase for it instead.
                {trackingEnabled && ' With tracking on, a saree with no stock shows as sold out.'}
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="label" htmlFor="openingQty">Opening pieces</label>
                  <input id="openingQty" {...register('openingQty')} type="number" min={0} step={1} className="input" placeholder="e.g. 3" />
                  {errors.openingQty && <p className="text-xs text-error mt-1">{errors.openingQty.message}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="openingCost">Cost per piece (₹)</label>
                  <input id="openingCost" {...register('openingCost')} type="number" min={0} step="0.01" className="input" placeholder="Optional" />
                  {errors.openingCost && <p className="text-xs text-error mt-1">{errors.openingCost.message}</p>}
                </div>
              </div>
            </>
          )}
          <div className="sm:w-1/2">
            <label className="label" htmlFor="lowStockAt">Low-stock alert at</label>
            <input id="lowStockAt" {...register('lowStockAt')} type="number" min={0} step={1} className="input" placeholder={`Default: ${product ? product.lowAt : defaultLow ?? 1}`} />
            {errors.lowStockAt && <p className="text-xs text-error mt-1">{errors.lowStockAt.message}</p>}
            <p className="text-xs text-tertiary mt-1">pieces or fewer. Blank uses the inventory setting.</p>
          </div>
        </div>

        <div className="flex gap-4">
          <button type="submit" disabled={isSubmitting || uploading || leaving} className="btn-primary h-12 px-8">
            {isSubmitting || leaving ? 'Saving…' : editing ? 'Save Changes' : isActive ? 'Publish Saree' : 'Save Draft'}
          </button>
          <button
            type="button"
            onClick={() => {
              onFinished();
              router.back();
            }}
            className="btn-ghost h-12"
          >
            Cancel
          </button>
        </div>
      </form>

      {dialog === 'adjust' && product && (
        <AdjustStockDialog
          product={{ _id: product._id, name: product.name, sku: product.sku ?? '', stock: product.stock, stockSet: product.stockSet, avgCost: product.avgCost ?? null }}
          trackingEnabled={trackingEnabled}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'history' && product && <StockHistoryDialog productId={product._id} productName={product.name} onClose={() => setDialog(null)} />}
    </div>
  );
}
