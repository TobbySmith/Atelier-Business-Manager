import { jsPDF } from 'jspdf';
import { DateFormatOption, IncomeStatementData } from '../types/business';
import { EXPENSE_CATEGORIES, formatCurrency, formatPercent } from './calculations';

export interface IncomeStatementPdfOptions {
  logoDataUrl?: string | null;
  dateFormat?: DateFormatOption;
}

function sanitizePdfFilename(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return `${cleaned || 'Atelier-Income-Statement'}.pdf`;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,/i.exec(dataUrl);
  if (!match) return null;
  const raw = match[1].toUpperCase();
  if (raw === 'JPG') return 'JPEG';
  if (raw === 'PNG' || raw === 'JPEG' || raw === 'WEBP') return raw;
  return null;
}

export function buildIncomeStatementPdf(
  statement: IncomeStatementData,
  businessName: string,
  currency: string,
  opts?: IncomeStatementPdfOptions
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const rightX = pageWidth - marginX;

  // Solid white background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // Header band (#090909) with gold bottom accent (#D4AF37)
  const headerHeight = 32;
  doc.setFillColor(9, 9, 9);
  doc.rect(0, 0, pageWidth, headerHeight, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, headerHeight, pageWidth, 1.4, 'F');

  let titleX = marginX;
  const logoDataUrl = opts?.logoDataUrl;
  if (logoDataUrl) {
    const imgFormat = detectImageFormat(logoDataUrl);
    if (imgFormat) {
      try {
        doc.setDrawColor(212, 175, 55);
        doc.setLineWidth(0.4);
        doc.roundedRect(marginX, 7, 18, 18, 2, 2, 'S');
        doc.addImage(logoDataUrl, imgFormat, marginX + 1, 8, 16, 16, undefined, 'FAST');
        titleX = marginX + 22;
      } catch {
        // Ignore unsupported image data and keep clean text header
      }
    }
  }

  // Header left text
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(businessName || 'Business', titleX, 15.5, { maxWidth: 105 });

  doc.setTextColor(210, 210, 210);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Statement of Profit or Loss (Income Statement)', titleX, 22);

  // Header right metadata
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('REPORTING PERIOD', rightX, 11.5, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(statement.periodLabel, rightX, 18, { align: 'right' });

  doc.setTextColor(190, 190, 190);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Currency: ${currency}`, rightX, 24, { align: 'right' });

  let y = 46;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 22) {
      doc.addPage();
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageWidth, pageHeight, 'F');
      y = 20;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(14);
    doc.setTextColor(9, 9, 9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(title, marginX, y);
    y += 2.2;
    doc.setDrawColor(9, 9, 9);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, rightX, y);
    y += 6.2;
  };

  const drawLineRow = (
    label: string,
    value: string,
    options?: { bold?: boolean; borderTop?: boolean; muted?: boolean }
  ) => {
    ensureSpace(9);
    if (options?.borderTop) {
      doc.setDrawColor(180, 180, 180);
      doc.setLineWidth(0.25);
      doc.line(marginX, y - 3.6, rightX, y - 3.6);
      y += 1.4;
    }
    doc.setTextColor(options?.muted ? 75 : 20, options?.muted ? 75 : 20, options?.muted ? 75 : 20);
    doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
    doc.setFontSize(9.8);
    doc.text(label, marginX, y);

    doc.setTextColor(9, 9, 9);
    doc.setFont('courier', options?.bold ? 'bold' : 'normal');
    doc.setFontSize(9.8);
    doc.text(value, rightX, y, { align: 'right' });
    y += 6.8;
  };

  // 1. REVENUE
  drawSectionHeader('REVENUE');
  drawLineRow(
    `Total Sales (${statement.salesCount} transactions)`,
    formatCurrency(statement.totalSales, currency),
    { bold: true }
  );
  y += 5;

  // 2. COST OF SALES
  drawSectionHeader('COST OF SALES');
  drawLineRow(
    'Opening Inventory (Start of Month)',
    formatCurrency(statement.openingInventory, currency),
    { muted: true }
  );
  drawLineRow(
    `Add: Inventory Purchases (${statement.purchasesCount} orders)`,
    formatCurrency(statement.purchases, currency),
    { muted: true }
  );
  if (Math.round(statement.stockAdjustments) !== 0) {
    drawLineRow(
      'Direct Stock Additions / Adjustments',
      formatCurrency(statement.stockAdjustments, currency),
      { muted: true }
    );
  }
  drawLineRow(
    'Less: Closing Inventory (Unsold Inventory Asset)',
    `(${formatCurrency(statement.closingInventory, currency)})`,
    { muted: true }
  );
  drawLineRow(
    'Cost of Goods Sold (COGS)',
    formatCurrency(statement.costOfGoodsSold, currency),
    { bold: true, borderTop: true }
  );
  y += 4;

  // 3. GROSS PROFIT highlight box
  ensureSpace(16);
  doc.setFillColor(250, 245, 224);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.5);
  doc.roundedRect(marginX, y, contentWidth, 13, 2, 2, 'FD');

  doc.setTextColor(9, 9, 9);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.text('GROSS PROFIT (Sales - COGS)', marginX + 5, y + 8);

  if (statement.grossProfit > 0) {
    doc.setTextColor(154, 120, 18); // readable dark gold on white/cream paper
  } else {
    doc.setTextColor(9, 9, 9);
  }
  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(formatCurrency(statement.grossProfit, currency), rightX - 5, y + 8, { align: 'right' });
  y += 21;

  // 4. OPERATING EXPENSES
  drawSectionHeader('OPERATING EXPENSES');
  for (const cat of EXPENSE_CATEGORIES) {
    drawLineRow(cat, formatCurrency(statement.expensesByCategory[cat] || 0, currency), {
      muted: true,
    });
  }
  drawLineRow(
    `Total Operating Expenses (${statement.expensesCount} entries)`,
    formatCurrency(statement.totalOperatingExpenses, currency),
    { bold: true, borderTop: true }
  );
  y += 4;

  // 5. NET PROFIT dark highlight bar
  ensureSpace(22);
  doc.setFillColor(9, 9, 9);
  doc.roundedRect(marginX, y, contentWidth, 17, 2.5, 2.5, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('NET PROFIT', marginX + 6, y + 7);

  doc.setTextColor(200, 200, 200);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Gross Profit - Operating Expenses', marginX + 6, y + 12.2);

  if (statement.netProfit >= 0) {
    doc.setTextColor(212, 175, 55);
  } else {
    doc.setTextColor(255, 255, 255);
  }
  doc.setFont('courier', 'bold');
  doc.setFontSize(13.5);
  doc.text(formatCurrency(statement.netProfit, currency), rightX - 6, y + 10.5, { align: 'right' });
  y += 26;

  // 6. PROFITABILITY RATIOS
  drawSectionHeader('PROFITABILITY RATIOS');
  ensureSpace(16);
  const gap = 6;
  const cardW = (contentWidth - gap) / 2;

  // Gross margin card
  doc.setDrawColor(215, 215, 215);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, cardW, 13, 2, 2, 'S');
  doc.setTextColor(55, 55, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Gross Profit Margin', marginX + 4.5, y + 8);
  doc.setTextColor(154, 120, 18);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.text(formatPercent(statement.grossProfitMargin), marginX + cardW - 4.5, y + 8, {
    align: 'right',
  });

  // Net margin card
  const rightCardX = marginX + cardW + gap;
  doc.setDrawColor(215, 215, 215);
  doc.roundedRect(rightCardX, y, cardW, 13, 2, 2, 'S');
  doc.setTextColor(55, 55, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Net Profit Margin', rightCardX + 4.5, y + 8);
  doc.setTextColor(9, 9, 9);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.text(formatPercent(statement.netProfitMargin), rightCardX + cardW - 4.5, y + 8, {
    align: 'right',
  });

  // Footer at bottom of page
  const footerY = pageHeight - 13;
  doc.setDrawColor(215, 215, 215);
  doc.setLineWidth(0.25);
  doc.line(marginX, footerY - 5, rightX, footerY - 5);

  doc.setTextColor(110, 110, 110);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Prepared by ${businessName} · Weighted Average Cost Accounting`,
    marginX,
    footerY
  );
  doc.setFont('courier', 'normal');
  const generatedStr = new Date().toISOString().slice(0, 10);
  doc.text(`Generated ${generatedStr}`, rightX, footerY, { align: 'right' });

  return doc;
}

export function exportIncomeStatementPdf(
  statement: IncomeStatementData,
  businessName: string,
  currency: string,
  opts?: IncomeStatementPdfOptions
): string {
  const doc = buildIncomeStatementPdf(statement, businessName, currency, opts);
  const filename = sanitizePdfFilename(
    `${businessName}-Income-Statement-${statement.periodLabel}`
  );
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
    URL.revokeObjectURL(url);
  }, 60_000);

  return filename;
}
