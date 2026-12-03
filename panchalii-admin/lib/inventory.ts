// Shapes returned by /v1/admin/inventory/*, and the formatting the inventory pages share.

export type StockStatus = 'unset' | 'out' | 'low' | 'ok';

export interface StockRow {
  _id: string;
  name: string;
  slug: string;
  sku: string;
  image: string;
  category: string;
  price: number;
  mrp: number;
  isActive: boolean;
  inStock: boolean;
  stock: number;
  stockSet: boolean;
  avgCost: number | null;
  lowStockAt: number | null;
  lowAt: number;
  value: number | null;
  margin: number | null;
  status: StockStatus;
  lastSoldAt: string | null;
  lastPurchasedAt: string | null;
  stockSetAt: string | null;
}

export interface InventorySettings {
  trackingEnabled: boolean;
  trackingStartedAt: string | null;
  gstRegistered: boolean;
  defaultLowStockAt: number;
  slowAfterDays: number;
  skuPrefix: string;
}

export interface Kpis {
  sarees: number;
  pieces: number;
  valueAtCost: number;
  valueAtPrice: number;
  lowStock: number;
  soldOut: number;
  slow: number;
  costMissing: number;
  notEntered: number;
  withoutSku: number;
  onStore: number;
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  pages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface Paginated<T> {
  data: T[];
  pagination: Pagination;
}

export type MovementType = 'opening' | 'purchase' | 'sale' | 'return' | 'adjustment' | 'count' | 'void';

export interface Movement {
  _id: string;
  type: MovementType;
  qty: number;
  short: number;
  unitCost: number | null;
  unitPrice: number | null;
  stockBefore: number;
  stockAfter: number;
  avgCostAfter: number | null;
  ref?: { kind?: 'order' | 'whatsappOrder' | 'purchase' | 'count' | 'import'; id?: string; code?: string };
  reason: string;
  note: string;
  user?: { _id: string; name: string } | null;
  createdAt: string;
}

export interface Supplier {
  _id: string;
  name: string;
  phone: string;
  city: string;
  gstin: string;
  notes: string;
  isActive: boolean;
  bills?: number;
  pieces?: number;
  spent?: number;
  lastBillDate?: string | null;
}

export interface PurchaseItem {
  product: string | { _id: string; name: string; slug: string; sku?: string; images?: string[]; price: number; mrp?: number; isActive: boolean };
  name: string;
  sku: string;
  qty: number;
  unitCost: number;
  gstRate: number;
  gstAmount: number;
  freightShare: number;
  landedCost: number;
}

export interface Purchase {
  _id: string;
  code: string;
  supplier?: string | { _id: string; name: string; phone?: string; city?: string; gstin?: string } | null;
  supplierName: string;
  billNumber: string;
  billDate: string;
  gstClaimable: boolean;
  freight: number;
  items: PurchaseItem[];
  pieces: number;
  subtotal: number;
  gstTotal: number;
  total: number;
  billImages: string[];
  notes: string;
  createdBy?: { name: string } | string;
  voidedAt?: string | null;
  voidedBy?: { name: string } | string | null;
  voidReason?: string;
  createdAt: string;
}

export const REASONS = [
  { value: 'damaged', label: 'Damaged' },
  { value: 'lost', label: 'Lost or stolen' },
  { value: 'gift', label: 'Given as a gift' },
  { value: 'sample', label: 'Sample or photo shoot' },
  { value: 'correction', label: 'Correction' },
  { value: 'other', label: 'Other' },
] as const;

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  opening: 'Opening stock',
  purchase: 'Purchase',
  sale: 'Sale',
  return: 'Back in stock',
  adjustment: 'Adjustment',
  count: 'Stock count',
  void: 'Purchase voided',
};

/** ₹1,23,456 — whole rupees. */
export const inr = (n: number | null | undefined) => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);

/** ₹1,234.50 — for costs per piece, which are often not whole rupees. */
export const inr2 = (n: number | null | undefined) =>
  n == null ? '—' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 1000) / 10}%`);

export const dateIN = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const dateTimeIN = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

/** Bill dates are stored as UTC midnight of the date printed on the bill. */
export const billDateIN = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Today in India as YYYY-MM-DD, for date inputs. */
export const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export const STATUS_BADGE: Record<StockStatus, { label: string; className: string }> = {
  ok: { label: 'In stock', className: 'bg-emerald-400/10 text-emerald-300' },
  low: { label: 'Low', className: 'bg-amber-400/10 text-amber-300' },
  out: { label: 'Sold out', className: 'bg-red-400/10 text-red-300' },
  unset: { label: 'Not entered', className: 'bg-white/5 text-tertiary' },
};

export const errorMessage = (err: unknown, fallback = 'Something went wrong') => (err instanceof Error ? err.message : fallback);
