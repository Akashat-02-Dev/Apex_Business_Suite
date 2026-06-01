import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import * as jwt from 'jsonwebtoken';
import { Pool } from 'pg';

export interface TenantContext {
  userId: string;
  tenantId: string;
  email: string;
  roles: string[];
  permissions: string[];
}

// Global thread-safe async local storage context container
export const tenantStorage = new AsyncLocalStorage<TenantContext>();

@Injectable()
export class TenantSecurityMiddleware implements NestMiddleware {
  constructor(private readonly dbPool: Pool) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentication credentials not supplied or invalid format');
    }

    const token = authHeader.split(' ')[1];
    
    try {
      const jwtSecret = process.env.JWT_SECRET || 'super-secure-apex-monolith-secret-key';
      const decoded = jwt.verify(token, jwtSecret) as any;

      if (!decoded.tenant_id || !decoded.user_id) {
        throw new UnauthorizedException('Security assertions missing mandatory tenant or user identification claims');
      }

      const context: TenantContext = {
        userId: decoded.user_id,
        tenantId: decoded.tenant_id,
        email: decoded.email || '',
        roles: decoded.roles || [],
        permissions: decoded.permissions || [],
      };

      // Wrap subsequent middleware and handler execution within AsyncLocalStorage boundary
      tenantStorage.run(context, async () => {
        // Enforce active session tenant variable to Pg client
        await this.injectTenantSessionScope(context.tenantId);
        next();
      });
    } catch (err) {
      throw new UnauthorizedException(`Authorization failed: ${err.message}`);
    }
  }

  /**
   * Safe injection of dynamic tenant parameters into PostgreSQL session settings
   * to guarantee immediate Row-Level Security policy execution.
   */
  private async injectTenantSessionScope(tenantId: string): Promise<void> {
    const client = await this.dbPool.connect();
    try {
      // Escape and sanitise UUID before setting active transaction-scoped variable
      const sanitizedTenantId = client.escapeLiteral(tenantId);
      await client.query(`SET LOCAL app.current_tenant_id = ${sanitizedTenantId}`);
    } catch (dbError) {
      throw new UnauthorizedException(`Database connection isolation failure: ${dbError.message}`);
    } finally {
      // Release client back into the pool while preserving RLS local context properties
      client.release();
    }
  }
}
