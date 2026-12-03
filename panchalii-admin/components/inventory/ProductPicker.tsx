'use client';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet } from '../../lib/api';
import { errorMessage, inr, type Paginated, type StockRow } from '../../lib/inventory';
import ScanButton from './ScanButton';

const search = (q: string, limit = 8) =>
  apiGet<Paginated<StockRow>>(`/admin/inventory/products?search=${encodeURIComponent(q)}&limit=${limit}&sort=name`).then((r) => r.data);

/**
 * Find a saree by name or SKU. A USB barcode scanner types the SKU and presses Enter, which picks
 * the saree straight away; the Scan button does the same with the camera.
 * Scans can arrive faster than they're looked up, so the box empties on Enter and the lookups
 * run one at a time, in order.
 */
export default function ProductPicker({
  onPick,
  placeholder = 'Search by name or SKU, or scan a tag',
  autoFocus = false,
  scan = true,
}: {
  onPick: (product: StockRow) => void;
  placeholder?: string;
  autoFocus?: boolean;
  scan?: boolean;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const lookups = useRef(Promise.resolve());
  const pending = useRef(0);
  // Closing on blur waits a moment so a click on an option still lands; coming back cancels it.
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelClose = () => clearTimeout(blurTimer.current);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);

  // Next keeps a page you leave, hidden: don't come back to an open list…
  useLayoutEffect(
    () => () => {
      clearTimeout(blurTimer.current);
      setOpen(false);
    },
    []
  );

  // …and the box takes the cursor again, so a scanner can carry on where it left off.
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['inventory', 'picker', q],
    queryFn: () => search(q),
    enabled: q.length > 0,
    staleTime: 10_000,
  });

  const clear = () => {
    setText('');
    setQ('');
    setOpen(false);
    setActive(-1);
  };

  // Passes the saree on without touching the box: the next code may already be going into it.
  const found = (p: StockRow) => {
    onPick(p);
    inputRef.current?.focus();
  };

  const choose = (p: StockRow) => {
    clear();
    found(p);
  };

  // Exact SKU first (what a scanner sends); otherwise a single name match.
  const lookUp = async (value: string) => {
    try {
      const res = await apiGet<{ data: StockRow }>(`/admin/inventory/lookup?code=${encodeURIComponent(value)}`).catch(() => null);
      if (res) return found(res.data);
      const matches = await search(value, 2);
      if (matches.length === 1) return found(matches[0]);
      if (matches.length > 1) {
        // Part of a name that several sarees share: show them, unless more scans are waiting.
        if (pending.current === 1) {
          setText((t) => t || value);
          setOpen(true);
        }
        return;
      }
      toast.error(`No saree matches “${value}”`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const findByCode = (code: string) => {
    const value = code.trim();
    if (!value) return;
    clear();
    pending.current += 1;
    setBusy(true);
    lookups.current = lookups.current
      .then(() => lookUp(value))
      .catch(() => {}) // one failed scan mustn't stop the ones behind it
      .then(() => {
        pending.current -= 1;
        if (!pending.current) setBusy(false);
      });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && active >= 0 && results[active]) choose(results[active]);
      else findByCode(e.currentTarget.value);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const showList = open && q.length > 0;

  return (
    <div className="flex gap-2">
      <div className="relative flex-1 min-w-0">
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => {
            cancelClose();
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            cancelClose();
            if (text) setOpen(true);
          }}
          onBlur={() => {
            blurTimer.current = setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className="input"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label="Find a saree"
          autoComplete="off"
          spellCheck={false}
        />
        {(busy || isFetching) && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-tertiary">…</span>}
        {showList && (
          <ul id={listId} role="listbox" className="absolute z-30 left-0 right-0 mt-1 max-h-80 overflow-y-auto bg-card border border-border shadow-2xl">
            {results.map((p, i) => (
              <li
                key={p._id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(p)}
                onMouseEnter={() => setActive(i)}
                className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${i === active ? 'bg-primary/10' : 'hover:bg-white/[0.03]'}`}
              >
                <div className="w-8 h-10 bg-muted shrink-0 relative overflow-hidden">
                  {p.image && <Image src={p.image} alt="" fill sizes="32px" className="object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-secondary truncate">{p.name}</p>
                  <p className="text-xs text-tertiary">{p.sku || 'No SKU'} · {inr(p.price)}{!p.isActive && ' · draft'}</p>
                </div>
                <span className="text-xs text-tertiary tabular-nums whitespace-nowrap">{p.stockSet ? `${p.stock} in stock` : 'not entered'}</span>
              </li>
            ))}
            {!results.length && !isFetching && <li className="px-3 py-3 text-sm text-tertiary">No saree matches “{q}”</li>}
          </ul>
        )}
      </div>
      {scan && <ScanButton onScan={findByCode} />}
    </div>
  );
}
