import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthClient } from '../../externos/auth.client';

/**
 * Valida la sesión preguntándole a backend-login (GET /auth/me).
 * Este backend no conoce JWT_SECRET: la sesión la decide el login.
 */
@Injectable()
export class SesionGuard implements CanActivate {
  constructor(private readonly auth: AuthClient) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const cabecera: string | undefined = req.headers?.authorization;
    const token = cabecera?.startsWith('Bearer ') ? cabecera.slice(7).trim() : null;
    if (!token) throw new UnauthorizedException('Falta el token de sesión');

    const usuario = await this.auth.me(token); // 401 si venció · 503 si el login no responde
    if (usuario.debe_cambiar_clave) {
      throw new ForbiddenException('Debes cambiar tu contraseña antes de continuar');
    }

    req.user = usuario;
    req.token = token; // se reenvía al ERP
    return true;
  }
}
