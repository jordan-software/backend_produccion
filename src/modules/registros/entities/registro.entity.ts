import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Tarea } from '../../tareas/entities/tarea.entity';
import { Planta } from '../../plantas/entities/planta.entity';

export type EstadoRegistro = 'REGISTRADO' | 'VALIDADO' | 'ANULADO';

// PostgreSQL devuelve los NUMERIC como texto; esto los convierte a number
const decimalTransformer = {
  to: (valor?: number | null) => valor,
  from: (valor?: string | null) =>
    valor === null || valor === undefined ? null : Number(valor),
};

/**
 * Resultado de una tarea (una fila por tarea y planta; sin planta = todo el lote).
 * Qué significa cada columna lo define tipos_tarea_campos (ERP).
 */
@Entity('registros')
export class Registro {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'tarea_id' })
  tareaId: number;

  @ManyToOne(() => Tarea)
  @JoinColumn({ name: 'tarea_id' })
  tarea: Tarea;

  @Column({ name: 'planta_id', type: 'int', nullable: true })
  plantaId: number | null;

  @ManyToOne(() => Planta, { nullable: true })
  @JoinColumn({ name: 'planta_id' })
  planta: Planta | null;

  @Column({ name: 'usuario_id', type: 'int', nullable: true })
  usuarioId: number | null;

  @Column({ type: 'uuid', nullable: true })
  uuid: string | null;

  @CreateDateColumn({ name: 'fecha_registro', type: 'timestamptz' })
  fechaRegistro: Date;

  @Column({ name: 'entero_1', type: 'int', nullable: true })
  entero1: number | null;

  @Column({ name: 'entero_2', type: 'int', nullable: true })
  entero2: number | null;

  @Column({ name: 'entero_3', type: 'int', nullable: true })
  entero3: number | null;

  @Column({ name: 'decimal_1', type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: decimalTransformer })
  decimal1: number | null;

  @Column({ name: 'decimal_2', type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: decimalTransformer })
  decimal2: number | null;

  @Column({ name: 'texto_1', type: 'varchar', length: 255, nullable: true })
  texto1: string | null;

  @Column({ name: 'texto_2', type: 'varchar', length: 255, nullable: true })
  texto2: string | null;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ name: 'fecha_1', type: 'date', nullable: true })
  fecha1: string | null;

  @Column({ name: 'fecha_2', type: 'date', nullable: true })
  fecha2: string | null;

  @Column({
    type: 'enum',
    enum: ['REGISTRADO', 'VALIDADO', 'ANULADO'],
    enumName: 'registros_estado_enum',
    default: 'REGISTRADO',
  })
  estado: EstadoRegistro;

    /** Motivo de anulación: lo llena SOLO el ERP (Producción nunca lo escribe). */
  @Column({ name: 'motivo_anulacion', type: 'text', nullable: true, insert: false, update: false })
  motivoAnulacion: string | null;
  
}
