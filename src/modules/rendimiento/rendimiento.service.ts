import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { RendimientoQueryDto } from './dto/rendimiento-query.dto';
import { FiltroCosechas, FilaTotales, RendimientoRepository } from './rendimiento.repository';

/** Indicadores de producción de una planta, un lote o un mes. */
export interface Indicadores {
  cosechas: number;
  frutos: number;
  pesoKg: number;
  descartados: number;
  /** Peso medio de cada fruto cosechado (kg). */
  pesoPromedioFrutoKg: number | null;
  /** Descartados sobre el total recogido (cosechados + descartados), en %. */
  porcentajeDescarte: number | null;
  /** Registros con calidad «Buena» sobre los que tienen calidad, en %. */
  porcentajeCalidadBuena: number | null;
  ultimaCosecha: string | null;
}

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const redondear = (v: number, decimales = 2) => Math.round(v * 10 ** decimales) / 10 ** decimales;
const porcentaje = (parte: number, total: number) => (total > 0 ? redondear((parte / total) * 100, 1) : null);

/** Fecha local (Ecuador) en formato AAAA-MM-DD. */
const hoyLocal = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });

/**
 * HU02 – Consulta del rendimiento por planta.
 * Calcula los indicadores a partir de las cosechas registradas por los estudiantes.
 */
@Injectable()
export class RendimientoService {
  constructor(private readonly repo: RendimientoRepository) {}

  /** Período y estados. Sin fechas: los últimos 12 meses hasta hoy. */
  filtro(q: RendimientoQueryDto): FiltroCosechas & { soloValidados: boolean } {
    const hasta = q.hasta ?? hoyLocal();
    let desde = q.desde;
    if (!desde) {
      const [a, m] = hasta.split('-').map(Number);
      const inicio = new Date(Date.UTC(a, m - 12, 1)); // primer día, 11 meses antes
      desde = inicio.toISOString().slice(0, 10);
    }
    if (desde > hasta) throw new BadRequestException('La fecha «desde» no puede ser posterior a «hasta».');
    const soloValidados = q.soloValidados === true;
    return { desde, hasta, soloValidados, estados: soloValidados ? ['VALIDADO'] : ['REGISTRADO', 'VALIDADO'] };
  }

  private indicadores(t: FilaTotales | undefined): Indicadores {
    const frutos = num(t?.frutos);
    const pesoKg = redondear(num(t?.peso));
    const descartados = num(t?.descartados);
    return {
      cosechas: num(t?.cosechas),
      frutos,
      pesoKg,
      descartados,
      pesoPromedioFrutoKg: frutos > 0 ? redondear(pesoKg / frutos, 3) : null,
      porcentajeDescarte: porcentaje(descartados, frutos + descartados),
      porcentajeCalidadBuena: porcentaje(num(t?.buenas), num(t?.con_calidad)),
      ultimaCosecha: t?.ultima ?? null,
    };
  }

  private meses(filas: Record<string, unknown>[]) {
    return filas.map((m) => ({
      mes: String(m.mes),
      cosechas: num(m.cosechas),
      frutos: num(m.frutos),
      pesoKg: redondear(num(m.peso)),
      descartados: num(m.descartados),
    }));
  }

  /** Terrenos con sus lotes, para los filtros de la web. */
  async lotes() {
    const filas = await this.repo.lotes();
    const terrenos = new Map<number, { id: number; codigo: string; nombre: string; estado: string; lotes: unknown[] }>();
    for (const f of filas) {
      if (!terrenos.has(f.terreno_id)) {
        terrenos.set(f.terreno_id, {
          id: f.terreno_id,
          codigo: f.terreno_codigo,
          nombre: f.terreno_nombre,
          estado: f.terreno_estado,
          lotes: [],
        });
      }
      terrenos.get(f.terreno_id)!.lotes.push({
        id: f.id,
        codigo: f.codigo,
        nombre: f.nombre,
        estado: f.estado,
        etapa: f.etapa,
        plantas: num(f.plantas),
        cosechas: num(f.cosechas),
      });
    }
    return [...terrenos.values()];
  }

