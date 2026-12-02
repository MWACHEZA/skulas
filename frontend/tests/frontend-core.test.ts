import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeRole,
  getDefaultDashboardPath,
  canAccessRoles,
  hasCapability,
} from '../src/utils/rbac.ts';
import {
  createLoginSchema,
  changePasswordSchema,
  creditNoteSchema,
  feePaymentSchema,
  phoneSchema,
  nationalIdSchema,
} from '../src/schemas/forms.ts';
import { escapeHtml } from '../src/utils/printDocument.ts';
import { escapeFormulaCell } from '../src/utils/exportService.ts';
import {
  toMinorUnits,
  fromMinorUnits,
  sumCurrency,
  subtractCurrency,
  formatCurrency,
} from '../src/utils/currency.ts';
import {
  formatDate,
  formatDateTime,
  toIsoDateInput,
  formatShortMonthYear,
} from '../src/utils/dateFormat.ts';
import {
  getContrastRatio,
  getAccessibleTextOnColor,
  checkBrandContrast,
} from '../src/utils/theme.ts';
import { en, fr, es, nd, sn } from '../src/locales/index.ts';

describe('RBAC capability map & routing', () => {
  it('normalizes role strings and rejects unknown roles', () => {
    assert.equal(normalizeRole('school_admin'), 'SCHOOL_ADMIN');
    assert.equal(normalizeRole(' Super-Admin '), 'SUPER_ADMIN');
    assert.equal(normalizeRole(''), null);
    assert.equal(normalizeRole('UNKNOWN_ROLE'), null);
  });

  it('returns canonical dashboard path for every portal role', () => {
    assert.equal(getDefaultDashboardPath('SUPER_ADMIN'), '/acadex/dashboard');
    assert.equal(getDefaultDashboardPath('SCHOOL_ADMIN'), '/admin/dashboard');
    assert.equal(getDefaultDashboardPath('BURSAR'), '/bursar/dashboard');
    assert.equal(getDefaultDashboardPath('TEACHER'), '/teacher/dashboard');
    assert.equal(getDefaultDashboardPath('STUDENT'), '/student/dashboard');
    assert.equal(getDefaultDashboardPath('PARENT'), '/parent/dashboard');
    assert.equal(getDefaultDashboardPath('CLINIC'), '/clinic/dashboard');
    assert.equal(getDefaultDashboardPath('LIBRARY'), '/library/dashboard');
    assert.equal(getDefaultDashboardPath('ALUMNI'), '/alumni/dashboard');
    assert.equal(getDefaultDashboardPath('APPLICANT'), '/applicant/dashboard');
    assert.equal(getDefaultDashboardPath('SUPPLIER'), '/supplier/dashboard');
    assert.equal(getDefaultDashboardPath('GATE_GUARD'), '/gate');
    assert.equal(getDefaultDashboardPath(null), '/');
  });

  it('enforces role boundaries while preserving admin oversight of BURSAR routes', () => {
    assert.equal(canAccessRoles('TEACHER', [], ['TEACHER']), true);
    assert.equal(canAccessRoles('STUDENT', [], ['TEACHER']), false);
    assert.equal(canAccessRoles('PARENT', [], ['SCHOOL_ADMIN']), false);
    assert.equal(canAccessRoles('SCHOOL_ADMIN', [], ['BURSAR']), true);
    assert.equal(canAccessRoles('SUPER_ADMIN', [], ['BURSAR']), true);
    assert.equal(canAccessRoles('TEACHER', ['BURSAR'], ['BURSAR']), true);
  });

  it('evaluates fine-grained capabilities accurately', () => {
    assert.equal(hasCapability('SUPER_ADMIN', 'platform.impersonate'), true);
    assert.equal(hasCapability('SCHOOL_ADMIN', 'platform.impersonate'), false);
    assert.equal(hasCapability('BURSAR', 'finance.issue_credit_note'), true);
    assert.equal(hasCapability('TEACHER', 'finance.issue_credit_note'), false);
    assert.equal(hasCapability('CLINIC', 'students.view_pii'), true);
    assert.equal(hasCapability('STUDENT', 'students.delete'), false);
  });
});

