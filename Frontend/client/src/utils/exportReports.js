import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';

function pdfMoney(val) {
  return `NGN ${Math.round(Number(val || 0)).toLocaleString('en-US')}`;
}

export function exportExecutiveExcel(dashboardData, branchLabel = 'All Branches') {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary & Forecast
  const p = dashboardData.profitSummary || {};
  const o = dashboardData.overviewCounts || {};
  const f = dashboardData.forecast || {};
  const summaryRows = [
    ['StockIQ Executive Business Report', branchLabel],
    ['Generated At', new Date().toLocaleString()],
    [],
    ['Metric', 'Value'],
    ['Total Active Products', o.total_products || 0],
    ['Total Categories', o.total_categories || 0],
    ['Revenue Today', o.revenue_today || 0],
    ['Revenue This Week', o.revenue_this_week || 0],
    ['Revenue This Month', o.revenue_this_month || 0],
    ['Period Revenue', p.revenue || 0],
    ['Period Cost (COGS)', p.cost || 0],
    ['Period Net Profit', p.profit || 0],
    ['Profit Margin (%)', `${p.margin || 0}%`],
    ['Expected Sales Next Week', f.expected_sales_next_week || 0],
    ['Expected Revenue Next Month', f.expected_revenue_next_month || 0],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Executive Summary');

  // Sheet 2: Top Products
  const topProdRows = (dashboardData.charts?.topProducts || []).map((item) => ({
    Product_Code: item.product_code,
    Product_Name: item.name,
    Units_Sold: item.units_sold,
    Revenue_NGN: item.revenue,
    Cost_NGN: item.cost,
    Profit_NGN: item.profit,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(topProdRows), 'Top Products');

  // Sheet 3: Predictive Run-Out Alerts
  const alertRows = (dashboardData.predictiveAlerts || []).map((a) => ({
    Branch: a.branch_name,
    SKU: a.product_code,
    Product: a.product_name,
    Current_Stock: a.current_stock,
    Avg_Daily_Sales: a.avg_daily_sales,
    Estimated_Run_Out_Days: a.days_until_stockout ?? 'N/A',
    Suggested_Restock_Qty: a.suggested_restock_qty,
    Status: a.prediction_text,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(alertRows), 'Run-Out Predictions');

  // Sheet 4: Staff Performance
  const staffRows = (dashboardData.staffPerformance || []).map((s) => ({
    Staff_Name: s.staff_name,
    Role: s.role,
    Branch: s.branch_name || 'All',
    Transactions: s.transactions,
    Units_Sold: s.units_sold,
    Total_Sales_NGN: s.total_sales,
    Profit_Generated_NGN: s.total_profit,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(staffRows), 'Staff Performance');

  XLSX.writeFile(wb, `StockIQ-Executive-Report-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportExecutivePdf(dashboardData, branchLabel = 'All Branches') {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const p = dashboardData.profitSummary || {};
  const o = dashboardData.overviewCounts || {};
  const f = dashboardData.forecast || {};

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 92, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('StockIQ Executive Business Intelligence Report', 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Scope: ${branchLabel}   |   Generated: ${new Date().toLocaleString()}`, 40, 64);

  let y = 122;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('1. Revenue, Profit & Forecast Overview', 40, y);

  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const metrics = [
    ['Revenue Today', pdfMoney(o.revenue_today), 'Period Revenue', pdfMoney(p.revenue)],
    ['Revenue This Week', pdfMoney(o.revenue_this_week), 'Period Cost (COGS)', pdfMoney(p.cost)],
    ['Revenue This Month', pdfMoney(o.revenue_this_month), 'Net Gross Profit', pdfMoney(p.profit)],
    ['Expected Sales Next Week', pdfMoney(f.expected_sales_next_week), 'Profit Margin', `${p.margin || 0}%`],
    ['Expected Revenue Next Month', pdfMoney(f.expected_revenue_next_month), 'Active Products / Categories', `${o.total_products || 0} / ${o.total_categories || 0}`],
  ];

  for (const [k1, v1, k2, v2] of metrics) {
    doc.setFont('helvetica', 'normal');
    doc.text(`${k1}:`, 40, y);
    doc.setFont('helvetica', 'bold');
    doc.text(v1, 200, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${k2}:`, 305, y);
    doc.setFont('helvetica', 'bold');
    doc.text(v2, 460, y);
    y += 20;
  }

  y += 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('2. Top Selling Products', 40, y);
  y += 18;
  doc.setFontSize(9.5);
  doc.setFillColor(241, 245, 249);
  doc.rect(40, y - 12, pageW - 80, 22, 'F');
  doc.text('SKU', 48, y + 3);
  doc.text('Product Name', 110, y + 3);
  doc.text('Units', 330, y + 3, { align: 'right' });
  doc.text('Revenue', 440, y + 3, { align: 'right' });
  doc.text('Profit', pageW - 48, y + 3, { align: 'right' });
  y += 22;

  doc.setFont('helvetica', 'normal');
  for (const prod of (dashboardData.charts?.topProducts || []).slice(0, 7)) {
    doc.text(prod.product_code, 48, y);
    doc.text(prod.name.slice(0, 32), 110, y);
    doc.text(String(prod.units_sold), 330, y, { align: 'right' });
    doc.text(pdfMoney(prod.revenue), 440, y, { align: 'right' });
    doc.text(pdfMoney(prod.profit), pageW - 48, y, { align: 'right' });
    y += 18;
  }

  y += 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('3. Smart Restock Recommendations & Run-Out Alerts', 40, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  for (const rec of (dashboardData.recommendations || []).slice(0, 6)) {
    doc.text(`• ${rec.action_title} — ${rec.action_detail}`, 46, y);
    y += 16;
  }

  doc.save(`StockIQ-Executive-Report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportRowsToExcel(rows, sheetName, fileName) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheetName);
  XLSX.writeFile(wb, fileName);
}
