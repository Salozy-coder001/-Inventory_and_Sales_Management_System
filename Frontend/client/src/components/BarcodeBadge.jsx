import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, X } from 'lucide-react';
import { formatNaira } from '../utils/format';

export function BarcodeSvg({ value, height = 38, width = 1.4, displayValue = true, fontSize = 11 }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, String(value), {
        format: 'CODE128',
        width,
        height,
        displayValue,
        fontSize,
        margin: 4,
        background: '#ffffff',
        lineColor: '#0f172a',
      });
    } catch (err) {
      console.error('Barcode generation failed:', err);
    }
  }, [value, height, width, displayValue, fontSize]);

  return (
    <div className="barcode-svg-wrap">
      <svg ref={svgRef} />
    </div>
  );
}

export function QrCodeCanvas({ value, size = 110 }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    if (!value) return;
    const lookupUrl = `${window.location.origin}/lookup?code=${encodeURIComponent(String(value))}`;
    QRCode.toDataURL(lookupUrl, { width: size, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
      .then(setDataUrl)
      .catch((err) => console.error('QR generation failed:', err));
  }, [value, size]);

  if (!dataUrl) return null;
  return (
    <img
      src={dataUrl}
      alt={`QR ${value}`}
      width={size}
      height={size}
      style={{
        borderRadius: 8,
        border: '1px solid #e2e8f0',
        background: '#ffffff',
        padding: 4,
      }}
    />
  );
}

export function BarcodeLabelModal({ product, onClose }) {
  if (!product) return null;

  const handleDownloadSvg = () => {
    const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(tempSvg, String(product.barcode || product.product_code), {
      format: 'CODE128',
      width: 2,
      height: 70,
      displayValue: true,
      fontSize: 15,
      margin: 12,
      background: '#ffffff',
      lineColor: '#0f172a',
    });
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(tempSvg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `barcode-${product.product_code}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header no-print">
          <div>
            <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <QrCode size={18} color="var(--accent)" />
              Product Barcode & QR Label
            </h3>
            <p className="card-subtitle">Auto-generated Code128 Barcode + QR Product Lookup tag</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div
          className="printable-area"
          style={{
            background: '#ffffff',
            color: '#0f172a',
            border: '1px dashed #cbd5e1',
            borderRadius: 12,
            padding: 24,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', letterSpacing: '0.06em' }}>
            STOCKIQ SMART RETAIL LABEL
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6 }}>{product.name}</div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 16,
              marginTop: 6,
              marginBottom: 16,
              fontSize: 13,
              color: '#334155',
            }}
          >
            <span>
              SKU / ID: <strong className="mono">{product.product_code}</strong>
            </span>
            <span>
              Price: <strong>{formatNaira(product.selling_price)}</strong>
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
              flexWrap: 'wrap',
            }}
          >
            <BarcodeSvg
              value={product.barcode || product.product_code}
              height={64}
              width={1.9}
              fontSize={13}
            />
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <QrCodeCanvas value={product.product_code} size={96} />
              <span style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600 }}>QR Product Lookup</span>
            </div>
          </div>

          <div style={{ marginTop: 12, fontSize: 11.5, color: '#10b981', fontWeight: 700 }}>
            Barcode & QR Generated Automatically • Ready to Scan
          </div>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 10, marginTop: 18, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={handleDownloadSvg}>
            <Download size={16} />
            Download Barcode SVG
          </button>
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} />
            Print Label
          </button>
        </div>
      </div>
    </div>
  );
}
