import { IsISO8601, IsOptional } from 'class-validator';

/** POST /movil/tareas/:id/finalizar — fecha real en que se terminó (sin conexión, la del celular). */
export class FinalizarTareaDto {
  @IsOptional()
  @IsISO8601({}, { message: 'La fecha de finalización debe tener el formato ISO 8601' })
  fechaFinalizacion?: string;
}
