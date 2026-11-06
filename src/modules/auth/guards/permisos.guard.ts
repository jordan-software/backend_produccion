import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UsuarioSesion } from '../../externos/auth.client';

export const PERMISOS_KEY = 'permisos';
export const RequierePermisos = (...permisos: string[]) => SetMetadata(PERMISOS_KEY, permisos);

/** Revisa los permisos que devolvió /auth/me (va DESPUÉS de SesionGuard). */
@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const requeridos = this.reflector.getAllAndOverride<string[]>(PERMISOS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!requeridos?.length) return true;

    const usuario: UsuarioSesion | undefined = ctx.switchToHttp().getRequest().user;
    const tiene = new Set(usuario?.permisos ?? []);
    if (!requeridos.every((p) => tiene.has(p))) {
      throw new ForbiddenException('No tienes permiso para realizar esta acción');
    }
    return true;
  }
}