describe('Shared Zod validation schemas', () => {
  it('validates login with required vs optional schoolCode', () => {
    const schoolLogin = createLoginSchema(true);
    assert.equal(
      schoolLogin.safeParse({ schoolCode: '', email: 'a@b.com', password: 'secret' }).success,
      false
    );
    assert.equal(
      schoolLogin.safeParse({ schoolCode: 'AX-001', email: 'a@b.com', password: 'secret' }).success,
      true
    );

    const parentLogin = createLoginSchema(false);
    assert.equal(
      parentLogin.safeParse({ email: 'parent@example.com', password: 'secret' }).success,
      true
    );
  });

  it('enforces strong password rules and mismatch rejection', () => {
    assert.equal(
      changePasswordSchema.safeParse({
        oldPassword: 'OldPassword!1',
        newPassword: 'weak',
        confirmPassword: 'weak',
      }).success,
      false
    );
    assert.equal(
      changePasswordSchema.safeParse({
        oldPassword: 'OldPassword!1',
        newPassword: 'OldPassword!1',
        confirmPassword: 'OldPassword!1',
      }).success,
      false
    );
    assert.equal(
      changePasswordSchema.safeParse({
        oldPassword: 'OldPassword!1',
        newPassword: 'NewPassword#2',
        confirmPassword: 'DifferentPassword#2',
      }).success,
      false
    );
    assert.equal(
      changePasswordSchema.safeParse({
        oldPassword: 'OldPassword!1',
        newPassword: 'NewPassword#2',
        confirmPassword: 'NewPassword#2',
      }).success,
      true
    );
  });

  it('validates credit notes, fee payments, phones, and national IDs', () => {
    assert.equal(creditNoteSchema.safeParse({ reason: 'Duplicate transaction' }).success, true);
    assert.equal(feePaymentSchema.safeParse({ amount: 0, paymentMethod: 'Cash' }).success, false);
    assert.equal(feePaymentSchema.safeParse({ amount: 150.5, paymentMethod: 'Cash' }).success, true);
    assert.equal(phoneSchema.safeParse('+263 77 123 4567').success, true);
    assert.equal(phoneSchema.safeParse('not-a-phone!!!').success, false);
    assert.equal(nationalIdSchema.safeParse('63-123456A78').success, true);
  });
});

describe('Security escaping utilities (XSS & formula injection)', () => {
  it('escapes HTML meta-characters in print documents', () => {
    const payload = `<script>alert("xss")</script>'&`;
    assert.equal(
      escapeHtml(payload),
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;&amp;'
    );
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
  });

  it('neutralizes spreadsheet formula injection triggers', () => {
    assert.equal(escapeFormulaCell('=CMD|"/C calc"!A0'), `'=CMD|"/C calc"!A0`);
    assert.equal(escapeFormulaCell('+1+1'), `'+1+1`);
    assert.equal(escapeFormulaCell('-2+3'), `'-2+3`);
    assert.equal(escapeFormulaCell('@SUM(A1:A10)'), `'@SUM(A1:A10)`);
    assert.equal(escapeFormulaCell('\t=1+1'), `'\t=1+1`);
    assert.equal(escapeFormulaCell('Normal Student Name'), 'Normal Student Name');
    assert.equal(escapeFormulaCell(''), '');
  });
});

describe('Monetary arithmetic & currency formatting', () => {
  it('avoids floating-point drift using minor units', () => {
    assert.equal(toMinorUnits(0.1), 10);
    assert.equal(fromMinorUnits(30), 0.3);
    assert.equal(sumCurrency([0.1, 0.2]), 0.3);
    assert.equal(subtractCurrency(100.1, 0.2), 99.9);
  });

  it('formats multi-currency amounts cleanly', () => {
    assert.equal(formatCurrency(1250.5, 'USD'), '$1,250.50');
    assert.equal(formatCurrency(500, 'ZiG'), 'ZiG 500.00');
    assert.equal(formatCurrency(-42.75, 'USD'), '-$42.75');
    assert.equal(formatCurrency(null, 'USD'), '$0.00');
  });
});

describe('Date formatting utilities', () => {
  it('formats valid ISO dates and falls back safely on invalid input', () => {
    assert.equal(formatDate('2026-12-01'), '01 Dec 2026');
    assert.equal(formatDateTime('2026-12-01T14:35:00'), '01 Dec 2026, 14:35');
    assert.equal(toIsoDateInput('2026-12-01T00:00:00'), '2026-12-01');
    assert.equal(formatShortMonthYear('2026-12-01'), 'Dec 2026');
    assert.equal(formatDate('not-a-date'), '—');
    assert.equal(toIsoDateInput(null), '');
  });
});

describe('WCAG 2.1 AA brand contrast checks', () => {
  it('computes accurate contrast ratios and picks accessible foregrounds', () => {
    assert.equal(getContrastRatio('#000000', '#ffffff'), 21);
    assert.equal(getAccessibleTextOnColor('#0056b3'), '#ffffff');
    assert.equal(getAccessibleTextOnColor('#facc15'), '#0f172a');

    const darkBlue = checkBrandContrast('#0056b3');
    assert.equal(darkBlue.meetsAAOnBrand, true);
    assert.equal(darkBlue.meetsAAOnWhite, true);

    const paleYellow = checkBrandContrast('#fef08a');
    assert.equal(paleYellow.onBrandHex, '#0f172a');
    assert.equal(paleYellow.meetsAAOnWhite, false);
  });
});

describe('i18n locale parity across all 5 languages', () => {
  it('maintains identical non-empty translation keys across en, fr, es, nd, sn', () => {
    const baseKeys = Object.keys(en).sort();
    const locales = { fr, es, nd, sn };

    for (const [lang, dict] of Object.entries(locales)) {
      const keys = Object.keys(dict).sort();
      assert.deepEqual(keys, baseKeys, `Locale "${lang}" key mismatch with English`);
      for (const [k, v] of Object.entries(dict)) {
        assert.ok(typeof v === 'string' && v.trim().length > 0, `Empty translation ${lang}.${k}`);
      }
    }
  });
});

