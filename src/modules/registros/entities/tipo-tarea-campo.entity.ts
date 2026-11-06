import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Etiquetas de las columnas de registros por tipo de tarea (las administra el ERP; solo lectura). */
@Entity('tipos_tarea_campos')
export class TipoTareaCampo {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'tipo_tarea_id' })
  tipoTareaId: number;

  @Column({ type: 'varchar', length: 20 })
  campo: string;

  @Column({ type: 'varchar', length: 80 })
  etiqueta: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  unidad: string | null;

  @Column({ default: false })
  obligatorio: boolean;

  @Column({ type: 'smallint', default: 0 })
  orden: number;

  @Column({ type: 'jsonb', nullable: true })
  opciones: { valor: string; etiqueta: string }[] | null;
}
