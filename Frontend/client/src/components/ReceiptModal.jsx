import { jsPDF } from 'jspdf';
import { CheckCircle2, Download, Printer, X } from 'lucide-react';
import { formatDateTime, formatNaira } from '../utils/format';
import { BarcodeSvg } from './BarcodeBadge';

function pdfMoney(val) {
  return `NGN ${Math.round(Number(val || 0)).toLocaleString('en-US')}`;
}

export function ReceiptModal({ sale, onClose, justCompleted = false }) {
  if (!sale) return null;

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    let y;

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 105, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('StockIQ Smart Retail', 42, 46);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text(sale.branch_name || 'Main Store', 42, 66);
    if (sale.branch_address) doc.text(sale.branch_address, 42, 82);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`RECEIPT #${sale.receipt_number}`, pageW - 42, 48, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(formatDateTime(sale.created_at), pageW - 42, 68, { align: 'right' });
    doc.text(`Payment: ${sale.payment_method}`, pageW - 42, 84, { align: 'right' });

    y = 135;
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(10.5);
    doc.text(`Customer: ${sale.customer_name || 'Walk-in Customer'}`, 42, y);
    if (sale.customer_phone) {
      doc.text(`Phone: ${sale.customer_phone}`, 42, y + 16);
    }
    doc.text(`Cashier: ${sale.cashier_name || 'Staff'}`, pageW - 42, y, { align: 'right' });

    y += 40;
    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(42, y, pageW - 84, 26, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Item / Code', 52, y + 17);
    doc.text('Qty', 310, y + 17, { align: 'right' });
    doc.text('Unit Price', 415, y + 17, { align: 'right' });
    doc.text('Total', pageW - 52, y + 17, { align: 'right' });

    y += 38;
    doc.setFont('helvetica', 'normal');

    for (const item of sale.items || []) {
      doc.setFont('helvetica', 'bold');
      doc.text(`${item.product_name}`, 52, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(item.product_code, 52, y + 12);

      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);
      doc.text(String(item.quantity), 310, y + 4, { align: 'right' });
      doc.text(pdfMoney(item.unit_price), 415, y + 4, { align: 'right' });
      doc.text(pdfMoney(item.line_revenue), pageW - 52, y + 4, { align: 'right' });

      y += 30;
      doc.setDrawColor(226, 232, 240);
      doc.line(42, y - 8, pageW - 42, y - 8);
    }

    y += 16;
    const summaryX = pageW - 220;
    doc.setFontSize(10.5);
    doc.text('Subtotal:', summaryX, y);
    doc.text(pdfMoney(sale.subtotal), pageW - 42, y, { align: 'right' });

    if (Number(sale.discount) > 0) {
      y += 18;
      doc.text('Discount:', summaryX, y);
      doc.text(`-${pdfMoney(sale.discount)}`, pageW - 42, y, { align: 'right' });
    }
    if (Number(sale.tax) > 0) {
      y += 18;
      doc.text('VAT / Tax:', summaryX, y);
      doc.text(pdfMoney(sale.tax), pageW - 42, y, { align: 'right' });
    }

    y += 24;
    doc.setFillColor(241, 245, 249);
    doc.rect(summaryX - 10, y - 16, 230, 30, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text('TOTAL PAID:', summaryX, y + 3);
    doc.text(pdfMoney(sale.total_revenue), pageW - 42, y + 3, { align: 'right' });

    y += 65;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text('Thank you for your business! Powered by StockIQ Business Analytics.', pageW / 2, y, {
      align: 'center',
    });

    doc.save(`StockIQ-Receipt-${sale.receipt_number}.pdf`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {justCompleted && <CheckCircle2 size={22} color="var(--success)" />}
            <div>
              <h3 className="modal-title">
                {justCompleted ? 'Sale Completed' : `Sales Receipt #${sale.receipt_number}`}
              </h3>
              <p className="card-subtitle">Receipt #{sale.receipt_number} • Stock updated automatically</p>
            </div>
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
            borderRadius: 12,
            border: '1px solid #e2e8f0',
            padding: 24,
          }}
        >
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #cbd5e1', paddingBottom: 14 }}>
            <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em' }}>
              StockIQ Smart Retail
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#334155', marginTop: 3 }}>
              {sale.branch_name}
            </div>
            {sale.branch_address && (
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{sale.branch_address}</div>
            )}
            {sale.branch_phone && (
              <div style={{ fontSize: 11.5, color: '#64748b' }}>Tel: {sale.branch_phone}</div>
            )}
          </div>

          <div className="receipt-meta-grid">
            <div>
              <span style={{ color: '#64748b' }}>Receipt No:</span>{' '}
              <strong className="mono">#{sale.receipt_number}</strong>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={{ color: '#64748b' }}>Date:</span> {formatDateTime(sale.created_at)}
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Customer:</span>{' '}
              <strong>{sale.customer_name || 'Walk-in Customer'}</strong>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={{ color: '#64748b' }}>Method:</span> <strong>{sale.payment_method}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Cashier:</span> {sale.cashier_name || 'Staff'}
            </div>
            {sale.customer_phone && (
              <div style={{ textAlign: 'right' }}>
                <span style={{ color: '#64748b' }}>Phone:</span> {sale.customer_phone}
              </div>
            )}
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12, fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: 11.5 }}>
                <th style={{ textAlign: 'left', padding: '6px 0' }}>Item</th>
                <th style={{ textAlign: 'right', padding: '6px 4px' }}>Qty</th>
                <th style={{ textAlign: 'right', padding: '6px 4px' }}>Price</th>
                <th style={{ textAlign: 'right', padding: '6px 0' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {(sale.items || []).map((item, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px 0' }}>
                    <div style={{ fontWeight: 600 }}>{item.product_name}</div>
                    <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                      {item.product_code}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 4px' }}>{item.quantity}</td>
                  <td style={{ textAlign: 'right', padding: '8px 4px' }}>
                    {formatNaira(item.unit_price)}
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 0', fontWeight: 600 }}>
                    {formatNaira(item.line_revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px dashed #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 13,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
              <span>Subtotal</span>
              <span>{formatNaira(sale.subtotal)}</span>
            </div>
            {Number(sale.discount) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#059669' }}>
                <span>Discount</span>
                <span>-{formatNaira(sale.discount)}</span>
              </div>
            )}
            {Number(sale.tax) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                <span>VAT / Tax</span>
                <span>{formatNaira(sale.tax)}</span>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 17,
                fontWeight: 800,
                paddingTop: 6,
                borderTop: '1px solid #e2e8f0',
              }}
            >
              <span>Total Paid</span>
              <span>{formatNaira(sale.total_revenue)}</span>
            </div>
          </div>

          <div style={{ marginTop: 18, textAlign: 'center' }}>
            <BarcodeSvg value={`RCP-${sale.receipt_number}`} height={36} width={1.5} fontSize={11} />
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>
              Thank you for shopping with us!
            </div>
          </div>
        </div>

        <div
          className="no-print"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginTop: 18,
            flexWrap: 'wrap',
          }}
        >
          <span className="badge badge-success">
            Sale Profit: {formatNaira(sale.total_profit)} ({sale.profit_margin}% margin)
          </span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={16} />
              Print Receipt
            </button>
            <button className="btn btn-primary" onClick={handleDownloadPdf}>
              <Download size={16} />
              Download PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
