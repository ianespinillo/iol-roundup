import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { ApiException } from './api-exception.js';

/** Gives every error response the `apiErrorSchema` shape. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<{
      status(code: number): { json(body: unknown): void };
    }>();

    if (error instanceof ApiException) {
      response.status(error.getStatus()).json(error.getResponse());
      return;
    }
    // Framework errors (unknown route, malformed JSON) keep their status.
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : ((error as { status?: number }).status ?? 500);
    if (status >= 500) {
      this.logger.error(error instanceof Error ? error.stack : String(error));
    }
    response.status(status).json({
      statusCode: status,
      code: status === 404 ? 'NOT_FOUND' : status < 500 ? 'BAD_REQUEST' : 'INTERNAL',
      message: status < 500 ? (error as Error).message : 'Internal server error',
    });
  }
}
