import { apiPost } from './api';
import { BUSINESS } from './business';
import { inr } from './format';
import type { CartItem } from './stores/cart.store';

/**
 * WhatsApp click-to-chat ordering: logs the bag as a WhatsApp order (so staff can
 * track it by its WA- code) and opens a chat with Panchalii with the order typed in.
 */
export const isWhatsappOrderingEnabled = Boolean(BUSINESS.whatsapp);

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const chatUrl = (text: string) => `https://wa.me/${BUSINESS.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

// Used when the API can't be reached, so the customer is never stuck.
const fallbackMessage = (items: CartItem[]) => {
  const subtotal = items.reduce((sum, i) => sum + i.product.price * i.qty, 0);
  const shipping = subtotal >= BUSINESS.freeShippingAbove ? 0 : BUSINESS.shippingFee;
  return [
    'New order — Panchalii',
    '',
    ...items.map((i, n) => `${n + 1}. ${i.product.name} ×${i.qty} — ${inr(i.product.price * i.qty)}`),
    '',
    `Subtotal: ${inr(subtotal)}`,
    `Shipping: ${shipping ? inr(shipping) : 'Free'}`,
    `Total: ${inr(subtotal + shipping)}`,
    '',
    'Please share your delivery address and preferred payment method.',
  ].join('\n');
};

export async function placeWhatsappOrder(items: CartItem[]): Promise<void> {
  // Open the tab inside the click so popup blockers allow it; point it at WhatsApp once we have the link.
  const tab = isMobile() ? null : window.open('', '_blank');
  let url: string;
  try {
    const res = await apiPost<{ data: { code: string; message: string } }>('/public/whatsapp-order', {
      items: items.map((i) => ({ productId: i.product._id, qty: i.qty })),
    });
    url = chatUrl(res.data.message);
  } catch {
    url = chatUrl(fallbackMessage(items));
  }
  openUrl(url, tab);
}

/** Plain chat with Panchalii, for customers whose bag is empty. Call it inside the click. */
export function openWhatsappChat(text: string): void {
  openUrl(chatUrl(text), null);
}

function openUrl(url: string, tab: Window | null): void {
  if (tab && !tab.closed) {
    tab.opener = null;
    tab.location.href = url;
  } else if (isMobile()) {
    window.location.href = url;
  } else {
    window.open(url, '_blank', 'noopener');
  }
}
