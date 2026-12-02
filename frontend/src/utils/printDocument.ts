/**
 * ACADEX Safe Print Utility (Zero document.write, Zero Inline <script>, Zero Popup Blockers)
 * Renders escaped print-only documents inside an ephemeral hidden iframe using `srcdoc`
 * and triggers `contentWindow.print()` programmatically.
 */

export type PrintPageSize = 'a4-portrait' | 'a4-landscape' | 'thermal-80mm';

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPageCss(pageSize: PrintPageSize): string {
  if (pageSize === 'a4-landscape') return '@page { size: A4 landscape; margin: 10mm; }';
  if (pageSize === 'thermal-80mm') return '@page { size: 80mm auto; margin: 4mm; }';
  return '@page { size: A4 portrait; margin: 12mm; }';
}

export interface PrintDocumentOptions {
  title: string;
  bodyHtml: string;
  pageSize?: PrintPageSize;
  extraCss?: string;
}

/**
 * Safely prints an HTML document via an ephemeral hidden iframe (`srcdoc`),
 * without `window.open()`, `document.write()`, or inline `<script>` tags.
 */
export function printSafeDocument(options: PrintDocumentOptions): void {
  const { title, bodyHtml, pageSize = 'a4-portrait', extraCss = '' } = options;

  const baseCss = `
    ${getPageCss(pageSize)}
    * { box-sizing: border-box; }
    body {
      font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
      color: #000000;
      background: #ffffff;
      margin: 0;
      padding: ${pageSize === 'thermal-80mm' ? '4px' : '16px'};
      font-size: ${pageSize === 'thermal-80mm' ? '11px' : '12px'};
      line-height: 1.45;
    }
    h1, h2, h3 { color: #000000; margin: 0 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    thead { display: table-header-group; }
    tr, .keep-together { break-inside: avoid; page-break-inside: avoid; }
    th {
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 8px 10px;
      border-bottom: 1.5px solid #0f172a;
      border-top: 1px solid #cbd5e1;
      background: #f8fafc;
    }
    td {
      padding: 8px 10px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
      font-variant-numeric: tabular-nums;
    }
    .num { text-align: right; }
    .doc-header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .doc-meta { font-size: 11px; color: #475569; margin: 4px 0 0; }
    .doc-footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #cbd5e1;
      font-size: 10px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    ${extraCss}
  `;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>${baseCss}</style>
</head>
<body>${bodyHtml}</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.addEventListener('afterprint', cleanup, { once: true });
      win.focus();
      win.print();
      // Fallback cleanup in case afterprint does not fire
      window.setTimeout(cleanup, 60_000);
    } catch {
      cleanup();
    }
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}

export interface PrintTableColumn {
  header: string;
  align?: 'left' | 'right';
}

export interface PrintTableOptions {
  title: string;
  subtitle?: string;
  schoolName?: string;
  columns: PrintTableColumn[];
  rows: Array<Array<string | number | null | undefined>>;
  pageSize?: PrintPageSize;
  footerNote?: string;
}

/**
 * Safely builds and prints a complete unpaginated tabular document with escaped cells.
 */
export function printSafeTable(options: PrintTableOptions): void {
  const { title, subtitle, schoolName, columns, rows, pageSize = 'a4-portrait', footerNote } = options;

  const headHtml = columns
    .map((c) => `<th class="${c.align === 'right' ? 'num' : ''}">${escapeHtml(c.header)}</th>`)
    .join('');

  const bodyRowsHtml = rows
    .map(
      (r) =>
        `<tr>${r
          .map((cell, idx) => `<td class="${columns[idx]?.align === 'right' ? 'num' : ''}">${escapeHtml(cell)}</td>`)
          .join('')}</tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="doc-header">
      ${schoolName ? `<div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#334155;">${escapeHtml(schoolName)}</div>` : ''}
      <h1 style="font-size:18px;font-weight:600;margin-top:2px;">${escapeHtml(title)}</h1>
      ${subtitle ? `<p class="doc-meta">${escapeHtml(subtitle)}</p>` : ''}
      <p class="doc-meta">Printed: ${escapeHtml(new Date().toLocaleString())} &bull; Total rows: ${rows.length}</p>
    </div>
    <table>
      <thead><tr>${headHtml}</tr></thead>
      <tbody>${bodyRowsHtml || `<tr><td colspan="${columns.length}" style="text-align:center;color:#64748b;">No records to display</td></tr>`}</tbody>
    </table>
    <div class="doc-footer">
      <span>${escapeHtml(footerNote || `${schoolName || 'ACADEX ERP'} — Official Printout`)}</span>
      <span>Confidential</span>
    </div>
  `;

  printSafeDocument({ title, bodyHtml, pageSize });
}

