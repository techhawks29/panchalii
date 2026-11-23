import type { Metadata } from 'next';
import Link from 'next/link';
import { Fact, InfoPage, Section } from '../../components/InfoPage';
import { BUSINESS } from '../../lib/business';

export const metadata: Metadata = { title: 'Privacy Policy — Panchalii', description: 'What personal data Panchalii collects, why, and your choices.' };

export default function PrivacyPage() {
  return (
    <InfoPage current="/privacy" eyebrow="Legal" title="Privacy Policy"
      intro={<>This policy explains how <Fact value={BUSINESS.legalName} /> (&ldquo;Panchalii&rdquo;, &ldquo;we&rdquo;) collects and uses your personal data when you use {BUSINESS.website} and the Panchalii app.</>}>
      <Section title="What we collect">
        <ul>
          <li><strong>Account details:</strong> your name, email address, phone number and password (stored only in encrypted, hashed form).</li>
          <li><strong>Delivery details:</strong> the addresses you save or use at checkout.</li>
          <li><strong>Orders:</strong> what you buy, order amounts, delivery status, and any reviews you write.</li>
          <li><strong>Payments:</strong> payments are processed by Razorpay. We receive a payment reference and status, but <strong>never</strong> your full card number, CVV, UPI PIN or bank login.</li>
          <li><strong>Usage:</strong> your bag and wishlist, and basic technical information (such as browser type) needed to keep the site working and secure.</li>
        </ul>
      </Section>

      <Section title="Why we use it">
        <ul>
          <li>To create and secure your account, process and deliver orders, and handle returns and refunds.</li>
          <li>To send essential messages — verification codes, password resets, order confirmations and delivery updates.</li>
          <li>To answer your questions and resolve complaints.</li>
          <li>To prevent fraud and meet our legal, tax and accounting obligations.</li>
        </ul>
        <p>We only send marketing messages if you&apos;ve chosen to receive them, and you can opt out at any time.</p>
      </Section>

      <Section title="Who we share it with">
        <p>We don&apos;t sell your personal data. We share only what&apos;s needed with service providers who help us run the store:</p>
        <ul>
          <li>Razorpay (payments), courier partners (delivery), and our email provider (verification codes and order emails).</li>
          <li>Our hosting, database and image-storage providers, which store data on our behalf.</li>
          <li>Government or law-enforcement authorities, where the law requires it.</li>
        </ul>
      </Section>

      <Section title="Cookies and local storage">
        <p>
          We use your browser&apos;s storage to keep you signed in and to remember your bag. These are essential for the site to work. We don&apos;t use
          third-party advertising cookies.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          We keep your account data while your account is active. Order and payment records are kept for as long as tax and accounting laws require
          (generally up to 8 years). You can ask us to delete your account at any time.
        </p>
      </Section>

      <Section title="Your rights">
        <p>Under India&apos;s Digital Personal Data Protection Act, 2023, you can:</p>
        <ul>
          <li>Ask for a summary of the personal data we hold about you.</li>
          <li>Correct or update it — most details can be changed in <Link href="/account/profile">your account</Link>.</li>
          <li>Ask us to delete your data, subject to records we must keep by law.</li>
          <li>Withdraw consent for optional uses such as marketing.</li>
        </ul>
        <p>To make a request, email <a href={`mailto:${BUSINESS.email}?subject=Privacy request`}>{BUSINESS.email}</a>.</p>
      </Section>

      <Section title="Security">
        <p>
          Your data is sent over encrypted connections (HTTPS), passwords are hashed, and access to customer data is limited to people who need it to
          serve you. No system is perfectly secure, but we work to protect your information and will notify you as required if a breach affects you.
        </p>
      </Section>

      <Section title="Contact and grievances">
        <p>
          Questions or complaints about privacy can be sent to our grievance officer, <Fact value={BUSINESS.grievanceOfficer} />, at{' '}
          <a href={`mailto:${BUSINESS.email}?subject=Privacy`}>{BUSINESS.email}</a> or <Fact value={BUSINESS.address} />.
        </p>
        <p>We may update this policy from time to time; the date below shows when it last changed.</p>
      </Section>
    </InfoPage>
  );
}
