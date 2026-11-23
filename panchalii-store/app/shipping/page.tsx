import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoPage, Section } from '../../components/InfoPage';
import { BUSINESS } from '../../lib/business';
import { inr } from '../../lib/format';

export const metadata: Metadata = { title: 'Shipping & Delivery — Panchalii', description: 'Where we ship, how long delivery takes, and shipping charges.' };

export default function ShippingPage() {
  return (
    <InfoPage current="/shipping" eyebrow="Help" title="Shipping & Delivery" intro="Every saree is checked, folded by hand and packed with care before it leaves us.">
      <Section title="Where we ship">
        <p>We currently deliver to addresses across India. We don&apos;t ship internationally yet.</p>
      </Section>

      <Section title="Shipping charges">
        <ul>
          <li>Orders of <strong>{inr(BUSINESS.freeShippingAbove)}</strong> or more ship free.</li>
          <li>Orders below {inr(BUSINESS.freeShippingAbove)} have a flat shipping charge of <strong>{inr(BUSINESS.shippingFee)}</strong>.</li>
          <li>The exact charge is shown in your bag and at checkout before you pay. All prices include taxes.</li>
        </ul>
      </Section>

      <Section title="Delivery time">
        <ul>
          <li>Orders are dispatched within <strong>{BUSINESS.dispatchTime}</strong> of payment.</li>
          <li>Delivery usually takes <strong>{BUSINESS.deliveryTime}</strong> after dispatch, depending on your location. Remote areas can take a little longer.</li>
          <li>Orders placed on Sundays or public holidays are processed the next business day.</li>
        </ul>
      </Section>

      <Section title="Tracking your order">
        <p>
          You can follow every order under <Link href="/account/orders">My Orders</Link>, which shows each step from confirmed to shipped and delivered.
          Once your parcel ships, its status is updated there.
        </p>
      </Section>

      <Section title="Address changes and failed deliveries">
        <ul>
          <li>Need to change the delivery address? <Link href="/contact">Contact us</Link> before the order is dispatched and we&apos;ll update it.</li>
          <li>If a delivery can&apos;t be completed after the courier&apos;s attempts, the parcel is returned to us and we&apos;ll get in touch to arrange re-delivery or a refund.</li>
        </ul>
      </Section>

      <Section title="Receiving your parcel">
        <p>
          Please check that the package is sealed when it arrives. If it looks damaged or tampered with, note it with the courier and record a short
          unboxing video — it helps us resolve any issue quickly. See our <Link href="/returns">Returns &amp; Refunds</Link> policy for what to do next.
        </p>
      </Section>
    </InfoPage>
  );
}
