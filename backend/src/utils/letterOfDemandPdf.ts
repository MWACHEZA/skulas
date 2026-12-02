import PDFDocument from 'pdfkit';
import prisma from '../lib/prisma';
import { generateDocumentQrPng } from './documentQr';

export interface LetterOfDemandParams {
  schoolId: string;
  studentId: string;
  recipientName?: string;
  fallbackBalance?: string | number;
}

/**
 * Generates a formal School Letter of Demand PDF (as a Buffer) for a student with overdue fees.
 * Pulls live school branding/contact details and itemized unpaid fees/invoices from PostgreSQL.
 */
export async function generateLetterOfDemandPdf(params: LetterOfDemandParams): Promise<{ filename: string; buffer: Buffer }> {
  const [school, schoolSetting, reportTemplate, student, unpaidFees, unpaidInvoices] = await Promise.all([
    prisma.school.findUnique({
      where: { id: params.schoolId },
      select: { name: true, code: true, address: true, phone: true, email: true, branding: true }
    }),
    prisma.schoolSetting.findFirst({
      where: { schoolId: params.schoolId },
      select: { systemName: true, address: true, phone: true, systemEmail: true }
    }),
    prisma.reportTemplate.findFirst({
      where: { schoolId: params.schoolId },
      select: { config: true }
    }),
    prisma.student.findFirst({
      where: { id: params.studentId, schoolId: params.schoolId },
      include: { class: { select: { name: true, level: true } } }
    }),
    prisma.fee.findMany({
      where: {
        studentId: params.studentId,
        schoolId: params.schoolId,
        status: { notIn: ['PAID', 'Paid', 'paid'] }
      },
      orderBy: { dueDate: 'asc' }
    }),
    prisma.studentInvoice.findMany({
      where: {
        studentId: params.studentId,
        schoolId: params.schoolId,
        status: { notIn: ['PAID', 'Paid', 'paid', 'CANCELLED', 'Cancelled'] }
      },
      orderBy: { dueDate: 'asc' }
    })
  ]);

  const tplCfg = (reportTemplate?.config as Record<string, any>) || {};
  const schoolBranding = (school?.branding as Record<string, any>) || {};
  const rawPrimary = String(tplCfg.primaryColor || schoolBranding.primaryColor || '#0f172a').trim();
  const brandPrimary = /^#[0-9a-fA-F]{6}$/.test(rawPrimary) ? rawPrimary : '#0f172a';
  const customFooter = typeof tplCfg.footerText === 'string' && tplCfg.footerText.trim() ? tplCfg.footerText.trim() : null;

  const schoolName = school?.name || schoolSetting?.systemName || 'ACADEX Institution';
  const schoolAddress = school?.address || schoolSetting?.address || '';
  const schoolPhone = school?.phone || schoolSetting?.phone || '';
  const schoolEmail = school?.email || schoolSetting?.systemEmail || '';
  const studentName = student?.name || 'Student';
  const studentCode = student?.studentId || params.studentId;
  const className = student?.class?.name || 'Enrolled';
  const recipientName = params.recipientName || 'Parent / Guardian';

  // Build itemized list from unpaid student invoices and fees
  const lineItems: Array<{ description: string; dueDate: string; amountDue: number }> = [];
  for (const inv of unpaidInvoices) {
    const due = Math.max(0, Number((inv as any).totalAmount ?? (inv as any).amount ?? 0) - Number((inv as any).amountPaid ?? (inv as any).paidAmount ?? 0));
    if (due > 0.01) {
      lineItems.push({
        description: `Invoice ${(inv as any).invoiceNumber || inv.id.slice(-6).toUpperCase()} (${(inv as any).term || 'Tuition'})`,
        dueDate: inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '-',
        amountDue: due
      });
    }
  }
  for (const fee of unpaidFees) {
    const due = Math.max(0, Number(fee.amount || 0));
    if (due > 0.01) {
      lineItems.push({
        description: `${(fee as any).title || (fee as any).description || (fee as any).type || 'School Fee'} (${(fee as any).term || 'Current Term'})`,
        dueDate: fee.dueDate ? new Date(fee.dueDate).toLocaleDateString() : '-',
        amountDue: due
      });
    }
  }

  const computedTotal = lineItems.reduce((sum, item) => sum + item.amountDue, 0);
  const totalBalance = computedTotal > 0 ? computedTotal : Number(params.fallbackBalance || 0);
  const todayStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  const deadlineDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
  const refNo = `LOD-${(school?.code || 'SCH').replace(/[^A-Z0-9]/gi, '')}-${studentCode.replace(/[^A-Z0-9]/gi, '').slice(-6)}-${new Date().getFullYear()}`;
  const qrPng = await generateDocumentQrPng({
    type: 'LETTER_OF_DEMAND',
    ref: refNo,
    school: school?.code || 'ACADEX',
    student: studentCode,
    amount: totalBalance.toFixed(2)
  }, undefined, 160).catch(() => null);

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Banner (uses school's Document Design & Branding primaryColor)
    doc.rect(0, 0, doc.page.width, 92).fill(brandPrimary);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text(schoolName.toUpperCase(), 50, 24);
    doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.5);
    const contactParts = [schoolAddress, schoolPhone, schoolEmail].filter(Boolean).join('  |  ');
    if (contactParts) doc.text(contactParts, 50, 48, { width: 495 });
    doc.fillColor('#fbbf24').font('Helvetica-Bold').fontSize(9.5).text(`OFFICE OF THE BURSAR  •  REF: ${refNo}`, 50, 66);

    // Title
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(15).text('FORMAL LETTER OF DEMAND — OVERDUE SCHOOL FEES', 50, 114, { align: 'center' });
    doc.moveTo(50, 136).lineTo(545, 136).strokeColor('#dc2626').lineWidth(1.5).stroke();

    // Date & Addressee
    doc.fillColor('#334155').font('Helvetica').fontSize(10.5);
    doc.text(`Date: ${todayStr}`, 50, 150);
    doc.text(`To: ${recipientName}`, 50, 168);
    doc.text(`Student: ${studentName}  (ID: ${studentCode})`, 50, 184);
    doc.text(`Class / Level: ${className}`, 50, 200);

    // Body
    doc.moveDown(1.4);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(`RE: FINAL NOTICE FOR SETTLEMENT OF OUTSTANDING FEES — $${totalBalance.toFixed(2)}`);
    doc.moveDown(0.6);
    doc.fillColor('#1e293b').font('Helvetica').fontSize(10.5).text(
      `Dear ${recipientName},\n\nOur financial records indicate that school fees for ${studentName} (${className}) remain overdue with a total outstanding balance of $${totalBalance.toFixed(2)} as of ${todayStr}.\n\nKindly treat this letter as a formal demand for payment. You are requested to settle the full outstanding balance, or visit the Bursar's Office to arrange an approved payment plan, on or before ${deadlineDate}.`,
      { lineGap: 3 }
    );

    // Itemized Breakdown Table
    doc.moveDown(1.2);
    const tableTop = doc.y;
    doc.rect(50, tableTop, 495, 22).fill('#f1f5f9');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5);
    doc.text('Fee / Invoice Description', 58, tableTop + 6, { width: 280 });
    doc.text('Due Date', 345, tableTop + 6, { width: 90 });
    doc.text('Amount Due', 440, tableTop + 6, { width: 95, align: 'right' });

    let rowY = tableTop + 26;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    const itemsToShow = lineItems.length > 0
      ? lineItems.slice(0, 8)
      : [{ description: `Outstanding Tuition & School Fees (${className})`, dueDate: todayStr, amountDue: totalBalance }];

    for (const item of itemsToShow) {
      const descHeight = doc.heightOfString(item.description, { width: 280 });
      const rowHeight = Math.max(20, descHeight + 8);
      doc.text(item.description, 58, rowY, { width: 280 });
      doc.text(item.dueDate, 345, rowY, { width: 90 });
      doc.text(`$${item.amountDue.toFixed(2)}`, 440, rowY, { width: 95, align: 'right' });
      rowY += rowHeight;
      doc.moveTo(50, rowY - 3).lineTo(545, rowY - 3).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    }

    // Total Row
    const totalY = rowY + 4;
    doc.rect(50, totalY, 495, 26).fill('#fef2f2');
    doc.fillColor('#991b1b').font('Helvetica-Bold').fontSize(10.5);
    doc.text('TOTAL OUTSTANDING BALANCE DUE', 58, totalY + 7, { width: 320 });
    doc.text(`$${totalBalance.toFixed(2)}`, 440, totalY + 7, { width: 95, align: 'right' });

    // Payment Instructions (explicitly reset x = 50 & full width 495 so text never squeezes into the right column)
    let curY = totalY + 42;
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10.5).text('Payment Methods & Proof of Payment', 50, curY, { width: 495 });
    curY = doc.y + 6;
    doc.fillColor('#334155').font('Helvetica').fontSize(9.8).text(
      `• Pay via EcoCash, Bank Transfer, or directly at the ${schoolName} Bursar's Office.\n` +
      `• Please quote Student ID "${studentCode}" as your payment reference.\n` +
      `• If you have already settled this balance, kindly disregard this notice and present your receipt to the Bursar's Office for immediate account reconciliation.`,
      50,
      curY,
      { width: 495, lineGap: 3 }
    );

    // Signature Block (explicit x = 50, full width 360 to leave room for real verification QR on right)
    const sigTopY = doc.y + 24;
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Yours faithfully,', 50, sigTopY, { width: 350 });
    curY = doc.y + 22;
    doc.text('________________________________________', 50, curY, { width: 350 });
    curY = doc.y + 4;
    doc.text(`The Bursar / Accounts Department — ${schoolName}`, 50, curY, { width: 350 });
    if (schoolPhone || schoolEmail) {
      curY = doc.y + 3;
      doc.fillColor('#64748b').font('Helvetica').fontSize(9).text([schoolPhone, schoolEmail].filter(Boolean).join('  |  '), 50, curY, { width: 350 });
    }

    // Real Scannable Cryptographic Verification QR Code (bottom-right)
    if (qrPng) {
      doc.image(qrPng, 465, sigTopY - 6, { width: 76, height: 76 });
      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7).text('SCAN TO VERIFY', 455, sigTopY + 73, { width: 96, align: 'center', lineBreak: false });
    }

    // Footer (bottom of page 1 — uses Document Design custom footer if configured)
    doc.fillColor('#94a3b8').font('Helvetica').fontSize(8).text(
      customFooter || `Generated electronically by ${schoolName} via ACADEX School Management System  •  Ref: ${refNo}`,
      50,
      doc.page.height - 42,
      { align: 'center', width: 495, lineBreak: false }
    );

    doc.end();
  });

  const safeStudent = studentName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Student';
  return {
    filename: `Letter_of_Demand_${safeStudent}.pdf`,
    buffer
  };
}
