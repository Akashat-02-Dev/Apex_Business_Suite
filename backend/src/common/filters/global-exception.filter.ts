import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let errorMessage = 'An unexpected error occurred within our service infrastructure.';
    let details: any = null;

    // Handle NestJS Built-in HttpExceptions (Zod validation throws HTTP 400, etc.)
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const responseBody = exception.getResponse() as any;
      
      errorMessage = typeof responseBody === 'string' ? responseBody : responseBody.message || exception.message;
      errorCode = this.mapHttpStatusToErrorCode(status);
      details = typeof responseBody === 'object' ? responseBody.details || responseBody : null;
    } else if (exception.code && exception.code.startsWith('23')) {
      // Catch specific PostgreSQL Integrity constraints (23505 Unique, 23503 Foreign Key, etc.)
      status = HttpStatus.CONFLICT;
      errorCode = 'DATABASE_INTEGRITY_VIOLATION';
      errorMessage = 'Database operational failure: transaction conflicts with active relational constraints.';
      details = {
        sqlStateCode: exception.code,
        detailMessage: exception.detail,
      };
    } else {
      // Log generic raw error logs safely to diagnostic infrastructure (simulated)
      console.error('[Global Diagnostics] Raw uncaught exception:', exception);
    }

    response.status(status).json({
      success: false,
      error: errorCode,
      message: errorMessage,
      timestamp: new Date().toISOString(),
      path: request.url,
      details,
    });
  }

  private mapHttpStatusToErrorCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_FAILED';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED_ACCESS';
      case HttpStatus.FORBIDDEN:
        return 'INSUFFICIENT_SECURITY_CLEARANCE';
      case HttpStatus.NOT_FOUND:
        return 'RESOURCE_NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'RESOURCE_STATE_CONFLICT';
      default:
        return 'API_SERVICE_EXCEPTION';
    }
  }
}