  /** Rendimiento de un lote: resumen, cada planta, cosechas de todo el lote y producción por mes. */
  async lote(id: number, q: RendimientoQueryDto) {
    const lote = await this.repo.lote(id);
    if (!lote) throw new NotFoundException('El lote no existe.');
    const f = this.filtro(q);

    const [plantas, porPlanta, total, sinPlanta, porMes] = await Promise.all([
      this.repo.plantasDelLote(id),
      this.repo.totalesPorPlanta(id, f),
      this.repo.totalesDelLote(id, f, 'todo'),
      this.repo.totalesDelLote(id, f, 'sinPlanta'),
      this.repo.porMes(f, { loteId: id }),
    ]);

    const totales = new Map(porPlanta.map((t) => [Number(t.planta_id), t]));
    const pesoConPlanta = porPlanta.reduce((s, t) => s + num(t.peso), 0);
    const plantasConCosecha = porPlanta.length;
    const promedioPorPlantaKg = plantasConCosecha > 0 ? redondear(pesoConPlanta / plantasConCosecha) : null;

    const filasPlantas = plantas
      .map((p) => {
        const ind = this.indicadores(totales.get(Number(p.id)));
        return {
          id: Number(p.id),
          codigo: p.codigo,
          fila: p.fila,
          columna: p.columna,
          estado: p.estado,
          ...ind,
          /** Diferencia con el promedio del lote (en %). */
          vsPromedio:
            promedioPorPlantaKg && ind.cosechas > 0
              ? redondear(((ind.pesoKg - promedioPorPlantaKg) / promedioPorPlantaKg) * 100, 1)
              : null,
        };
      })
      .sort((a, b) => b.pesoKg - a.pesoKg || a.codigo.localeCompare(b.codigo));

    const resumenSinPlanta = this.indicadores(sinPlanta);

    return {
      lote: {
        id: lote.id,
        codigo: lote.codigo,
        nombre: lote.nombre,
        estado: lote.estado,
        etapa: lote.etapa,
        terreno: { id: lote.terreno_id, codigo: lote.terreno_codigo, nombre: lote.terreno_nombre },
      },
      periodo: { desde: f.desde, hasta: f.hasta, soloValidados: f.soloValidados },
      resumen: {
        ...this.indicadores(total),
        totalPlantas: plantas.length,
        plantasConCosecha,
        promedioPorPlantaKg,
      },
      /** Cosechas registradas para todo el lote (sin planta): no se pueden repartir entre plantas. */
      sinPlanta: resumenSinPlanta.cosechas > 0 ? resumenSinPlanta : null,
      plantas: filasPlantas,
      porMes: this.meses(porMes),
    };
  }

  /** Rendimiento de una planta: indicadores, comparación con su lote, producción por mes y cada cosecha. */
  async planta(id: number, q: RendimientoQueryDto) {
    const planta = await this.repo.planta(id);
    if (!planta) throw new NotFoundException('La planta no existe.');
    const f = this.filtro(q);

    const [total, porMes, cosechas, porPlanta, opciones] = await Promise.all([
      this.repo.totalesDePlanta(id, f),
      this.repo.porMes(f, { plantaId: id }),
      this.repo.cosechasDePlanta(id, f),
      this.repo.totalesPorPlanta(planta.lote_id, f),
      this.repo.opcionesCosecha(),
    ]);

    // Promedio del lote (solo plantas con cosechas) para comparar.
    const lote = porPlanta.reduce(
      (s, t) => ({ peso: s.peso + num(t.peso), frutos: s.frutos + num(t.frutos), desc: s.desc + num(t.descartados) }),
      { peso: 0, frutos: 0, desc: 0 },
    );
    const n = porPlanta.length;
    const etiqueta = (campo: string, valor: string | null) => (valor ? (opciones[campo]?.[valor] ?? valor) : null);

    return {
      planta: {
        id: Number(planta.id),
        codigo: planta.codigo,
        fila: planta.fila,
        columna: planta.columna,
        estado: planta.estado,
        fechaSiembra: planta.fecha_siembra,
        lote: { id: planta.lote_id, codigo: planta.lote_codigo, nombre: planta.lote_nombre },
        terreno: planta.terreno_nombre,
      },
      periodo: { desde: f.desde, hasta: f.hasta, soloValidados: f.soloValidados },
      resumen: this.indicadores(total),
      promedioLote: {
        plantasConCosecha: n,
        pesoKgPorPlanta: n > 0 ? redondear(lote.peso / n) : null,
        pesoPromedioFrutoKg: lote.frutos > 0 ? redondear(lote.peso / lote.frutos, 3) : null,
        porcentajeDescarte: porcentaje(lote.desc, lote.frutos + lote.desc),
      },
      porMes: this.meses(porMes),
      cosechas: cosechas.map((c) => ({
        id: Number(c.id),
        tareaId: Number(c.tarea_id),
        fecha: c.fecha,
        frutos: num(c.frutos),
        pesoKg: redondear(num(c.peso)),
        descartados: num(c.descartados),
        madurez: etiqueta('texto_1', c.madurez),
        calidad: etiqueta('texto_2', c.calidad),
        estado: c.estado,
        estudiante: c.estudiante || null,
        observaciones: c.observaciones,
      })),
    };
  }
}
