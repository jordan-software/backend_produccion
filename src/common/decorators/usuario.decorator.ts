import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UsuarioSesion } from '../../modules/externos/auth.client';

/** Usuario completo de la sesión (lo que devolvió /auth/me). */
export const Usuario = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioSesion => ctx.switchToHttp().getRequest().user,
);
