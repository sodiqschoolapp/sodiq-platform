import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * The network address of the request as Express reads it: behind the host's proxy
 * (`TRUST_PROXY`) the address the proxy saw. For the slowing of failed openings of the student
 * card page only (task 11.64, decision 7); never stored as it is, only as a hash.
 *
 *     open(@ClientAddress() address: string)
 */
export const ClientAddress = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<Request>().ip ?? 'unknown',
);
