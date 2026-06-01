import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { tenantStorage } from '../middleware/tenant-security.middleware';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private redisClient: Redis;

  constructor(
    private reflector: Reflector,
    private dbPool: Pool
  ) {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.redisClient = new Redis(redisUrl);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.get<string[]>('permissions', context.getHandler());
    
    // Bypass authorization check if route does not specify permissions metadata
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const tenantContext = tenantStorage.getStore();
    if (!tenantContext) {
      throw new ForbiddenException('Security exception: Tenant context not established');
    }

    const { userId, tenantId } = tenantContext;
    const cacheKey = `rbac:${tenantId}:${userId}:permissions`;

    try {
      // 1. Attempt dynamic permission lookup from memory-cache layer (Redis SMEMBERS)
      let userPermissions = await this.redisClient.smembers(cacheKey);

      // 2. Cache Miss: Query master repository, cache results, set reasonable expiration bounds
      if (!userPermissions || userPermissions.length === 0) {
        userPermissions = await this.hydrateUserPermissionsCache(userId, tenantId, cacheKey);
      }

      // 3. Confirm all critical rights are satisfied in active user permissions
      const isAuthorized = requiredPermissions.every((perm) => userPermissions.includes(perm));
      if (!isAuthorized) {
        throw new ForbiddenException('Security assertion failed: Insufficient user privileges');
      }

      return true;
    } catch (authError) {
      throw new ForbiddenException(`Authorization engine failure: ${authError.message}`);
    }
  }

  /**
   * Safe data aggregation querying PostgreSQL to build a complete permissions manifest,
   * bypassing standard active transaction tenant limits to ensure robust cache population.
   */
  private async hydrateUserPermissionsCache(userId: string, tenantId: string, cacheKey: string): Promise<string[]> {
    const client = await this.dbPool.connect();
    try {
      // Direct high-performance query bypasses dynamic middleware limits to fetch roles & corresponding rulesets
      const queryText = `
        SELECT DISTINCT p.code 
        FROM permissions p
        JOIN role_permissions rp ON rp.permission_id = p.id
        JOIN user_roles ur ON ur.role_id = rp.role_id
        WHERE ur.user_id = $1 AND ur.tenant_id = $2
      `;
      const result = await client.query(queryText, [userId, tenantId]);
      const permissions = result.rows.map((row) => row.code);

      if (permissions.length > 0) {
        // Multi-transaction caching pipeline
        const pipeline = this.redisClient.pipeline();
        pipeline.sadd(cacheKey, ...permissions);
        pipeline.expire(cacheKey, 3600); // 1-hour automatic expiration
        await pipeline.exec();
      }

      return permissions;
    } finally {
      client.release();
    }
  }
}
