// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ExportColumn<_T = any> {
  header: string;
  key?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  formatter?: (valueOrRow?: any, rowOrIndex?: any, index?: any) => string | number | null | undefined;
  width?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ExportOptions<T = any> {
  filename: string;
  title: string;
  subtitle?: string;
  schoolName?: string;
  columns: ExportColumn<T>[];
  data: T[];
  orientation?: 'portrait' | 'landscape';
  metadata?: Record<string, string>;
}

/**
 * Neutralize spreadsheet formula injection (CSV/Excel DDE & formula execution).
 * Prefixes any cell starting with =, +, -, @, tab, or carriage return with a single quote.
 */
export function escapeFormulaCell(value: string): string {
  if (!value) return '';
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * Extracts a row value based on column definition.
 */
function getCellValue<T>(col: ExportColumn<T>, row: T, index: number): string {
  if (col.formatter) {
    const rawVal = col.key && row && typeof row === 'object' ? (row as Record<string, unknown>)[col.key] : undefined;
    let val: unknown;
    if (rawVal !== undefined) {
      val = col.formatter(rawVal, row, index);
    } else {
      val = col.formatter(row as unknown, index);
    }
    return val === null || val === undefined ? '' : String(val);
  }
  if (col.key && row && typeof row === 'object') {
    const val = (row as Record<string, unknown>)[col.key];
    return val === null || val === undefined ? '' : String(val);
  }
  return '';
}

/**
 * Clean filename helper
 */
function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-.]/g, '_').replace(/_+/g, '_').slice(0, 120);
}

/**
 * Resolve active school brand color as [r, g, b] & 6-char hex for branded documents.
 */
function getBrandColor(): { hex: string; rgb: [number, number, number] } {
  if (typeof document !== 'undefined') {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()
      || getComputedStyle(document.documentElement).getPropertyValue('--school-primary').trim();
    const clean = raw.replace('#', '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      const n = parseInt(clean, 16);
      return { hex: clean.toUpperCase(), rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255] };
    }
  }
  return { hex: '1D4ED8', rgb: [29, 78, 216] };
}

