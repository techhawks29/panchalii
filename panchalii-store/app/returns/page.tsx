import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoPage, Section } from '../../components/InfoPage';
import { BUSINESS } from '../../lib/business';

export const metadata: Metadata = { title: 'Returns, Cancellations & Refunds — Panchalii', description: 'How to cancel an order, return a saree, and when refunds are made.' };

export default function ReturnsPage() {
  return (
    <InfoPage current="/returns" eyebrow="Help" title="Returns & Refunds" intro="We want you to love every drape. If something isn't right, here is how we'll make it right.">
      <Section title="Cancelling an order">
        <ul>
          <li>You can cancel any order <strong>before it is dispatched</strong>. <Link href="/contact">Contact us</Link> with your order number and we&apos;ll cancel it and refund the full amount.</li>
          <li>Once an order has shipped it can&apos;t be cancelled, but you can return it under the policy below.</li>
          <li>In rare cases — for example if an item turns out to be unavailable — we may cancel an order ourselves. You&apos;ll be told and refunded in full.</li>
        </ul>
      </Section>

      <Section title="Returns and exchanges">
        <p>You can request a return or exchange within <strong>{BUSINESS.returnWindowDays} days of delivery</strong>, as long as the saree is:</p>
        <ul>
          <li>Unused, unwashed and without alterations — including the blouse piece, which must be uncut.</li>
          <li>Returned with its original tags, packaging and any accompanying items.</li>
        </ul>
        <p>Items described as non-returnable on their product page (for example customised or stitched pieces) can&apos;t be returned unless they arrive damaged or incorrect.</p>
        <p>Exchanges are subject to availability. If the piece you&apos;d like isn&apos;t available, we&apos;ll refund you instead.</p>
      </Section>

      <Section title="Damaged, defective or wrong items">
        <p>
          If your saree arrives damaged, defective or isn&apos;t what you ordered, tell us within <strong>{BUSINESS.damageReportHours} hours of delivery</strong> with
          photos and, if possible, an unboxing video. We&apos;ll arrange a free pickup and send a replacement or a full refund — including any shipping charge you paid.
        </p>
      </Section>

      <Section title="Please note">
        <p>
          Our sarees are handwoven and hand-finished. Small irregularities in weave, slight variations in colour from what you see on screen, and minor
          differences in zari are part of the character of a handcrafted piece and aren&apos;t considered defects.
        </p>
      </Section>

      <Section title="How to request a return">
        <ol>
          <li><Link href="/contact">Contact us</Link> with your order number and the reason for the return.</li>
          <li>We&apos;ll confirm and arrange a pickup, or share the address to send it to if pickup isn&apos;t available in your area.</li>
          <li>Once the saree reaches us, we check it — usually within 2 business days — and let you know the outcome.</li>
        </ol>
      </Section>

      <Section title="Refunds">
        <ul>
          <li>Approved refunds are issued to your <strong>original payment method</strong> through Razorpay.</li>
          <li>Refunds are initiated within 2 business days of approval and usually reach your account within <strong>{BUSINESS.refundTime}</strong>, depending on your bank.</li>
          <li>For returns that aren&apos;t due to a damaged or incorrect item, the original shipping charge (if any) isn&apos;t refunded.</li>
        </ul>
      </Section>
    </InfoPage>
  );
}
