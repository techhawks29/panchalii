'use client';
import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export interface LabelData {
  sku: string;
  name: string;
  price: number;
  mrp?: number;
}

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/**
 * One price tag: brand, saree name, the SKU as a Code 128 barcode (what USB and camera scanners
 * read), and the price. Black on white, sized by its container (50×25 mm thermal or an A4 cell).
 */
export default function BarcodeLabel({ label }: { label: LabelData }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !label.sku) return;
    try {
      JsBarcode(svg, label.sku, {
        format: 'CODE128',
        displayValue: true,
        font: 'monospace',
        fontSize: 12,
        textMargin: 1,
        height: 40,
        width: 2,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
      // Let CSS size it; the viewBox keeps the bars in proportion.
      svg.removeAttribute('width');
      svg.removeAttribute('height');
    } catch {
      svg.innerHTML = '';
    }
  }, [label.sku]);

  const showMrp = !!label.mrp && label.mrp > label.price;

  return (
    <div className="barcode-label flex flex-col justify-between bg-white text-black overflow-hidden" style={{ padding: '1.2mm 2mm', fontFamily: 'Arial, Helvetica, sans-serif' }}>
      <div className="flex items-baseline justify-between gap-2" style={{ lineHeight: 1.1 }}>
        <span style={{ fontSize: '2.3mm', fontWeight: 700, letterSpacing: '0.12em' }}>PANCHALII</span>
        <span style={{ fontSize: '2.1mm' }} className="truncate">{label.name}</span>
      </div>
      {label.sku ? (
        <svg ref={svgRef} role="img" aria-label={`Barcode ${label.sku}`} style={{ width: '100%', height: '12.5mm', display: 'block' }} />
      ) : (
        <p style={{ fontSize: '2.4mm' }} className="text-center">No SKU</p>
      )}
      <div className="flex items-baseline justify-end gap-2" style={{ lineHeight: 1 }}>
        {showMrp && <span style={{ fontSize: '2.4mm', textDecoration: 'line-through' }}>MRP {rupees(label.mrp!)}</span>}
        <span style={{ fontSize: '3.6mm', fontWeight: 700 }}>{rupees(label.price)}</span>
      </div>
    </div>
  );
}
