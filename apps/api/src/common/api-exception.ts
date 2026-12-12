import { HttpException } from '@nestjs/common';

/** An error with a stable `code`, shaped like `apiErrorSchema`. */
export class ApiException extends HttpException {
  constructor(
    statusCode: number,
    code: string,
    message: string,
    issues?: { path: string; message: string }[],
  ) {
    super({ statusCode, code, message, issues }, statusCode);
  }
}
