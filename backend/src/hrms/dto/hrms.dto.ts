import { z } from 'zod';

// =========================================================================
// 1. CLOCK-IN / CLOCK-OUT VALIDATION SCHEMA
// =========================================================================
export const clockInSchema = z.object({
  latitude: z.number().min(-90).max(90, { message: 'Latitude must be between -90 and 90 degrees' }),
  longitude: z.number().min(-180).max(180, { message: 'Longitude must be between -180 and 180 degrees' }),
  deviceId: z.string().uuid().optional(),
});

export const clockOutSchema = z.object({
  latitude: z.number().min(-90).max(90, { message: 'Latitude must be between -90 and 90 degrees' }),
  longitude: z.number().min(-180).max(180, { message: 'Longitude must be between -180 and 180 degrees' }),
});

export type ClockInDto = z.infer<typeof clockInSchema>;
export type ClockOutDto = z.infer<typeof clockOutSchema>;

// =========================================================================
// 2. AUTOMATED PAYROLL CALCULATION SCHEMA
// =========================================================================
export const payrollCalculationSchema = z.object({
  userId: z.string().uuid({ message: 'User ID must be a valid UUID' }),
  payPeriodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date must be formatted as YYYY-MM-DD' }),
  payPeriodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date must be formatted as YYYY-MM-DD' }),
  baseSalary: z.number().nonnegative({ message: 'Base salary cannot be a negative value' }),
  bonuses: z.number().nonnegative().default(0.00),
  allowances: z.number().nonnegative().default(0.00),
});

export type PayrollCalculationDto = z.infer<typeof payrollCalculationSchema>;

// =========================================================================
// 3. EXPENSE CLAIM & APPROVAL SCHEMAS
// =========================================================================
export const createExpenseClaimSchema = z.object({
  amount: z.number().positive({ message: 'Claim amount must be a positive number' }),
  currency: z.string().min(3).max(3).default('USD'),
  merchant: z.string().min(1, { message: 'Merchant identification is required' }),
  claimDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Claim date must use YYYY-MM-DD format' }),
  purpose: z.string().min(5, { message: 'Description of business purpose must exceed 5 characters' }),
  receiptUrl: z.string().url().optional(),
});

export const updateExpenseStatusSchema = z.object({
  claimId: z.string().uuid({ message: 'Claim ID must be a valid UUID' }),
  status: z.enum(['l1_approved', 'approved', 'rejected'], { message: 'State must transition to l1_approved, approved, or rejected' }),
  comments: z.string().optional(),
});

export type CreateExpenseClaimDto = z.infer<typeof createExpenseClaimSchema>;
export type UpdateExpenseStatusDto = z.infer<typeof updateExpenseStatusSchema>;
