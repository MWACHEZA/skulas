import { z } from 'zod';

/**
 * Shared client-side validation schemas for ACADEX ERP forms.
 * Note: Server-side Zod validation remains authoritative; these provide
 * instant, field-level feedback and consistent input caps.
 */

export const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email address is required')
  .max(254, 'Email address is too long')
  .email('Enter a valid email address');

export const schoolCodeSchema = z
  .string()
  .trim()
  .min(2, 'School access code is required')
  .max(32, 'School access code is too long')
  .regex(/^[A-Za-z0-9_-]+$/, 'School access code can only contain letters, numbers, hyphens, and underscores');

export const phoneSchema = z
  .string()
  .trim()
  .max(24, 'Phone number is too long')
  .refine(
    (val) => val === '' || /^\+?[0-9\s\-()]{7,24}$/.test(val),
    'Enter a valid phone number (e.g. +263 77 123 4567)'
  );

export const nationalIdSchema = z
  .string()
  .trim()
  .max(32, 'National ID is too long')
  .refine(
    (val) => val === '' || /^[A-Za-z0-9\-\s]{5,32}$/.test(val),
    'Enter a valid National ID number'
  );

export const loginSchema = z.object({
  schoolCode: z.string().trim().max(32).optional(),
  email: emailSchema,
  password: z
    .string()
    .min(1, 'Password is required')
    .max(128, 'Password is too long'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const createLoginSchema = (requireSchoolCode: boolean) =>
  loginSchema.superRefine((data, ctx) => {
    if (requireSchoolCode) {
      const code = (data.schoolCode ?? '').trim();
      if (code.length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['schoolCode'],
          message: 'School access code is required',
        });
      } else if (!/^[A-Za-z0-9_-]+$/.test(code)) {
        ctx.addIssue({
          code: 'custom',
          path: ['schoolCode'],
          message: 'Use only letters, numbers, hyphens, or underscores',
        });
      }
    }
  });

export const changePasswordSchema = z
  .object({
    oldPassword: z
      .string()
      .min(1, 'Current password is required')
      .max(128, 'Password is too long'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be 128 characters or fewer')
      .regex(
        STRONG_PASSWORD_REGEX,
        'Include uppercase, lowercase, a number, and a symbol'
      ),
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'New passwords do not match',
  })
  .refine((data) => data.newPassword !== data.oldPassword, {
    path: ['newPassword'],
    message: 'New password must differ from current password',
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;

export const creditNoteSchema = z.object({
  reason: z.string().trim().min(2, 'Select a reason for the credit note').max(120),
  description: z.string().trim().max(500, 'Notes must be 500 characters or fewer').optional(),
});

export type CreditNoteFormValues = z.infer<typeof creditNoteSchema>;

export const feePaymentSchema = z.object({
  amount: z
    .number({ message: 'Enter a valid payment amount' })
    .positive('Amount must be greater than 0')
    .max(10_000_000, 'Amount exceeds maximum single-transaction limit'),
  paymentMethod: z.string().trim().min(1, 'Select a payment method').max(40),
  reference: z.string().trim().max(80, 'Reference must be 80 characters or fewer').optional(),
  notes: z.string().trim().max(300, 'Notes must be 300 characters or fewer').optional(),
});

export type FeePaymentFormValues = z.infer<typeof feePaymentSchema>;

