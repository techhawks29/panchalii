import type { Metadata } from 'next';
import Link from 'next/link';
import { Fact, InfoPage, Section } from '../../components/InfoPage';
import { BUSINESS } from '../../lib/business';

export const metadata: Metadata = { title: 'Contact Us — Panchalii', description: 'Get in touch with Panchalii for orders, returns and anything else.' };

export default function ContactPage() {
  const tel = BUSINESS.phone.replace(/[^\d+]/g, '');
  return (
    <InfoPage current="/contact" eyebrow="We're here to help" title="Contact Us" showUpdated={false}
      intro="Questions about a saree, an order, or a return? Write to us and a real person will reply — usually within one business day.">
      <div className="grid sm:grid-cols-2 gap-4 mb-12">
        <ContactCard label="Email" value={<a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>} />
        <ContactCard label="Phone" value={tel.length > 6 ? <a href={`tel:${tel}`}><Fact value={BUSINESS.phone} /></a> : <Fact value={BUSINESS.phone} />} />
        {BUSINESS.whatsapp && <ContactCard label="WhatsApp" value={<a href={`https://wa.me/${BUSINESS.whatsapp}`} target="_blank" rel="noopener noreferrer">Chat with us</a>} />}
        <ContactCard label="Hours" value={BUSINESS.hours} />
      </div>

      <Section title="About an order?">
        <p>
          Please include your <strong>order number</strong> (it starts with PCH-). You&apos;ll find it in your confirmation and under{' '}
          <Link href="/account/orders">My Orders</Link>, where you can also follow your delivery.
        </p>
      </Section>

      <Section title="Business details">
        <ul>
          <li><strong>Business name:</strong> <Fact value={BUSINESS.legalName} /></li>
          <li><strong>Registered address:</strong> <Fact value={BUSINESS.address} /></li>
          {BUSINESS.gstin && <li><strong>GSTIN:</strong> {BUSINESS.gstin}</li>}
        </ul>
      </Section>

      <Section title="Grievance officer">
        <p>
          In line with the Consumer Protection (E-Commerce) Rules, 2020, complaints can be addressed to our grievance officer, who will acknowledge them
          within 48 hours and work to resolve them within one month.
        </p>
        <ul>
          <li><strong>Name:</strong> <Fact value={BUSINESS.grievanceOfficer} /></li>
          <li><strong>Email:</strong> <a href={`mailto:${BUSINESS.email}?subject=Grievance`}>{BUSINESS.email}</a></li>
          <li><strong>Address:</strong> <Fact value={BUSINESS.address} /></li>
        </ul>
      </Section>
    </InfoPage>
  );
}

function ContactCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-[#0F1A0F] border border-[rgba(201,169,110,0.2)] p-6">
      <p className="text-[10px] uppercase tracking-[0.25em] text-gold">{label}</p>
      <p className="font-display text-cream text-xl mt-2 break-words">{value}</p>
    </div>
  );
}
