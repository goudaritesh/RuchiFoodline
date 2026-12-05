import { Global, Injectable, Module } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';

export interface InvoiceLineItem {
  sku: string;
  name: string;
  unitLabel?: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  lineTotal: number;
}

export interface InvoicePdfInput {
  channel: 'RETAIL' | 'B2B_DISTRIBUTOR';
  invoiceNumber: string;
  orderNumber: string;
  issuedAt: Date;
  status: string;
  paymentStatus: string;
  trackingNumber?: string | null;
  dispatchHub?: string | null;
  billedToName: string;
  billedToLines: string[];
  shipToLines?: string[];
  items: InvoiceLineItem[];
  subtotal: number;
  discountAmount?: number;
  deliveryCharge?: number;
  taxAmount: number;
  totalAmount: number;
  notes?: string | null;
}

function amountToWords(num: number): string {
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const whole = Math.floor(Math.max(0, num));
  if (whole === 0) return 'INR Zero Only';

  const parts: string[] = [];
  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const hundred = Math.floor((whole % 1000) / 100);
  const rem = whole % 100;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ones[hundred]} Hundred`);
  if (rem) parts.push(twoDigits(rem));

  return `INR ${parts.join(' ').trim()} Only`;
}

@Injectable()
export class InvoicePdfService {
  private readonly logoPath: string | null;

  constructor() {
    const candidates = [
      path.resolve(process.cwd(), 'assets/ruchi-logo.png'),
      path.resolve(process.cwd(), 'backend/nestjs-api/assets/ruchi-logo.png'),
      path.resolve(__dirname, '../../../assets/ruchi-logo.png'),
      path.resolve(__dirname, '../../../../assets/ruchi-logo.png'),
    ];
    this.logoPath = candidates.find((p) => fs.existsSync(p)) || null;
  }

  private money(n: number): string {
    return `Rs. ${Number(n || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  async generateInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        autoFirstPage: true,
        info: {
          Title: `Ruchi Foodline Invoice ${input.invoiceNumber}`,
          Author: 'Ruchi Foodline AI Commerce & Intelligence Platform (Portfolio)',
          Subject: `${input.channel} Commercial Invoice`,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageW = doc.page.width; // 595.28
      const pageH = doc.page.height; // 841.89
      const left = 40;
      const right = pageW - 40;
      const contentW = right - left; // 515.28

      const MAROON = '#8B0000';
      const GOLD = '#FFCB05';
      const GREEN = '#00572B';
      const CREAM = '#FAF8F4';
      const SOFT = '#F2EAE7';
      const SAND = '#E5CEC0';
      const INK = '#1C1917';
      const MUTED = '#57534E';

      // 1. Top Maroon Header Band
      doc.rect(0, 0, pageW, 92).fill(MAROON);
      doc.rect(0, 92, pageW, 4).fill(GOLD);

      if (this.logoPath) {
        doc.roundedRect(left, 19, 60, 52, 8).fill('#FFFFFF');
        doc.image(this.logoPath, left + 5, 23, { fit: [50, 44], align: 'center', valign: 'center' });
      }

      const titleX = this.logoPath ? left + 72 : left;
      const rightMetaW = 195;
      const leftTitleW = right - rightMetaW - titleX - 12;

      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(18)
        .text('RUCHI FOODLINE', titleX, 22, { width: leftTitleW, lineBreak: false, ellipsis: true });
      doc
        .fillColor(GOLD)
        .font('Helvetica-Bold')
        .fontSize(7.8)
        .text('PURE SPICES | DURUM PASTA | AI COMMERCE', titleX, 46, {
          width: leftTitleW,
          lineBreak: false,
          ellipsis: true,
        });
      doc
        .fillColor('#F5E6E6')
        .font('Helvetica')
        .fontSize(7.8)
        .text('Portfolio Demonstration Invoice | FEFO Verified', titleX, 60, {
          width: leftTitleW,
          lineBreak: false,
          ellipsis: true,
        });

      const metaX = right - rightMetaW;
      const invoiceLabel = input.channel === 'B2B_DISTRIBUTOR' ? 'B2B WHOLESALE INVOICE' : 'TAX / RETAIL INVOICE';
      doc
        .fillColor(GOLD)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(invoiceLabel, metaX, 20, { width: rightMetaW, align: 'right', lineBreak: false });
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(input.invoiceNumber, metaX, 36, {
          width: rightMetaW,
          align: 'right',
          lineBreak: false,
          ellipsis: true,
        });
      doc
        .fillColor('#F5E6E6')
        .font('Helvetica')
        .fontSize(8)
        .text(`Order Ref: ${input.orderNumber}`, metaX, 53, {
          width: rightMetaW,
          align: 'right',
          lineBreak: false,
          ellipsis: true,
        });
      doc
        .fillColor('#F5E6E6')
        .font('Helvetica')
        .fontSize(8)
        .text(`Issued: ${new Date(input.issuedAt).toLocaleString('en-IN')}`, metaX, 66, {
          width: rightMetaW,
          align: 'right',
          lineBreak: false,
          ellipsis: true,
        });

      // 2. Status Ribbon Row (3 strictly bounded columns)
      let y = 108;
      doc.roundedRect(left, y, contentW, 28, 6).fillAndStroke(SOFT, SAND);
      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(`STATUS: ${input.status}`, left + 12, y + 10, { width: 165, lineBreak: false, ellipsis: true });
      doc
        .fillColor(input.paymentStatus === 'SUCCESS' ? GREEN : MAROON)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(`PAYMENT: ${input.paymentStatus}`, left + 185, y + 10, { width: 130, lineBreak: false, ellipsis: true });
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(8)
        .text(`Tracking: ${input.trackingNumber || 'Assigned at dispatch'}`, right - 195, y + 10, {
          width: 183,
          align: 'right',
          lineBreak: false,
          ellipsis: true,
        });

      // 3. Dynamically Measured Seller & Consignee Cards (guarantees zero vertical overlap)
      y = 148;
      const colGap = 14;
      const colW = (contentW - colGap) / 2;
      const innerW = colW - 24;

      const sellerHeader = process.env.COMPANY_NAME || 'Ruchi Foodline - Portfolio Commerce Hub';
      const sellerLines = [
        input.dispatchHub || 'Warehouse & Order Fulfillment Division',
        process.env.COMPANY_GSTIN || process.env.COMPANY_FSSAI
          ? [
              process.env.COMPANY_GSTIN ? `GSTIN: ${process.env.COMPANY_GSTIN}` : '',
              process.env.COMPANY_FSSAI ? `FSSAI: ${process.env.COMPANY_FSSAI}` : '',
            ]
              .filter(Boolean)
              .join(' | ')
          : 'Portfolio Demonstration Environment (Not an Official Tax Filing)',
        process.env.SUPPORT_EMAIL ? `Support: ${process.env.SUPPORT_EMAIL}` : '',
      ].filter(Boolean);

      const buyerHeader = input.billedToName || 'Customer';
      const buyerLines = [...input.billedToLines, ...(input.shipToLines || [])].filter(Boolean);

      const measureCardContentHeight = (heading: string, lines: string[]) => {
        let h = 28; // top padding + eyebrow label
        doc.font('Helvetica-Bold').fontSize(9.5);
        h += doc.heightOfString(heading, { width: innerW }) + 5;
        doc.font('Helvetica').fontSize(8);
        for (const ln of lines) {
          h += doc.heightOfString(ln, { width: innerW }) + 4;
        }
        return h + 10;
      };

      const cardH = Math.max(
        measureCardContentHeight(sellerHeader, sellerLines),
        measureCardContentHeight(buyerHeader, buyerLines),
        104,
      );

      // Draw Left Card
      doc.roundedRect(left, y, colW, cardH, 8).fillAndStroke(CREAM, SAND);
      doc.fillColor(MAROON).font('Helvetica-Bold').fontSize(8).text('SOLD BY / DISPATCH HUB', left + 12, y + 10, {
        width: innerW,
        lineBreak: false,
      });
      let ly = y + 25;
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.5);
      doc.text(sellerHeader, left + 12, ly, { width: innerW });
      ly += doc.heightOfString(sellerHeader, { width: innerW }) + 5;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8);
      for (const ln of sellerLines) {
        doc.text(ln, left + 12, ly, { width: innerW });
        ly += doc.heightOfString(ln, { width: innerW }) + 4;
      }

      // Draw Right Card
      const rightColX = left + colW + colGap;
      doc.roundedRect(rightColX, y, colW, cardH, 8).fillAndStroke(CREAM, SAND);
      doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(8).text('BILLED TO / CONSIGNEE', rightColX + 12, y + 10, {
        width: innerW,
        lineBreak: false,
      });
      let ryCard = y + 25;
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.5);
      doc.text(buyerHeader, rightColX + 12, ryCard, { width: innerW });
      ryCard += doc.heightOfString(buyerHeader, { width: innerW }) + 5;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8);
      for (const ln of buyerLines) {
        doc.text(ln, rightColX + 12, ryCard, { width: innerW });
        ryCard += doc.heightOfString(ln, { width: innerW }) + 4;
      }

      // 4. Line Items Table with Dynamic Row Heights
      y = y + cardH + 16;
      const cols = {
        idx: { x: left, w: 24 },
        sku: { x: left + 24, w: 76 },
        desc: { x: left + 100, w: 185 },
        qty: { x: left + 285, w: 40 },
        rate: { x: left + 325, w: 74 },
        gst: { x: left + 399, w: 38 },
        total: { x: left + 437, w: 78 },
      };

      const drawTableHeader = (topY: number) => {
        doc.rect(left, topY, contentW, 24).fill(MAROON);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.8);
        doc.text('#', cols.idx.x + 6, topY + 8, { width: cols.idx.w - 6, lineBreak: false });
        doc.text('SKU', cols.sku.x + 4, topY + 8, { width: cols.sku.w - 4, lineBreak: false });
        doc.text('PRODUCT & PACK DESCRIPTION', cols.desc.x + 4, topY + 8, { width: cols.desc.w - 4, lineBreak: false });
        doc.text('QTY', cols.qty.x, topY + 8, { width: cols.qty.w - 4, align: 'right', lineBreak: false });
        doc.text('UNIT RATE', cols.rate.x, topY + 8, { width: cols.rate.w - 6, align: 'right', lineBreak: false });
        doc.text('GST', cols.gst.x, topY + 8, { width: cols.gst.w - 4, align: 'right', lineBreak: false });
        doc.text('AMOUNT', cols.total.x, topY + 8, { width: cols.total.w - 8, align: 'right', lineBreak: false });
      };

      drawTableHeader(y);
      y += 24;

      input.items.forEach((item, idx) => {
        const descLabel = item.unitLabel ? `${item.name} (${item.unitLabel})` : item.name;
        doc.font('Helvetica-Bold').fontSize(8);
        const descH = doc.heightOfString(descLabel, { width: cols.desc.w - 8 });
        doc.font('Helvetica').fontSize(7.8);
        const skuH = doc.heightOfString(item.sku || '-', { width: cols.sku.w - 6 });
        const rowH = Math.max(24, Math.ceil(Math.max(descH, skuH)) + 12);

        if (y + rowH > pageH - 185) {
          doc.addPage();
          y = 44;
          drawTableHeader(y);
          y += 24;
        }

        doc.rect(left, y, contentW, rowH).fill(idx % 2 === 0 ? '#FFFFFF' : CREAM);
        doc.rect(left, y, contentW, rowH).lineWidth(0.5).strokeColor(SAND).stroke();

        const cellY = y + 7;
        doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(String(idx + 1), cols.idx.x + 6, cellY, {
          width: cols.idx.w - 6,
          lineBreak: false,
        });
        doc.fillColor(MUTED).font('Helvetica').fontSize(7.8).text(item.sku || '-', cols.sku.x + 4, cellY, {
          width: cols.sku.w - 6,
        });
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(8).text(descLabel, cols.desc.x + 4, cellY, {
          width: cols.desc.w - 8,
        });
        doc.fillColor(INK).font('Helvetica').fontSize(8).text(String(item.quantity), cols.qty.x, cellY, {
          width: cols.qty.w - 4,
          align: 'right',
          lineBreak: false,
        });
        doc.text(this.money(item.unitPrice), cols.rate.x, cellY, {
          width: cols.rate.w - 6,
          align: 'right',
          lineBreak: false,
        });
        doc.text(`${Number(item.taxRate ?? 5).toFixed(0)}%`, cols.gst.x, cellY, {
          width: cols.gst.w - 4,
          align: 'right',
          lineBreak: false,
        });
        doc.font('Helvetica-Bold').text(this.money(item.lineTotal), cols.total.x, cellY, {
          width: cols.total.w - 8,
          align: 'right',
          lineBreak: false,
        });

        y += rowH;
      });

      // 5. Totals & Amount in Words Section
      const rows: Array<{ label: string; val: string; color?: string }> = [
        { label: 'Taxable Subtotal', val: this.money(input.subtotal) },
        ...(Number(input.discountAmount || 0) > 0
          ? [{ label: 'Promo / Discount', val: `- ${this.money(Number(input.discountAmount))}`, color: GREEN }]
          : []),
        {
          label: 'Freight / Delivery',
          val: Number(input.deliveryCharge || 0) > 0 ? this.money(Number(input.deliveryCharge)) : 'FREE',
          color: Number(input.deliveryCharge || 0) > 0 ? INK : GREEN,
        },
        { label: 'GST (Est. 5%)', val: this.money(input.taxAmount) },
      ];

      const totalsRowsH = rows.length * 18 + 16;
      const summaryH = Math.max(totalsRowsH + 34, 118);

      if (y + summaryH + 70 > pageH - 36) {
        doc.addPage();
        y = 48;
      } else {
        y += 16;
      }

      const wordsW = 268;
      const totX = left + wordsW + 14;
      const totW = contentW - wordsW - 14;

      // Left Box: Amount in Words + FEFO Assurance
      doc.roundedRect(left, y, wordsW, summaryH, 8).fillAndStroke(CREAM, SAND);
      const wordsStr = amountToWords(input.totalAmount);
      doc.fillColor(MAROON).font('Helvetica-Bold').fontSize(8).text('AMOUNT IN WORDS', left + 12, y + 10, {
        width: wordsW - 24,
        lineBreak: false,
      });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(9).text(wordsStr, left + 12, y + 24, {
        width: wordsW - 24,
      });
      const afterWordsY = y + 28 + doc.heightOfString(wordsStr, { width: wordsW - 24 }) + 8;

      doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(8).text('FEFO QUALITY ASSURANCE', left + 12, afterWordsY, {
        width: wordsW - 24,
        lineBreak: false,
      });
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          input.notes
            ? `${input.notes} | Allocated from verified non-expired FEFO warehouse batches.`
            : 'Allocated strictly from verified non-expired FEFO warehouse batches with hygienic moisture-barrier packaging.',
          left + 12,
          afterWordsY + 13,
          { width: wordsW - 24 },
        );

      // Right Box: Financial Breakdown (strict non-overlapping label & value columns)
      doc.roundedRect(totX, y, totW, summaryH, 8).fillAndStroke('#FFFFFF', SAND);
      let rowY = y + 11;
      const labelW = 104;
      const valX = totX + 12 + labelW + 6;
      const valW = totW - 12 - labelW - 18;

      for (const r of rows) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(r.label, totX + 12, rowY, {
          width: labelW,
          lineBreak: false,
          ellipsis: true,
        });
        doc
          .fillColor(r.color || INK)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(r.val, valX, rowY, {
            width: valW,
            align: 'right',
            lineBreak: false,
          });
        rowY += 18;
      }

      // Grand Total Maroon Strip inside Bottom of Totals Box
      const grandBarY = y + summaryH - 34;
      doc.rect(totX, grandBarY, totW, 34).fill(MAROON);
      doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9).text('GRAND TOTAL', totX + 12, grandBarY + 11, {
        width: 90,
        lineBreak: false,
      });
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(this.money(input.totalAmount), totX + 104, grandBarY + 10, {
          width: totW - 116,
          align: 'right',
          lineBreak: false,
        });

      // 6. Footer & Authorized Signatory (always safely inside current page)
      const footY = Math.min(Math.max(y + summaryH + 22, 745), pageH - 60);
      doc.moveTo(left, footY).lineTo(right, footY).lineWidth(0.8).strokeColor(SAND).stroke();
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(7.2)
        .text(
          'PORTFOLIO NOTICE: Independent engineering portfolio invoice generated by Ruchi Foodline AI Commerce Platform. Does not represent actual company tax filings.',
          left,
          footY + 9,
          { width: 315 },
        );
      doc
        .fillColor(MAROON)
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .text('For Ruchi Foodline (Portfolio Platform)', right - 185, footY + 9, {
          width: 185,
          align: 'right',
          lineBreak: false,
        });
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(7.5)
        .text('Authorized Digital Signatory | System Verified', right - 185, footY + 23, {
          width: 185,
          align: 'right',
          lineBreak: false,
        });

      doc.end();
    });
  }
}

@Global()
@Module({
  providers: [InvoicePdfService],
  exports: [InvoicePdfService],
})
export class InvoicePdfModule {}
