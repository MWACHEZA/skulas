export type DocTypeKey =
  | 'reports'
  | 'invoices'
  | 'receipts'
  | 'certificates'
  | 'consultation-notes'
  | 'question-papers';

export interface DocSectionItem {
  id: string;
  label: string;
  icon: string;
  visible: boolean;
}

export interface DocLayoutConfig {
  headerAlign: 'left' | 'center' | 'split';
  frameStyle: 'accent-top' | 'framed' | 'clean';
  sections: DocSectionItem[];
}

export type DocLayoutsMap = Record<DocTypeKey, DocLayoutConfig>;

export const DEFAULT_DOC_LAYOUTS: DocLayoutsMap = {
  reports: {
    headerAlign: 'split',
    frameStyle: 'accent-top',
    sections: [
      { id: 'header', label: 'School Header & Crest', icon: 'fa-school', visible: true },
      { id: 'studentInfo', label: 'Student & Term Details', icon: 'fa-user-graduate', visible: true },
      { id: 'gradesTable', label: 'Subject Grades & Remarks', icon: 'fa-table', visible: true },
      { id: 'summary', label: 'Attendance & Class Position', icon: 'fa-chart-bar', visible: true },
      { id: 'footer', label: 'Signatures, Stamp & QR', icon: 'fa-qrcode', visible: true },
    ],
  },
  invoices: {
    headerAlign: 'split',
    frameStyle: 'accent-top',
    sections: [
      { id: 'header', label: 'School Header & Invoice Badge', icon: 'fa-school', visible: true },
      { id: 'billTo', label: 'Bill To & Due Dates', icon: 'fa-user', visible: true },
      { id: 'lineItems', label: 'Itemized Fee Breakdown', icon: 'fa-list-ul', visible: true },
      { id: 'totals', label: 'Subtotal & Total Due', icon: 'fa-calculator', visible: true },
      { id: 'footer', label: 'Payment Terms & Verification QR', icon: 'fa-qrcode', visible: true },
    ],
  },
  receipts: {
    headerAlign: 'split',
    frameStyle: 'accent-top',
    sections: [
      { id: 'header', label: 'School Header & Receipt No.', icon: 'fa-receipt', visible: true },
      { id: 'payerInfo', label: 'Student & Payment Meta', icon: 'fa-user', visible: true },
      { id: 'items', label: 'Paid Fee Items', icon: 'fa-check-circle', visible: true },
      { id: 'amountPaid', label: 'Total Paid & Balance', icon: 'fa-money-bill-wave', visible: true },
      { id: 'footer', label: 'Cashier Stamp & Verification QR', icon: 'fa-qrcode', visible: true },
    ],
  },
  certificates: {
    headerAlign: 'center',
    frameStyle: 'framed',
    sections: [
      { id: 'header', label: 'School Crest & Banner', icon: 'fa-award', visible: true },
      { id: 'title', label: 'Certificate Title', icon: 'fa-heading', visible: true },
      { id: 'recipient', label: 'Student Name & Achievement', icon: 'fa-user-graduate', visible: true },
      { id: 'footer', label: 'Signatures, Seal & QR', icon: 'fa-qrcode', visible: true },
    ],
  },
  'consultation-notes': {
    headerAlign: 'split',
    frameStyle: 'accent-top',
    sections: [
      { id: 'header', label: 'School Clinic Header', icon: 'fa-stethoscope', visible: true },
      { id: 'patientInfo', label: 'Student & Vitals Strip', icon: 'fa-heartbeat', visible: true },
      { id: 'findings', label: 'Clinical Findings & Treatment', icon: 'fa-notes-medical', visible: true },
      { id: 'footer', label: 'Nurse Sign-off & Verification QR', icon: 'fa-qrcode', visible: true },
    ],
  },
  'question-papers': {
    headerAlign: 'center',
    frameStyle: 'framed',
    sections: [
      { id: 'header', label: 'School Crest & Exam Title', icon: 'fa-book-open', visible: true },
      { id: 'meta', label: 'Subject, Duration & Marks Bar', icon: 'fa-clock', visible: true },
      { id: 'instructions', label: 'Candidate Instructions', icon: 'fa-list-ol', visible: true },
      { id: 'questions', label: 'Sample Exam Questions', icon: 'fa-pen-nib', visible: true },
      { id: 'footer', label: 'Examiner Footer & Approval', icon: 'fa-file-signature', visible: true },
    ],
  },
};

export function mergeDocLayouts(partial?: Partial<Record<DocTypeKey, Partial<DocLayoutConfig>>> | null): DocLayoutsMap {
  const result = structuredClone(DEFAULT_DOC_LAYOUTS);
  if (!partial) return result;
  (Object.keys(DEFAULT_DOC_LAYOUTS) as DocTypeKey[]).forEach(key => {
    const saved = partial[key];
    if (!saved) return;
    const defaultSections = DEFAULT_DOC_LAYOUTS[key].sections;
    let mergedSections = defaultSections.map(s => ({ ...s }));
    if (Array.isArray(saved.sections) && saved.sections.length > 0) {
      const savedMap = new Map(saved.sections.map(s => [s.id, s]));
      const ordered: DocSectionItem[] = [];
      for (const s of saved.sections) {
        const def = defaultSections.find(d => d.id === s.id);
        if (def) {
          ordered.push({ ...def, visible: s.visible !== false });
        }
      }
      for (const def of defaultSections) {
        if (!savedMap.has(def.id)) {
          ordered.push({ ...def });
        }
      }
      mergedSections = ordered;
    }
    result[key] = {
      headerAlign: saved.headerAlign || DEFAULT_DOC_LAYOUTS[key].headerAlign,
      frameStyle: saved.frameStyle || DEFAULT_DOC_LAYOUTS[key].frameStyle,
      sections: mergedSections,
    };
  });
  return result;
}

