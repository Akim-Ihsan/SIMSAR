import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 42,
  width = 1.5,
  fontSize = 11,
  displayValue = true,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        lineColor: '#111827',
        background: '#ffffff',
        width,
        height,
        displayValue,
        font: 'JetBrains Mono, monospace',
        fontSize,
        margin: 2,
        textMargin: 3,
      });
    } catch {
      // ignore invalid characters
    }
  }, [value, height, width, fontSize, displayValue]);

  return <svg ref={svgRef} className={className} role="img" aria-label={`Barcode ${value}`} />;
}
