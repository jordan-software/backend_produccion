import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

/**
 * Devuelve el ID del usuario autenticado (campo "sub" que pone JwtStrategy).
 * Uso: metodo(@UsuarioId() usuarioId: number)
 */
export const UsuarioId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): number => {
    const request = ctx.switchToHttp().getRequest();
    const id = Number(request.user?.sub);
    if (!id) {
      throw new UnauthorizedException('No se pudo identificar al usuario');
    }
    return id;
  },
);
