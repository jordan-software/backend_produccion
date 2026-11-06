import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Lote } from '../../lotes/entities/lote.entity';
import { Planta } from '../../plantas/entities/planta.entity';
import { TipoTarea } from './tipo-tarea.entity';

export type EstadoTarea =
  'PENDIENTE' | 'EN_PROCESO' | 'FINALIZADA' | 'CANCELADA';

@Entity('tareas')
export class Tarea {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'lote_id' })
  loteId: number;

  @ManyToOne(() => Lote)
  @JoinColumn({ name: 'lote_id' })
  lote: Lote;

  // NULL = la tarea es para todo el lote
  @Column({ name: 'planta_id', type: 'int', nullable: true })
  plantaId: number | null;

  @ManyToOne(() => Planta, { nullable: true })
  @JoinColumn({ name: 'planta_id' })
  planta: Planta | null;

  // Estudiante al que se le asignó la tarea
  @Column({ name: 'usuario_id' })
  usuarioId: number;

  @Column({ name: 'tipo_tarea_id' })
  tipoTareaId: number;

  @ManyToOne(() => TipoTarea)
  @JoinColumn({ name: 'tipo_tarea_id' })
  tipoTarea: TipoTarea;

  @Column({ name: 'fecha_inicio', type: 'date', nullable: true })
  fechaInicio: string | null;

  @Column({ name: 'fecha_fin', type: 'date', nullable: true })
  fechaFin: string | null;

  @Column({
    type: 'enum',
    enum: ['PENDIENTE', 'EN_PROCESO', 'FINALIZADA', 'CANCELADA'],
    default: 'PENDIENTE',
  })
  estado: EstadoTarea;

  @Column({ type: 'text', nullable: true })
  observacion: string | null;
}
