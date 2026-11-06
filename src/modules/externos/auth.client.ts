import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pedir } from './pedir';

/** Lo que responde backend-login en GET /auth/me. */
export interface UsuarioSesion {
  sub: number;
  id: number;
  nombres: string;
  apellidos: string;
  correo: string;
  rol: string;
  permisos: string[];
  debe_cambiar_clave: boolean;
}

/** Cliente de backend-login (Freddy): quien decide si una sesión es válida. */
@Injectable()
export class AuthClient {
  private readonly url: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.url = config.getOrThrow<string>('AUTH_URL');
    this.timeoutMs = Number(config.get('HTTP_TIMEOUT_MS') ?? 5000);
  }

  me(token: string): Promise<UsuarioSesion> {
    return pedir<UsuarioSesion>('El servicio de inicio de sesión', `${this.url}/auth/me`, {
      token,
      timeoutMs: this.timeoutMs,
    });
  }
}