/**
 * Export data as Excel spreadsheet (.xlsx) using ExcelJS (replaces vulnerable xlsx@0.18.5).
 * Applies formula-injection neutralization to every cell.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function exportToExcel<T = any>(options: ExportOptions<T>): Promise<void> {
  const { filename, title, subtitle, schoolName, columns, data } = options;
  const [ExcelModule, { saveAs }] = await Promise.all([
    import('exceljs'),
    import('file-saver'),
  ]);
  const ExcelJS = ExcelModule.default || ExcelModule;
  const wb = new ExcelJS.Workbook();
  wb.creator = schoolName || 'ACADEX ERP';
  wb.created = new Date();

  const ws = wb.addWorksheet('Export');
  const brand = getBrandColor();

  // Header metadata block (escaped)
  if (schoolName) {
    const r = ws.addRow([escapeFormulaCell(schoolName.toUpperCase())]);
    r.font = { bold: true, size: 13 };
  }
  const titleRow = ws.addRow([escapeFormulaCell(title)]);
  titleRow.font = { bold: true, size: 12 };
  if (subtitle) {
    ws.addRow([escapeFormulaCell(subtitle)]);
  }
  ws.addRow([`Generated: ${new Date().toLocaleString()}`, `Total Records: ${data.length}`]);
  ws.addRow([]);

  // Column headers
  const headerRow = ws.addRow(columns.map((c) => escapeFormulaCell(c.header)));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${brand.hex}` } };
  });

  // Data rows (formula-injection safe)
  data.forEach((row, idx) => {
    const vals = columns.map((c) => escapeFormulaCell(getCellValue(c, row, idx)));
    ws.addRow(vals);
  });

  // Auto column widths
  ws.columns = columns.map((col) => {
    let maxLen = col.header.length;
    data.forEach((row, rIdx) => {
      const val = getCellValue(col, row, rIdx);
      if (val && val.length > maxLen) {
        maxLen = Math.min(val.length, 50);
      }
    });
    return { width: Math.max(maxLen + 3, col.width || 12) };
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const baseName = sanitizeFilename(filename || title || 'export');
  saveAs(blob, `${baseName}.xlsx`);
}

/**
 * Export data as Word document (.docx) — lazy-loaded on demand.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function exportToWord<T = any>(options: ExportOptions<T>): Promise<void> {
  const { filename, title, subtitle, schoolName, columns, data, metadata } = options;
  const [
    { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, AlignmentType, WidthType, HeadingLevel, ShadingType },
    { saveAs },
  ] = await Promise.all([import('docx'), import('file-saver')]);

  const brand = getBrandColor();
  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  if (schoolName) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: schoolName.toUpperCase(),
            bold: true,
            size: 28,
            color: brand.hex,
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
      })
    );
  }

  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 24,
          color: '0F172A',
        }),
      ],
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
    })
  );

  if (subtitle) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: subtitle,
            italics: true,
            size: 20,
            color: '475569',
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 100 },
      })
    );
  }

  const metaRuns = [
    new TextRun({
      text: `Date Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}   |   Total Records: ${data.length}`,
      size: 18,
      color: '64748B',
    }),
  ];

  if (metadata) {
    Object.entries(metadata).forEach(([k, v]) => {
      metaRuns.push(new TextRun({ text: `\n${k}: ${v}`, size: 18, color: '64748B' }));
    });
  }

  children.push(
    new Paragraph({
      children: metaRuns,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
    })
  );

  const tableHeaderRow = new TableRow({
    tableHeader: true,
    children: columns.map((col) => new TableCell({
      shading: { type: ShadingType.CLEAR, fill: brand.hex },
      margins: { top: 120, bottom: 120, left: 140, right: 140 },
      children: [
        new Paragraph({
          children: [
            new TextRun({
              text: col.header,
              bold: true,
              color: 'FFFFFF',
              size: 18,
            }),
          ],
        }),
      ],
    })),
  });

  const tableDataRows = data.map((row, rIdx) => {
    const isAlt = rIdx % 2 === 1;
    return new TableRow({
      children: columns.map((col) => new TableCell({
        shading: isAlt ? { type: ShadingType.CLEAR, fill: 'F8FAFC' } : undefined,
        margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: getCellValue(col, row, rIdx),
                size: 17,
                color: '334155',
              }),
            ],
          }),
        ],
      })),
    });
  });

  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [tableHeaderRow, ...tableDataRows],
  });

  children.push(table);

  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: `Confidential Document - Generated via ACADEX ERP for ${schoolName || 'Internal Use Only'}.`,
          italics: true,
          size: 16,
          color: '94A3B8',
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { before: 300 },
    })
  );

  const doc = new Document({
    sections: [{ properties: {}, children }],
    creator: schoolName || 'ACADEX ERP',
    title,
    description: subtitle || title,
  });

  const blob = await Packer.toBlob(doc);
  const baseName = sanitizeFilename(filename || title || 'document');
  saveAs(blob, `${baseName}.docx`);
}

/**
 * Export data as styled PDF document (.pdf) — lazy-loaded on demand.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function exportToPdf<T = any>(options: ExportOptions<T>): Promise<void> {
  const { filename, title, subtitle, schoolName, columns, data, orientation } = options;
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const brand = getBrandColor();
  const pageOrientation = orientation || (columns.length > 6 ? 'landscape' : 'portrait');
  const doc = new jsPDF({
    orientation: pageOrientation,
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  let currentY = 16;

  if (schoolName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(brand.rgb[0], brand.rgb[1], brand.rgb[2]);
    doc.text(schoolName.toUpperCase(), pageWidth / 2, currentY, { align: 'center' });
    currentY += 7;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(title, pageWidth / 2, currentY, { align: 'center' });
  currentY += 6;

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitle, pageWidth / 2, currentY, { align: 'center' });
    currentY += 5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString()}   |   Total Records: ${data.length}`, pageWidth / 2, currentY, { align: 'center' });
  currentY += 8;

  const head = [columns.map((c) => c.header)];
  const body = data.map((row, rIdx) => columns.map((c) => getCellValue(c, row, rIdx)));

  autoTable(doc, {
    head,
    body,
    startY: currentY,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [51, 65, 85],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: brand.rgb,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { top: 15, left: 12, right: 12, bottom: 15 },
    didDrawPage: (hookData) => {
      const internalDoc = doc.internal as unknown as { getNumberOfPages?: () => number };
      const pageCount = internalDoc.getNumberOfPages ? internalDoc.getNumberOfPages() : 1;
      const str = `Page ${hookData.pageNumber} of ${pageCount}`;
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(str, pageWidth / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
      doc.text('ACADEX Enterprise Management System - Confidential', 12, doc.internal.pageSize.getHeight() - 8);
    },
  });

  const baseName = sanitizeFilename(filename || title || 'export');
  doc.save(`${baseName}.pdf`);
}

/**
 * Export data as CSV document (.csv) with formula-injection neutralization.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function exportToCsv<T = any>(options: ExportOptions<T>): Promise<void> {
  const { filename, title, columns, data } = options;
  const { saveAs } = await import('file-saver');

  const headerRow = columns.map((c) => `"${escapeFormulaCell(c.header).replace(/"/g, '""')}"`).join(',');
  const dataRows = data.map((row, rIdx) =>
    columns
      .map((c) => {
        const val = escapeFormulaCell(getCellValue(c, row, rIdx));
        return `"${val.replace(/"/g, '""')}"`;
      })
      .join(',')
  );

  const csvContent = [headerRow, ...dataRows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const baseName = sanitizeFilename(filename || title || 'export');
  saveAs(blob, `${baseName}.csv`);
}

/**
 * Unified export dispatcher for all formats
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function exportData<T = any>(
  format: 'excel' | 'word' | 'pdf' | 'csv',
  options: ExportOptions<T>
): Promise<void> {
  if (format === 'excel') return exportToExcel(options);
  if (format === 'word') return exportToWord(options);
  if (format === 'pdf') return exportToPdf(options);
  return exportToCsv(options);
}
