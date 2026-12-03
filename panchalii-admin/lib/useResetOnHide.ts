'use client';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/**
 * Next keeps the last few pages mounted but hidden (cacheComponents), so a form that has been saved
 * would still be filled in when you come back to it, one press away from saving it twice.
 *
 * Give the form `version` as its key and call `startOver` once its work is saved or cancelled: it
 * starts again as soon as it's out of sight, so it never flashes empty first. A form that hasn't
 * been saved or cancelled keeps what you typed.
 */
export function useResetOnHide() {
  const [version, setVersion] = useState(0);
  const shown = useRef(true);
  const due = useRef(false);

  // Effects are cleaned up when the page is hidden and run again when it's shown.
  useLayoutEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      if (!due.current) return;
      due.current = false;
      setVersion((v) => v + 1);
    };
  }, []);

  const startOver = useCallback(() => {
    if (shown.current) due.current = true;
    else setVersion((v) => v + 1); // a save that finished after you'd already left
  }, []);

  return [version, startOver] as const;
}
