import { HttpException, ServiceUnavailableException } from '@nestjs/common';

interface OpcionesPeticion {
  method?: 'GET' | 'POST' | 'PATCH';
  token?: string;
  body?: unknown;
  timeoutMs: number;
}

/**
 * Llama a otro backend del sistema (login o ERP).
 * - Si no responde a tiempo o da error 5xx → 503 (la app lo guarda y reintenta).
 * - Si responde 4xx → se devuelve el mismo código y su mensaje.
 */
export async function pedir<T>(servicio: string, url: string, op: OpcionesPeticion): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(url, {
      method: op.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(op.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(op.token ? { Authorization: `Bearer ${op.token}` } : {}),
      },
      body: op.body !== undefined ? JSON.stringify(op.body) : undefined,
      signal: AbortSignal.timeout(op.timeoutMs),
    });
  } catch {
    throw new ServiceUnavailableException(`${servicio} no responde. Intenta más tarde.`);
  }

  const texto = await resp.text();
  let cuerpo: ({ message?: string | string[] } & Record<string, unknown>) | null = null;
  if (texto) {
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      cuerpo = null;
    }
  }

  if (resp.ok) return cuerpo as T;

  if (resp.status >= 500) {
    throw new ServiceUnavailableException(`${servicio} no está disponible. Intenta más tarde.`);
  }
  // Se conserva todo el cuerpo del error (p. ej. tiene/minimo del 422 de fotos).
  throw new HttpException(
    { ...cuerpo, statusCode: resp.status, message: cuerpo?.message ?? `Error ${resp.status} en ${servicio}` },
    resp.status,
  );
}
