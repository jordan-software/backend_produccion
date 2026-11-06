import { IsDateString, IsOptional } from 'class-validator';

/** Rango de fechas del historial: ?desde=2026-10-12&hasta=2026-10-16 */
export class HistorialQueryDto {
  @IsOptional()
  @IsDateString({}, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  desde?: string;

  @IsOptional()
  @IsDateString({}, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  hasta?: string;
}
