import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Token del estudiante (lo deja SesionGuard) para reenviarlo al ERP. */
export const Token = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string => ctx.switchToHttp().getRequest().token,
);
