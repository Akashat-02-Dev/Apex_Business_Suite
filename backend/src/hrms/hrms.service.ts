import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { ClockInDto, ClockOutDto, PayrollCalculationDto, CreateExpenseClaimDto, UpdateExpenseStatusDto } from './dto/hrms.dto';

// Standard geographic coordinates for Office Geo-fence (Reference: HQ Location)
const OFFICE_LATITUDE = 37.7749; // e.g., San Francisco Lat
const OFFICE_LONGITUDE = -122.4194; // e.g., San Francisco Lng
const MAX_ALLOWED_DISTANCE_METERS = 200; // Geofencing threshold

@Injectable()
export class HrmsService {
  constructor(private readonly dbPool: Pool) {}

  /**
   * Helper function implementing the Haversine formula to compute great-circle distance 
   * between two coordinate pairs on an earth sphere.
   */
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // Earth radius in meters
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
  }

  // =========================================================================
  // WORKFLOW 1: GEOPRISM CLOCK-IN PROCESSING WITH GEOFENCING VALIDATION
  // =========================================================================
  async processClockIn(userId: string, tenantId: string, dto: ClockInDto) {
    // 1. Calculate physical proximity to the designated workspace coordinates
    const distance = this.calculateDistance(dto.latitude, dto.longitude, OFFICE_LATITUDE, OFFICE_LONGITUDE);

    if (distance > MAX_ALLOWED_DISTANCE_METERS) {
      throw new BadRequestException(
        `Geo-fence validation failed: Employee position is ${Math.round(distance)}m away from designated bounds`
      );
    }

    const client = await this.dbPool.connect();
    try {
      await client.query('BEGIN');

      // Check if user has an active clock-in without a corresponding clock-out
      const checkQuery = `
        SELECT id FROM attendance 
        WHERE user_id = $1 AND tenant_id = $2 AND clock_out IS NULL 
        LIMIT 1
      `;
      const checkRes = await client.query(checkQuery, [userId, tenantId]);
      if (checkRes.rows.length > 0) {
        throw new BadRequestException('Operation conflict: Employee is already clocked in');
      }

      // Record check-in coordinates and timestamps
      const insertQuery = `
        INSERT INTO attendance (tenant_id, user_id, clock_in, latitude_in, longitude_in, status)
        VALUES ($1, $2, CURRENT_TIMESTAMP, $3, $4, 'present')
        RETURNING *
      `;
      const result = await client.query(insertQuery, [tenantId, userId, dto.latitude, dto.longitude]);

      await client.query('COMMIT');
      return result.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async processClockOut(userId: string, tenantId: string, dto: ClockOutDto) {
    const client = await this.dbPool.connect();
    try {
      await client.query('BEGIN');

      // Locate active attendance session
      const fetchQuery = `
        SELECT id FROM attendance 
        WHERE user_id = $1 AND tenant_id = $2 AND clock_out IS NULL 
        ORDER BY clock_in DESC LIMIT 1
      `;
      const fetchRes = await client.query(fetchQuery, [userId, tenantId]);
      if (fetchRes.rows.length === 0) {
        throw new BadRequestException('Session error: No active clock-in recorded for current employee');
      }

      const attendanceId = fetchRes.rows[0].id;
      const updateQuery = `
        UPDATE attendance 
        SET clock_out = CURRENT_TIMESTAMP, latitude_out = $3, longitude_out = $4
        WHERE id = $1 AND tenant_id = $2
        RETURNING *
      `;
      const result = await client.query(updateQuery, [attendanceId, tenantId, dto.latitude, dto.longitude]);

      await client.query('COMMIT');
      return result.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // =========================================================================
  // WORKFLOW 2: AUTOMATED PAYROLL CALCULATION ENGINE
  // =========================================================================
  async calculateAutomatedPayroll(tenantId: string, dto: PayrollCalculationDto) {
    const client = await this.dbPool.connect();
    try {
      await client.query('BEGIN');

      // 1. Gather all recorded attendance and leaf/absence statistics in active cycle
      const attendanceQuery = `
        SELECT COUNT(*) as days_present 
        FROM attendance 
        WHERE user_id = $1 AND tenant_id = $2 
          AND clock_in >= $3 AND clock_in <= $4
      `;
      const attRes = await client.query(attendanceQuery, [
        dto.userId,
        tenantId,
        dto.payPeriodStart,
        dto.payPeriodEnd,
      ]);
      const daysPresent = parseInt(attRes.rows[0].days_present, 10);

      // Deduct salary per absent day (Assumed model: standard 22 working days cycle)
      const standardWorkingDays = 22;
      const daysAbsent = Math.max(0, standardWorkingDays - daysPresent);
      const dailyRate = dto.baseSalary / standardWorkingDays;
      const leaveDeductions = daysAbsent * dailyRate;

      // 2. Perform Income Tax calculation based on global tier configurations
      const taxableIncome = dto.baseSalary + dto.allowances + dto.bonuses - leaveDeductions;
      
      // Simple tax scale matching standard income bounds
      let taxDeductions = 0.00;
      if (taxableIncome > 8000) {
        taxDeductions = taxableIncome * 0.30;
      } else if (taxableIncome > 4000) {
        taxDeductions = taxableIncome * 0.20;
      } else {
        taxDeductions = taxableIncome * 0.10;
      }

      // Calculate final pay yields
      const netSalary = taxableIncome - taxDeductions;

      // 3. Write record entry to database
      const insertQuery = `
        INSERT INTO payroll (
          tenant_id, user_id, pay_period_start, pay_period_end, 
          base_salary, allowances, bonuses, tax_deductions, leave_deductions, net_salary, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'draft')
        RETURNING *
      `;
      const result = await client.query(insertQuery, [
        tenantId,
        dto.userId,
        dto.payPeriodStart,
        dto.payPeriodEnd,
        dto.baseSalary,
        dto.allowances,
        dto.bonuses,
        taxDeductions,
        leaveDeductions,
        netSalary,
      ]);

      await client.query('COMMIT');
      return {
        payrollRecord: result.rows[0],
        calculationMetrics: {
          daysPresent,
          daysAbsent,
          dailyRate,
          taxableIncome,
        },
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // =========================================================================
  // WORKFLOW 3: MULTI-STAGE EXPENSE CLAIM WORKFLOW ENGINE
  // =========================================================================
  async createExpenseClaim(userId: string, tenantId: string, dto: CreateExpenseClaimDto) {
    const client = await this.dbPool.connect();
    try {
      await client.query('BEGIN');

      // Fetch primary manager to assign as dynamic L1 level approver
      const managerQuery = `
        SELECT user_id FROM user_profiles 
        WHERE tenant_id = $1 AND job_title ILIKE '%Manager%'
        LIMIT 1
      `;
      const mgrRes = await client.query(managerQuery, [tenantId]);
      const l1ApproverId = mgrRes.rows.length > 0 ? mgrRes.rows[0].user_id : null;

      const insertQuery = `
        INSERT INTO expense_claims (
          tenant_id, user_id, amount, currency, merchant, claim_date, purpose, receipt_url, status, current_approver_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
        RETURNING *
      `;
      const result = await client.query(insertQuery, [
        tenantId,
        userId,
        dto.amount,
        dto.currency,
        dto.merchant,
        dto.claimDate,
        dto.purpose,
        dto.receiptUrl || null,
        l1ApproverId,
      ]);

      await client.query('COMMIT');
      return result.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async updateExpenseClaimStatus(approverId: string, tenantId: string, dto: UpdateExpenseStatusDto) {
    const client = await this.dbPool.connect();
    try {
      await client.query('BEGIN');

      // Check current state details
      const selectQuery = `
        SELECT id, status, current_approver_id, amount 
        FROM expense_claims 
        WHERE id = $1 AND tenant_id = $2
      `;
      const selectRes = await client.query(selectQuery, [dto.claimId, tenantId]);
      if (selectRes.rows.length === 0) {
        throw new NotFoundException('Expense claim not found');
      }

      const claim = selectRes.rows[0];

      // Security check: Verify active user is the designated approver
      if (claim.current_approver_id !== approverId) {
        throw new BadRequestException('Security violation: Operation restricted to current assigned approver');
      }

      let nextStatus = dto.status;
      let nextApproverId = null;

      // State machine logic rules:
      // If status is l1_approved and amount is high (> 2000 USD), require secondary Financial Director check (L2 level)
      if (dto.status === 'l1_approved') {
        if (claim.amount > 2000.00) {
          nextStatus = 'l1_approved';
          // Query director profiles
          const directorQuery = `
            SELECT user_id FROM user_profiles 
            WHERE tenant_id = $1 AND job_title ILIKE '%Director%' OR job_title ILIKE '%VP%'
            LIMIT 1
          `;
          const dirRes = await client.query(directorQuery, [tenantId]);
          nextApproverId = dirRes.rows.length > 0 ? dirRes.rows[0].user_id : null;
        } else {
          // Auto promotion to absolute approved if bounds not exceeded
          nextStatus = 'approved';
        }
      }

      const updateQuery = `
        UPDATE expense_claims 
        SET status = $3, current_approver_id = $4, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 AND tenant_id = $2
        RETURNING *
      `;
      const result = await client.query(updateQuery, [dto.claimId, tenantId, nextStatus, nextApproverId]);

      await client.query('COMMIT');
      return result.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
