import { Controller, Get, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SesionGuard } from './guards/sesion.guard';
import { Usuario } from '../../common/decorators/usuario.decorator';
import type { UsuarioSesion } from '../externos/auth.client';

/** Datos del usuario de la sesión, para la web y la app de Producción. */
@Controller('sesion')
@UseGuards(SesionGuard)
export class SesionController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  perfil(@Usuario() usuario: UsuarioSesion) {
    return {
      id: usuario.id,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      correo: usuario.correo,
      rol: usuario.rol,
      permisos: usuario.permisos ?? [],
    };
  }

  /**
   * GET /sesion/perfil → perfil para la app móvil: datos del login más la carrera (usuarios.carrera_id) y los
   * cursos activos en los que está inscrito el estudiante (curso_estudiantes), con su semestre. Solo lectura.
   */
  @Get('perfil')
  async perfilMovil(@Usuario() usuario: UsuarioSesion) {
    const [carrera] = await this.dataSource.query<{ nombre: string | null }[]>(
      `SELECT c.nombre
         FROM usuarios u
         LEFT JOIN carreras c ON c.id = u.carrera_id
        WHERE u.id = $1`,
      [usuario.id],
    );

    const cursos = await this.dataSource.query<
      { nombre: string; semestre: number | null; paralelo: string | null; periodo: string }[]
    >(
      `SELECT cu.nombre, cu.semestre, cu.paralelo, cu.periodo
         FROM curso_estudiantes ce
         JOIN cursos cu ON cu.id = ce.curso_id
        WHERE ce.estudiante_id = $1
          AND cu.activo
        ORDER BY cu.semestre DESC NULLS LAST, cu.id DESC`,
      [usuario.id],
    );

    // Semestre actual: el más alto de sus cursos activos (null si no está en ningún curso o no tienen semestre).
    const semestres = cursos.map((c) => c.semestre).filter((s): s is number => s != null);

    return {
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      correo: usuario.correo,
      rol: usuario.rol,
      carrera: carrera?.nombre ?? null,
      semestre: semestres.length ? Math.max(...semestres) : null,
      cursos,
    };
  }
}
