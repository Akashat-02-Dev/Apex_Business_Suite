import { Controller, Post, Body, UseGuards, Req, Put, HttpStatus, HttpCode, Get } from '@nestjs/common';
import { HrmsService } from './hrms.service';
import { PermissionsGuard } from '../guards/permissions.guard';
import { tenantStorage } from '../middleware/tenant-security.middleware';
import { SetMetadata } from '@nestjs/common';

// Custom permission decorators mapped to RBAC checks
export const RequirePermissions = (...permissions: string[]) => SetMetadata('permissions', permissions);

@Controller('hrms')
@UseGuards(PermissionsGuard)
export class HrmsController {
  constructor(private readonly hrmsService: HrmsService) {}

  // =========================================================================
  // WORKFLOW 1: ATTENDANCE CHECK-IN REST API ENDPOINTS
  // =========================================================================
  @Post('attendance/clock-in')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('hrms.attendance.write')
  async clockIn(@Body() body: any) {
    const store = tenantStorage.getStore();
    return this.hrmsService.processClockIn(store.userId, store.tenantId, body);
  }

  @Post('attendance/clock-out')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('hrms.attendance.write')
  async clockOut(@Body() body: any) {
    const store = tenantStorage.getStore();
    return this.hrmsService.processClockOut(store.userId, store.tenantId, body);
  }

  // =========================================================================
  // WORKFLOW 2: PAYROLL RUN CALCULATION REST API ENDPOINTS
  // =========================================================================
  @Post('payroll/calculate')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('hrms.payroll.write')
  async calculatePayroll(@Body() body: any) {
    const store = tenantStorage.getStore();
    return this.hrmsService.calculateAutomatedPayroll(store.tenantId, body);
  }

  // =========================================================================
  // WORKFLOW 3: MULTI-STAGE EXPENSE CLAIMS API
  // =========================================================================
  @Post('expenses/claims')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('hrms.expenses.write')
  async createClaim(@Body() body: any) {
    const store = tenantStorage.getStore();
    return this.hrmsService.createExpenseClaim(store.userId, store.tenantId, body);
  }

  @Put('expenses/claims/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('hrms.expenses.approve')
  async approveClaim(@Body() body: any) {
    const store = tenantStorage.getStore();
    return this.hrmsService.updateExpenseClaimStatus(store.userId, store.tenantId, body);
  }
}
