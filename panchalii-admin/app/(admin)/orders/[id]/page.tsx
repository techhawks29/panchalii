'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import Image from 'next/image';
import { apiGet, apiPatch } from '../../../../lib/api';
import RestockDialog from '../../../../components/inventory/RestockDialog';

interface OrderDetail {
  _id: string;
  orderNumber: string;
  user: { _id: string; name: string; email: string; phone?: string };
  // name/image are snapshotted at purchase; product may have changed or been deleted since
  items: { product?: { _id: string; name?: string; images?: string[] } | string; name: string; image?: string; qty: number; price: number; lineTotal?: number }[];
  address: { name: string; phone: string; line1: string; line2?: string; city: string; state: string; pincode: string };
  subtotal: number;
  couponDiscount?: number;
  shippingCharge?: number;
  total: number;
  status: string;
  payment: { status: string; razorpayPaymentId?: string; razorpayOrderId?: string };
  timeline: { status: string; note?: string; at: string }[];
  stockDeducted?: boolean;
  stockShort?: { name: string; qty: number }[];
  createdAt: string;
}

const statusColors: Record<string, string> = {
  pending: 'bg-amber-400/10 text-amber-300',
  confirmed: 'bg-sky-400/10 text-sky-300',
  processing: 'bg-sky-400/10 text-sky-300',
  shipped: 'bg-violet-400/10 text-violet-300',
  delivered: 'bg-emerald-400/10 text-emerald-300',
  cancelled: 'bg-red-400/10 text-red-300',
};

const itemImage = (item: OrderDetail['items'][number]) =>
  item.image || (typeof item.product === 'object' ? item.product?.images?.[0] : undefined);

const STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-order', id],
    queryFn: () => apiGet<{ data: OrderDetail }>(`/admin/orders/${id}`),
  });

  const updateStatus = useMutation({
    mutationFn: ({ status, restock }: { status: string; restock?: boolean }) =>
      apiPatch(`/admin/orders/${id}/status`, { status, ...(restock !== undefined && { restock }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-order', id] });
      qc.invalidateQueries({ queryKey: ['admin-orders'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      setConfirming(null);
      toast.success('Status updated');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const o = data?.data;

  if (isLoading) return <div className="card"><div className="skeleton h-64" /></div>;
  if (!o) return <p className="text-tertiary">Order not found</p>;

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 mb-6">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-4xl text-secondary break-all">{o.orderNumber}</h1>
          <p className="text-tertiary text-sm">{new Date(o.createdAt).toLocaleString('en-IN')}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`badge capitalize text-sm ${statusColors[o.status] ?? 'bg-muted text-tertiary'}`}>{o.status}</span>
          <button onClick={() => router.back()} className="btn-ghost">← Back</button>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Items */}
        <div className="lg:col-span-2 space-y-4">
          <div className="card">
            <h2 className="font-display text-2xl font-medium text-secondary mb-4">Items</h2>
            <div className="space-y-3">
              {o.items.map((item, i) => (
                <div key={i} className="flex gap-3">
                  <div className="w-14 h-18 bg-muted rounded-sm overflow-hidden shrink-0 relative">
                    {itemImage(item) && <Image src={itemImage(item)!} alt="" fill sizes="56px" className="object-cover" />}
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold text-secondary text-sm">{item.name || (typeof item.product === 'object' ? item.product?.name : '')}</p>
                    <p className="text-xs text-tertiary">Qty: {item.qty}</p>
                    <p className="text-sm font-bold text-secondary">₹{(item.lineTotal ?? item.price * item.qty).toLocaleString('en-IN')}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-border mt-4 pt-4 space-y-1 text-sm">
              <div className="flex justify-between text-tertiary"><span>Subtotal</span><span>₹{o.subtotal.toLocaleString('en-IN')}</span></div>
              {!!o.couponDiscount && <div className="flex justify-between text-primary"><span>Discount</span><span>−₹{o.couponDiscount.toLocaleString('en-IN')}</span></div>}
              <div className="flex justify-between text-tertiary"><span>Shipping</span><span>{o.shippingCharge ? `₹${o.shippingCharge.toLocaleString('en-IN')}` : 'Free'}</span></div>
              <div className="flex justify-between font-bold text-secondary text-base pt-2 border-t border-border"><span>Total</span><span>₹{o.total.toLocaleString('en-IN')}</span></div>
            </div>
          </div>

          {/* Timeline */}
          <div className="card">
            <h2 className="font-display text-2xl font-medium text-secondary mb-4">Order Timeline</h2>
            <div className="space-y-3">
              {o.timeline.map((t, i) => (
                <div key={i} className="flex gap-3">
                  <div className="w-2 h-2 bg-primary rounded-full mt-1.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-secondary capitalize">{t.status}</p>
                    {t.note && <p className="text-xs text-tertiary">{t.note}</p>}
                    <p className="text-xs text-tertiary">{new Date(t.at).toLocaleString('en-IN')}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right panel */}
        <div className="space-y-4">
          {/* Update status */}
          <div className="card">
            <h2 className="font-display text-2xl font-medium text-secondary mb-3">Update Status</h2>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {STATUSES.map(s => (
                <button
                  key={s}
                  onClick={() => (['cancelled', 'refunded'].includes(s) && !['cancelled', 'refunded'].includes(o.status) ? setConfirming(s) : updateStatus.mutate({ status: s }))}
                  disabled={o.status === s || updateStatus.isPending}
                  className={`w-full text-left px-4 py-2.5 rounded-sm text-sm font-semibold capitalize transition-colors ${
                    o.status === s ? 'bg-primary/10 text-secondary' : 'hover:bg-muted text-tertiary'
                  }`}
                >
                  {o.status === s && '✓ '}{s}
                </button>
              ))}
            </div>
          </div>

          {/* Stock */}
          {!!o.stockShort?.length && (
            <div className="card border-error/50">
              <h2 className="font-display text-2xl font-medium text-secondary mb-2">Not enough stock</h2>
              <p className="text-sm text-tertiary mb-2">When this order was paid, these pieces weren&apos;t in stock:</p>
              <ul className="text-sm text-secondary mb-3">{o.stockShort.map((x, i) => <li key={i}>{x.name} × {x.qty}</li>)}</ul>
              <p className="text-xs text-tertiary">Contact the customer: offer another saree or a refund.</p>
            </div>
          )}
          {o.stockDeducted && !o.stockShort?.length && (
            <p className="text-xs text-tertiary px-1">Pieces taken out of stock.</p>
          )}

          {/* Customer */}
          <div className="card">
            <h2 className="font-display text-2xl font-medium text-secondary mb-3">Customer</h2>
            <p className="font-semibold text-secondary">{o.user?.name}</p>
            <p className="text-sm text-tertiary">{o.user?.email}</p>
            {o.user?.phone && <p className="text-sm text-tertiary">{o.user.phone}</p>}
          </div>

          {/* Address */}
          <div className="card">
            <h2 className="font-display text-2xl font-medium text-secondary mb-3">Delivery Address</h2>
            <p className="font-semibold text-secondary text-sm">{o.address.name}</p>
            <p className="text-sm text-tertiary">{o.address.line1}{o.address.line2 ? `, ${o.address.line2}` : ''}</p>
            <p className="text-sm text-tertiary">{o.address.city}, {o.address.state} — {o.address.pincode}</p>
            <p className="text-sm text-tertiary">{o.address.phone}</p>
          </div>

          {/* Payment */}
          <div className="card">
            <h2 className="font-display text-2xl font-medium text-secondary mb-3">Payment</h2>
            <span className={`badge capitalize ${o.payment.status === 'paid' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'}`}>
              {o.payment.status}
            </span>
            {o.payment.razorpayPaymentId && <p className="text-xs text-tertiary mt-2 font-mono">{o.payment.razorpayPaymentId}</p>}
          </div>
        </div>
      </div>

      {confirming && (
        <RestockDialog
          code={o.orderNumber}
          status={confirming}
          stockDeducted={!!o.stockDeducted}
          busy={updateStatus.isPending}
          onConfirm={(restock) => updateStatus.mutate({ status: confirming, restock })}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
