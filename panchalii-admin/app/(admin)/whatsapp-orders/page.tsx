'use client';
import { Fragment, useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiPatch } from '../../../lib/api';
import RestockDialog from '../../../components/inventory/RestockDialog';

interface WhatsappOrder {
  _id: string;
  code: string;
  user?: { name: string; email: string; phone?: string } | null;
  items: { product: string; name: string; price: number; qty: number; lineTotal: number }[];
  subtotal: number;
  shippingCharge: number;
  total: number;
  customerName: string;
  customerPhone: string;
  status: string;
  staffNote: string;
  stockDeducted?: boolean;
  stockShort?: { name: string; qty: number }[];
  createdAt: string;
}

type Patch = Partial<Pick<WhatsappOrder, 'status' | 'staffNote' | 'customerName' | 'customerPhone'>> & { restock?: boolean };

const STATUSES = ['all', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

const statusColors: Record<string, string> = {
  pending: 'bg-amber-400/10 text-amber-300',
  confirmed: 'bg-sky-400/10 text-sky-300',
  shipped: 'bg-violet-400/10 text-violet-300',
  delivered: 'bg-emerald-400/10 text-emerald-300',
  cancelled: 'bg-red-400/10 text-red-300',
};

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const waLink = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
};

export default function WhatsappOrdersPage() {
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<WhatsappOrder | null>(null);
  const qc = useQueryClient();

  // Search as the code is typed, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-whatsapp-orders', status, query, page],
    queryFn: () => apiGet<{ data: WhatsappOrder[]; pagination: { total: number; pages: number } }>(
      `/admin/whatsapp-orders?page=${page}&limit=20${status !== 'all' ? `&status=${status}` : ''}${query ? `&search=${encodeURIComponent(query)}` : ''}`
    ),
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Patch }) => apiPatch(`/admin/whatsapp-orders/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-whatsapp-orders'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      setCancelling(null);
      toast.success('Order updated');
    },
    // e.g. "Only 1 left of …" when confirming: nothing is changed, so staff can tell the customer.
    onError: (err: Error) => toast.error(err.message, { duration: 8000 }),
  });

  const changeStatus = (o: WhatsappOrder, status: string) => {
    if (status === 'cancelled' && o.status !== 'cancelled') setCancelling(o);
    else update.mutate({ id: o._id, patch: { status } });
  };

  const orders = data?.data ?? [];
  const pagination = data?.pagination;

  return (
    <div>
      <h1 className="font-display text-4xl text-secondary mb-2">WhatsApp Orders</h1>
      <p className="text-sm text-tertiary mb-6">Orders customers started from the bag. Confirm address and payment in the WhatsApp chat, then update the status here.</p>

      <div className="flex flex-wrap items-center gap-2 mb-6">
        {STATUSES.map(s => (
          <button
            key={s}
            onClick={() => { setStatus(s); setPage(1); }}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors capitalize ${status === s ? 'bg-primary text-ink' : 'border border-border text-tertiary hover:border-primary hover:text-secondary'}`}
          >
            {s}
          </button>
        ))}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search code, e.g. 1001"
          className="input sm:w-56 sm:ml-auto"
          aria-label="Search by order code"
        />
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted">
            <tr>
              <th className="text-left px-4 py-3 font-semibold text-tertiary">Order</th>
              <th className="text-left px-4 py-3 font-semibold text-tertiary hidden md:table-cell">Customer</th>
              <th className="text-left px-4 py-3 font-semibold text-tertiary">Total</th>
              <th className="text-left px-4 py-3 font-semibold text-tertiary">Status</th>
              <th className="text-left px-4 py-3 font-semibold text-tertiary hidden lg:table-cell">Date</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 6 }).map((_, i) => (
              <tr key={i} className="border-b border-border">
                {[1, 2, 3, 4, 5].map(j => <td key={j} className="px-4 py-3"><div className="skeleton h-4 w-full" /></td>)}
              </tr>
            ))}
            {!isLoading && orders.map((o) => {
              const name = o.customerName || o.user?.name || '';
              const phone = o.customerPhone || o.user?.phone || '';
              const open = openId === o._id;
              return (
                <Fragment key={o._id}>
                  <tr className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors">
                    <td className="px-4 py-3">
                      <button onClick={() => setOpenId(open ? null : o._id)} className="font-semibold text-secondary hover:text-primary" aria-expanded={open}>
                        {o.code} <span className="text-tertiary text-xs">{open ? '▲' : '▼'}</span>
                      </button>
                      <p className="text-xs text-tertiary line-clamp-1">{o.items.map(i => `${i.name}×${i.qty}`).join(', ')}</p>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <p className="font-semibold text-secondary">{name || '—'}</p>
                      {phone && <a href={waLink(phone)} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">{phone}</a>}
                    </td>
                    <td className="px-4 py-3 font-bold text-secondary">{rupees(o.total)}</td>
                    <td className="px-4 py-3">
                      <select
                        value={o.status}
                        onChange={e => changeStatus(o, e.target.value)}
                        className={`badge capitalize border-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary ${statusColors[o.status] ?? 'bg-muted text-tertiary'}`}
                        aria-label={`Status of ${o.code}`}
                      >
                        {STATUSES.filter(s => s !== 'all').map(s => <option key={s} value={s} className="capitalize bg-page text-secondary">{s}</option>)}
                      </select>
                      {!!o.stockShort?.length && <span className="badge ml-1 bg-red-400/15 text-red-300" title={o.stockShort.map((x) => `${x.name} ×${x.qty}`).join(', ')}>Short</span>}
                    </td>
                    <td className="px-4 py-3 text-tertiary hidden lg:table-cell">{new Date(o.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
                  </tr>
                  {open && (
                    <tr className="border-b border-border bg-muted/30">
                      <td colSpan={5} className="px-4 py-5">
                        <OrderDetail order={o} saving={update.isPending} onSave={(patch) => update.mutate({ id: o._id, patch })} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!isLoading && !orders.length && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-tertiary">No WhatsApp orders yet</td></tr>
            )}
          </tbody>
        </table>
        {pagination && pagination.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/50">
            <p className="text-sm text-tertiary">{pagination.total} orders</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-ghost text-sm py-1 px-3">← Prev</button>
              <span className="text-sm text-tertiary">{page} / {pagination.pages}</span>
              <button onClick={() => setPage(p => Math.min(pagination.pages, p + 1))} disabled={page === pagination.pages} className="btn-ghost text-sm py-1 px-3">Next →</button>
            </div>
          </div>
        )}
      </div>

      {cancelling && (
        <RestockDialog
          code={cancelling.code}
          status="cancelled"
          stockDeducted={!!cancelling.stockDeducted}
          busy={update.isPending}
          onConfirm={(restock) => update.mutate({ id: cancelling._id, patch: { status: 'cancelled', restock } })}
          onClose={() => setCancelling(null)}
        />
      )}
    </div>
  );
}

function OrderDetail({ order, saving, onSave }: { order: WhatsappOrder; saving: boolean; onSave: (patch: Patch) => void }) {
  const [customerName, setCustomerName] = useState(order.customerName || order.user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(order.customerPhone || order.user?.phone || '');
  const [staffNote, setStaffNote] = useState(order.staffNote);

  return (
    <div className="grid md:grid-cols-2 gap-6">
      <div>
        <p className="eyebrow mb-3">Items</p>
        <ul className="space-y-1.5 text-secondary">
          {order.items.map((i) => (
            <li key={i.product} className="flex justify-between gap-4"><span>{i.name} × {i.qty}</span><span>{rupees(i.lineTotal)}</span></li>
          ))}
        </ul>
        <dl className="mt-3 pt-3 border-t border-border space-y-1 text-tertiary">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{rupees(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt>Shipping</dt><dd>{order.shippingCharge ? rupees(order.shippingCharge) : 'Free'}</dd></div>
          <div className="flex justify-between font-semibold text-secondary"><dt>Total</dt><dd>{rupees(order.total)}</dd></div>
        </dl>
        {order.user?.email && <p className="text-xs text-tertiary mt-3">Signed-in customer: {order.user.email}</p>}
        <p className="text-xs text-tertiary mt-3">
          {order.stockDeducted
            ? 'Pieces taken out of stock when the order was confirmed.'
            : order.status === 'cancelled'
              ? 'No stock is held for this order.'
              : 'Confirming takes these pieces out of stock. If any saree has too few left, you’ll be told before anything changes.'}
        </p>
        {!!order.stockShort?.length && (
          <p className="text-xs text-error mt-1">Not enough stock: {order.stockShort.map((x) => `${x.name} ×${x.qty}`).join(', ')}. Tell the customer.</p>
        )}
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => { e.preventDefault(); onSave({ customerName: customerName.trim(), customerPhone: customerPhone.trim(), staffNote: staffNote.trim() }); }}
      >
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><span className="label">Customer name</span><input className="input" value={customerName} onChange={e => setCustomerName(e.target.value)} maxLength={100} /></label>
          <label className="block"><span className="label">WhatsApp number</span><input className="input" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} maxLength={20} inputMode="tel" placeholder="98765 43210" /></label>
        </div>
        <label className="block"><span className="label">Staff note (address, payment, courier)</span><textarea className="input min-h-24" value={staffNote} onChange={e => setStaffNote(e.target.value)} maxLength={1000} /></label>
        <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving…' : 'Save details'}</button>
      </form>
    </div>
  );
}
