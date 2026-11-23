import Link from 'next/link';
import type { ReactNode } from 'react';
import { BUSINESS, isPlaceholder } from '../lib/business';
import { DiamondRule } from './ui';

export const INFO_PAGES = [
  { href: '/our-story', label: 'Our Story' },
  { href: '/shipping', label: 'Shipping & Delivery' },
  { href: '/returns', label: 'Returns & Refunds' },
  { href: '/contact', label: 'Contact Us' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Service' },
];

export function InfoPage({ eyebrow, title, intro, current, children, showUpdated = true }: {
  eyebrow: string; title: string; intro?: ReactNode; current: string; children: ReactNode; showUpdated?: boolean;
}) {
  return (
    <div className="max-w-6xl mx-auto px-5 md:px-6 py-12 md:py-16">
      <header className="text-center max-w-2xl mx-auto mb-12">
        <p className="label-eyebrow">{eyebrow}</p>
        <h1 className="font-display font-light text-cream text-4xl md:text-6xl mt-3">{title}</h1>
        <DiamondRule className="mt-5" />
        {intro && <p className="text-cream-muted leading-relaxed mt-6">{intro}</p>}
      </header>

      <div className="grid lg:grid-cols-[220px_1fr] gap-10 lg:gap-14">
        <nav aria-label="Help pages" className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <ul className="flex lg:flex-col gap-x-5 gap-y-1 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 border-b lg:border-b-0 lg:border-l border-[rgba(201,169,110,0.2)]">
            {INFO_PAGES.map((p) => (
              <li key={p.href} className="shrink-0">
                <Link
                  href={p.href}
                  aria-current={p.href === current ? 'page' : undefined}
                  className={`block py-2 lg:pl-5 lg:-ml-px lg:border-l text-[11px] uppercase tracking-[0.18em] whitespace-nowrap transition-colors ${
                    p.href === current ? 'text-gold lg:border-gold' : 'text-cream-muted/70 lg:border-transparent hover:text-cream'
                  }`}
                >
                  {p.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <article className="info-prose min-w-0">
          {children}
          {showUpdated && <p className="text-xs text-cream-muted/50 mt-12 pt-6 border-t border-[rgba(201,169,110,0.15)]">Last updated {BUSINESS.policiesUpdated}</p>}
        </article>
      </div>
    </div>
  );
}

// Highlights unfilled business details so they can't go live unnoticed.
export function Fact({ value }: { value: string }) {
  if (!isPlaceholder(value)) return <>{value}</>;
  return <mark className="bg-gold/15 text-gold px-1 rounded-sm" title="Placeholder — set in lib/business.ts">{value}</mark>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="font-display text-cream text-2xl md:text-3xl mb-4">{title}</h2>
      <div className="space-y-4 text-cream-muted leading-relaxed text-[15px]">{children}</div>
    </section>
  );
}
