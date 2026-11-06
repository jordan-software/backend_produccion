import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class InsumoUsadoDto {
  @IsInt()
  @Min(1)
  insumo_id: number;

  /** Total ACUMULADO de la tarea (no lo de una planta). */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cantidad_usada: number;
}

export class CrearRegistroDto {
  @IsInt()
  @Min(1)
  tareaId: number;

  /** Solo en tareas con plantas; en tareas de todo el lote va vacío. */
  @IsOptional()
  @IsInt()
  @Min(1)
  plantaId?: number;

  /** Generado en el celular: evita duplicados al reenviar. */
  @IsUUID()
  uuid: string;

  /** Hora real con zona, ej. 2026-11-03T10:30:00-05:00 */
  @IsISO8601({ strict: true })
  fechaRealizacion: string;

  /** Valores por columna: { "entero_1": 12, "texto_1": "FLOR_ABIERTA", "descripcion": "..." } */
  @IsObject()
  valores: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InsumoUsadoDto)
  insumos?: InsumoUsadoDto[];
}
