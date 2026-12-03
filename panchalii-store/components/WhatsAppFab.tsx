'use client';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { useCartStore } from '../lib/stores/cart.store';
import { isWhatsappOrderingEnabled, openWhatsappChat, placeWhatsappOrder } from '../lib/whatsappOrder';
import { WhatsApp } from './Icons';

// The cart page has its own WhatsApp button; checkout, sign-in and order success stay focused.
const HIDDEN_ON = ['/cart', '/checkout', '/auth', '/order'];

/**
 * Floating "Order on WhatsApp": sends the bag as an order, or opens a chat when the bag is empty.
 * On desktop it sits above the home hero's corner label (bottom-8 right-8) instead of covering it.
 */
export default function WhatsAppFab() {
  const pathname = usePathname();
  const items = useCartStore((s) => s.items);
  const [sending, setSending] = useState(false);
  if (!isWhatsappOrderingEnabled || HIDDEN_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

  const onClick = async () => {
    if (sending) return;
    if (!items.length) {
      const onProduct = pathname.startsWith('/shop/');
      openWhatsappChat(onProduct ? `Hi, I'd like to order this saree from Panchalii:\n${window.location.href}` : "Hi, I'd like to order from Panchalii.");
      return;
    }
    setSending(true);
    try {
      await placeWhatsappOrder(items);
    } finally {
      setSending(false);
    }
  };

  const label = sending ? 'Opening WhatsApp…' : 'Order on WhatsApp';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={sending}
      aria-label={label}
      className="fixed z-40 right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] md:right-8 md:bottom-16 inline-flex items-center justify-center gap-2.5 w-14 h-14 md:w-auto md:h-12 md:pl-4 md:pr-5 rounded-full bg-[#0F1A0F] border border-gold/60 text-cream shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition hover:-translate-y-0.5 hover:border-gold disabled:opacity-70"
    >
      <span className="w-6 h-6 md:w-[22px] md:h-[22px] shrink-0 inline-flex text-[#25D366] [&>svg]:w-full [&>svg]:h-full">
        <WhatsApp />
      </span>
      <span className="hidden md:inline text-[11px] font-semibold uppercase tracking-[0.18em]">{label}</span>
    </button>
  );
}
