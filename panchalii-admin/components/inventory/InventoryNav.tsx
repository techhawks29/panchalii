'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/inventory', label: 'Stock' },
  { href: '/inventory/purchases', label: 'Purchases' },
  { href: '/inventory/suppliers', label: 'Suppliers' },
  { href: '/inventory/counts', label: 'Stock counts' },
  { href: '/inventory/reports', label: 'Reports' },
  { href: '/inventory/import', label: 'Import' },
  { href: '/inventory/labels', label: 'Price tags' },
];

/** Page title, actions and the tabs shared by every inventory page. */
export default function InventoryHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="mb-6 no-print">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div className="min-w-0">
          <p className="eyebrow mb-2">Inventory</p>
          <h1 className="font-display text-4xl text-secondary">{title}</h1>
          {subtitle && <p className="text-sm text-tertiary mt-1">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b border-border -mx-1 px-1" aria-label="Inventory sections">
        {TABS.map((t) => {
          const active = t.href === '/inventory' ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? 'page' : undefined}
              className={`whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] border-b-2 -mb-px transition-colors ${
                active ? 'border-primary text-primary' : 'border-transparent text-tertiary hover:text-secondary'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
