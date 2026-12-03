'use client';
import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal';

const cameraError = (err: unknown) => {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError') return 'Camera access was refused. Allow the camera for this site in the browser settings, or type the SKU instead.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device. Type the SKU instead.';
  if (name === 'NotReadableError') return 'The camera is being used by another app. Close it and try again.';
  return 'The camera could not start. Type the SKU instead.';
};

function Scanner({ onScan, onClose }: { onScan: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [error, setError] = useState(() =>
    typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia
      ? 'The camera needs a secure (https) connection. Type the SKU instead.'
      : ''
  );

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (error) return;
    let controls: { stop: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (cancelled || !videoRef.current) return;
        const reader = new BrowserMultiFormatReader();
        controls = await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, videoRef.current, (result, _err, ctrl) => {
          if (!result) return;
          ctrl.stop();
          navigator.vibrate?.(60);
          onScanRef.current(result.getText().trim());
        });
        if (cancelled) controls.stop();
      } catch (err) {
        if (!cancelled) setError(cameraError(err));
      }
    })();
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [error]);

  return (
    <Modal title="Scan a price tag" onClose={onClose}>
      {error ? (
        <p className="text-sm text-error">{error}</p>
      ) : (
        <>
          <div className="relative bg-black aspect-[4/3] overflow-hidden">
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-24 border-2 border-primary/80 pointer-events-none" aria-hidden="true" />
          </div>
          <p className="text-xs text-tertiary mt-3">Hold the barcode inside the box. A USB barcode scanner also works: click the search box and scan.</p>
        </>
      )}
    </Modal>
  );
}

/** Opens the phone or laptop camera and returns the first barcode it reads. */
export default function ScanButton({ onScan, label = 'Scan', className = '' }: { onScan: (code: string) => void; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`btn-secondary px-4 ${className}`} title="Scan a barcode with the camera">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M16 8v8" />
        </svg>
        {label}
      </button>
      {open && (
        <Scanner
          onClose={() => setOpen(false)}
          onScan={(code) => {
            setOpen(false);
            onScan(code);
          }}
        />
      )}
    </>
  );
}
