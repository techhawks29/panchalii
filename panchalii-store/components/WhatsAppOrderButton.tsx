'use client';
import { useState } from 'react';
import { useCartStore } from '../lib/stores/cart.store';
import { isWhatsappOrderingEnabled, placeWhatsappOrder } from '../lib/whatsappOrder';
import { WhatsApp } from './Icons';

/** "Order on WhatsApp" for the whole bag; hidden until BUSINESS.whatsapp is set. */
export default function WhatsAppOrderButton({ className = '' }: { className?: string }) {
  const items = useCartStore((s) => s.items);
  const [sending, setSending] = useState(false);
  if (!isWhatsappOrderingEnabled || !items.length) return null;

  const onClick = async () => {
    if (sending) return;
    setSending(true);
    try {
      await placeWhatsappOrder(items);
    } finally {
      setSending(false);
    }
  };

  return (
    <button type="button" onClick={onClick} disabled={sending} className={`btn-primary w-full disabled:opacity-60 ${className}`}>
      <span className="w-[18px] h-[18px] shrink-0 inline-flex [&>svg]:w-full [&>svg]:h-full"><WhatsApp /></span>
      {sending ? 'Opening WhatsApp…' : 'Order on WhatsApp'}
    </button>
  );
}
