import type { Metadata } from 'next';
import Link from 'next/link';
import { Fact, InfoPage, Section } from '../../components/InfoPage';
import { BUSINESS } from '../../lib/business';

export const metadata: Metadata = { title: 'Terms of Service — Panchalii', description: 'The terms that apply when you shop with Panchalii.' };

export default function TermsPage() {
  return (
    <InfoPage current="/terms" eyebrow="Legal" title="Terms of Service"
      intro={<>These terms apply when you browse or buy from {BUSINESS.website} or the Panchalii app, operated by <Fact value={BUSINESS.legalName} />, <Fact value={BUSINESS.address} />. By placing an order you agree to them.</>}>
      <Section title="Your account">
        <ul>
          <li>You need to be at least 18, or use the store with a parent or guardian&apos;s involvement.</li>
          <li>Please keep your details accurate and your password private. You&apos;re responsible for orders placed from your account.</li>
          <li>We may suspend accounts used for fraud or abuse of the store.</li>
        </ul>
      </Section>

      <Section title="Products and colours">
        <p>
          Our sarees are handwoven and hand-finished, so each piece can differ slightly from its photographs. Colours may also look different depending on
          your screen. These natural variations are part of handcrafted work and aren&apos;t defects.
        </p>
      </Section>

      <Section title="Prices and payment">
        <ul>
          <li>All prices are in Indian Rupees (₹) and include applicable taxes. Shipping charges, if any, are shown before you pay.</li>
          <li>Payments are processed securely by Razorpay. Your order is confirmed once payment succeeds.</li>
          <li>If a price is clearly listed in error, we may cancel the order and refund you in full.</li>
        </ul>
      </Section>

      <Section title="Orders, cancellations and returns">
        <p>
          An order is a request to buy; it&apos;s accepted when we confirm it. We may cancel an order if an item is unavailable, a payment can&apos;t be
          verified, or we suspect fraud — you&apos;ll be refunded in full. Cancellations, returns and refunds are covered by our{' '}
          <Link href="/returns">Returns &amp; Refunds</Link> policy, and delivery by our <Link href="/shipping">Shipping &amp; Delivery</Link> policy.
        </p>
      </Section>

      <Section title="Reviews">
        <p>
          Reviews should be honest and about the product. We moderate reviews and may decline those that are abusive, off-topic, contain personal data, or
          promote other businesses.
        </p>
      </Section>

      <Section title="Intellectual property">
        <p>The Panchalii name, logo, photographs and content on this site belong to us and may not be copied or used without our written permission.</p>
      </Section>

      <Section title="Limitation of liability">
        <p>
          To the extent the law allows, our liability for any order is limited to the amount you paid for it. Nothing in these terms limits your rights
          as a consumer under Indian law.
        </p>
      </Section>

      <Section title="Governing law">
        <p>
          These terms are governed by the laws of India. Disputes are subject to the courts of <Fact value={BUSINESS.jurisdiction} />. Before going to
          court, please contact our grievance officer through the <Link href="/contact">Contact</Link> page so we can try to resolve it.
        </p>
        <p>We may update these terms; the version in force when you place an order applies to that order.</p>
      </Section>
    </InfoPage>
  );
}
