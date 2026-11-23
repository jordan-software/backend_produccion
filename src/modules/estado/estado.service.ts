import { Injectable, NotFoundException } from '@nestjs/common';
import { RendimientoQueryDto } from '../rendimiento/dto/rendimiento-query.dto';
import { RendimientoRepository } from '../rendimiento/rendimiento.repository';
import { RendimientoService } from '../rendimiento/rendimiento.service';
import { EstadoRepository } from './estado.repository';

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const numONull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const redondear = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

type Nivel = 'CRITICO' | 'ALTO' | 'MEDIO';
const ORDEN_NIVEL: Record<Nivel, number> = { CRITICO: 0, ALTO: 1, MEDIO: 2 };
const SEVERIDAD: Record<string, number> = { LEVE: 1, MODERADA: 2, SEVERA: 3 };
const RESULTADO: Record<string, string> = {
  MEJORO: 'mejoró',
  SIN_CAMBIOS: 'sin cambios',
  EMPEORO: 'empeoró',
  CONTROLADA: 'controlada',
  DESCARTADA: 'descartada',
};
const es = (v: number | null) => (v === null ? '—' : v.toLocaleString('es-EC', { maximumFractionDigits: 2 }));
const fechaEs = (f: string) => f.split('-').reverse().join('/');

/** Una afectación (detección y sus eventos) tal como se muestra en la web. */
export interface Afectacion {
  id: number;
  planta: { id: number; codigo: string; fila: number | null; columna: number | null };
  tipo: 'ENFERMEDAD' | 'PLAGA' | string;
  nombre: string;
  severidadInicial: string | null;
  severidadActual: string | null;
  fechaDeteccion: string;
  estado: 'ACTIVA' | 'CONTROLADA' | 'DESCARTADA';
  fechaCierre: string | null;
  ultimoResultado: string | null;
  tratamientos: { fecha: string; producto: string | null; insumo: string | null; dosis: number | null; unidad: string | null }[];
  seguimientos: { fecha: string; resultado: string | null; severidad: string | null; observacion: string | null }[];
  observacion: string | null;
}

/**
 * HU04 – Consulta del estado del cultivo.
 * Reúne en un solo lugar el estado de las plantas, la sanidad, las condiciones
 * ambientales y los insumos aplicados del lote, junto al rendimiento, para que el
 * docente analice. No afirma causas: muestra los factores uno al lado del otro.
 */
@Injectable()
export class EstadoService {
  constructor(
    private readonly repo: EstadoRepository,
    private readonly rendimientoRepo: RendimientoRepository,
    private readonly rendimiento: RendimientoService,
  ) {}

  async lote(id: number, q: RendimientoQueryDto) {
    const lote = await this.rendimientoRepo.lote(id);
    if (!lote) throw new NotFoundException('El lote no existe.');
    const f = this.rendimiento.filtro(q);

    const [porEstado, actividades, eventos, estaciones, insumos, porPlanta] = await Promise.all([
      this.repo.plantasPorEstado(id),
      this.repo.actividades(id, f),
      this.repo.eventosSanidad(id, f.hasta),
      this.repo.estaciones(id),
      this.repo.insumosUsados(id, f),
      this.rendimientoRepo.totalesPorPlanta(id, f),
    ]);

    // ---------------------------------------------------------- plantas
    const estados = Object.fromEntries(porEstado.map((e) => [e.estado, num(e.total)]));
    const totalPlantas = porEstado.reduce((s, e) => s + num(e.total), 0);

    // ---------------------------------------------------------- sanidad
    const afectaciones = this.armarAfectaciones(eventos).filter(
      // Las que estuvieron presentes en el período (detectadas antes de «hasta» y no cerradas antes de «desde»)
      (a) => !a.fechaCierre || a.fechaCierre >= f.desde,
    );
    const plantasAfectadas = new Set(afectaciones.filter((a) => a.estado !== 'DESCARTADA').map((a) => a.planta.id));

    // Rendimiento de plantas con afectaciones frente a las sanas (solo plantas con cosechas).
    const grupo = (filas: typeof porPlanta) => {
      const peso = filas.reduce((s, t) => s + num(t.peso), 0);
      const frutos = filas.reduce((s, t) => s + num(t.frutos), 0);
      return {
        plantas: filas.length,
        pesoKgPromedio: filas.length ? redondear(peso / filas.length) : null,
        pesoPromedioFrutoKg: frutos ? redondear(peso / frutos, 3) : null,
      };
    };
    const comparacion = {
      afectadas: grupo(porPlanta.filter((t) => plantasAfectadas.has(Number(t.planta_id)))),
      sanas: grupo(porPlanta.filter((t) => !plantasAfectadas.has(Number(t.planta_id)))),
    };

    // ---------------------------------------------------------- clima
    const clima = await this.clima(estaciones, f);

    // ---------------------------------------------------------- alertas (situaciones que requieren atención)
    const alertas: { nivel: Nivel; titulo: string; detalle: string }[] = [];
    for (const a of afectaciones.filter((x) => x.estado === 'ACTIVA')) {
      const sev = a.severidadActual ?? a.severidadInicial;
      alertas.push({
        nivel: sev === 'SEVERA' ? 'CRITICO' : sev === 'MODERADA' ? 'ALTO' : 'MEDIO',
        titulo: `${a.nombre} en la planta ${a.planta.codigo}`,
        detalle:
          `Afectación activa, severidad ${(sev ?? 'sin dato').toLowerCase()}, detectada el ${fechaEs(a.fechaDeteccion)}. ` +
          (a.tratamientos.length === 0
            ? 'Aún sin tratamiento registrado.'
            : `Último seguimiento: ${a.ultimoResultado ? RESULTADO[a.ultimoResultado] ?? a.ultimoResultado : 'sin seguimiento'}.`),
      });
    }
    if (num(estados.ENFERMA) > 0) {
      alertas.push({
        nivel: 'ALTO',
        titulo: `${estados.ENFERMA} ${num(estados.ENFERMA) === 1 ? 'planta marcada' : 'plantas marcadas'} como enferma`,
        detalle: 'Según el estado de la planta en Gestión agronómica.',
      });
    }
    for (const s of clima?.sensores ?? []) {
      if (s.diasFueraDeRango > 0) {
        alertas.push({
          nivel: s.diasFueraDeRango >= 5 ? 'ALTO' : 'MEDIO',
          titulo: `${s.nombre} fuera de rango ${s.diasFueraDeRango} ${s.diasFueraDeRango === 1 ? 'día' : 'días'}`,
          detalle: `Rango recomendado ${es(s.umbralMin)}–${es(s.umbralMax)} ${s.unidad ?? ''}; en el período, mínimo ${es(s.minimo)} y máximo ${es(s.maximo)} ${s.unidad ?? ''}.`,
        });
      }
    }
    alertas.sort((a, b) => ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel]);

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
      plantas: { total: totalPlantas, porEstado: estados },
      alertas,
      actividades: actividades.map((a) => ({
        tipo: a.tipo,
        registros: num(a.registros),
        plantas: num(a.plantas),
        deTodoElLote: num(a.de_lote),
        ultima: a.ultima,
      })),
      sanidad: {
        activas: afectaciones.filter((a) => a.estado === 'ACTIVA').length,
        controladas: afectaciones.filter((a) => a.estado === 'CONTROLADA').length,
        plantasAfectadas: plantasAfectadas.size,
        afectaciones,
        comparacion,
      },
      clima,
      insumos: insumos.map((i) => ({
        id: Number(i.id),
        nombre: i.nombre,
        categoria: i.categoria,
        unidad: i.unidad,
        cantidad: redondear(num(i.cantidad)),
        tareas: num(i.tareas),
        actividades: i.actividades,
        primera: i.primera,
        ultima: i.ultima,
      })),
    };
  }

  /** Une cada detección con sus tratamientos y seguimientos. */
  private armarAfectaciones(eventos: Record<string, any>[]): Afectacion[] {
    const detecciones = eventos.filter((e) => e.tipo_evento === 'DETECCION');
    const hijos = new Map<number, Record<string, any>[]>();
    for (const e of eventos.filter((x) => x.tipo_evento !== 'DETECCION')) {
      const lista = hijos.get(Number(e.afectacion_id)) ?? [];
      lista.push(e);
      hijos.set(Number(e.afectacion_id), lista);
    }

    return detecciones
      .map((d) => {
        const ev = hijos.get(Number(d.id)) ?? [];
        const seguimientos = ev.filter((e) => e.tipo_evento === 'SEGUIMIENTO');
        const cierre = seguimientos.find((s) => s.resultado === 'CONTROLADA' || s.resultado === 'DESCARTADA');
        const conSeveridad = [...seguimientos].reverse().find((s) => s.severidad);
        const ultimo = seguimientos[seguimientos.length - 1];
        return {
          id: Number(d.id),
          planta: { id: Number(d.planta_id), codigo: d.planta_codigo, fila: d.fila, columna: d.columna },
          tipo: d.catalogo_tipo,
          nombre: d.catalogo_nombre ?? 'Afectación',
          severidadInicial: d.severidad,
          severidadActual: conSeveridad?.severidad ?? d.severidad,
          fechaDeteccion: d.fecha,
          estado: cierre ? (cierre.resultado as 'CONTROLADA' | 'DESCARTADA') : ('ACTIVA' as const),
          fechaCierre: cierre?.fecha ?? null,
          ultimoResultado: ultimo?.resultado ?? null,
          tratamientos: ev
            .filter((e) => e.tipo_evento === 'TRATAMIENTO')
            .map((t) => ({
              fecha: t.fecha,
              producto: t.catalogo_nombre,
              insumo: t.insumo,
              dosis: numONull(t.dosis),
              unidad: t.dosis_unidad,
            })),
          seguimientos: seguimientos.map((s) => ({
            fecha: s.fecha,
            resultado: s.resultado,
            severidad: s.severidad,
            observacion: s.observacion,
          })),
          observacion: d.observacion,
        };
      })
      .sort(
        (a, b) =>
          (a.estado === 'ACTIVA' ? 0 : 1) - (b.estado === 'ACTIVA' ? 0 : 1) ||
          (SEVERIDAD[b.severidadActual ?? ''] ?? 0) - (SEVERIDAD[a.severidadActual ?? ''] ?? 0) ||
          b.fechaDeteccion.localeCompare(a.fechaDeteccion),
      );
  }

  /** Condiciones ambientales del lote en el período (null si no tiene estación). */
  private async clima(estaciones: { id: number; nombre: string | null }[], f: ReturnType<RendimientoService['filtro']>) {
    if (estaciones.length === 0) return null;
    const NOMBRES: Record<string, string> = { TEMPERATURA: 'Temperatura', HUMEDAD: 'Humedad', PH: 'pH del suelo' };

    const resumen = await this.repo.resumenSensores(
      estaciones.map((e) => Number(e.id)),
      f,
    );
    const conSerie = resumen.filter((s) => s.tipo === 'TEMPERATURA' || s.tipo === 'HUMEDAD');
    const serie = conSerie.length ? await this.repo.seriePorDia(conSerie.map((s) => Number(s.id)), f) : [];

    return {
      estaciones: estaciones.map((e) => ({ id: Number(e.id), nombre: e.nombre ?? `Estación ${e.id}` })),
      sensores: resumen.map((s) => ({
        id: Number(s.id),
        tipo: s.tipo as string,
        nombre: NOMBRES[s.tipo] ?? s.tipo,
        unidad: s.unidad as string | null,
        umbralMin: numONull(s.umbral_min),
        umbralMax: numONull(s.umbral_max),
        lecturas: num(s.lecturas),
        promedio: numONull(s.promedio),
        minimo: numONull(s.minimo),
        maximo: numONull(s.maximo),
        lecturasFueraDeRango: num(s.fuera),
        diasFueraDeRango: num(s.dias_fuera),
        ultimaLectura: s.ultima as string | null,
        porDia: serie
          .filter((d) => Number(d.sensor_id) === Number(s.id))
          .map((d) => ({ dia: d.dia, promedio: num(d.promedio), minimo: num(d.minimo), maximo: num(d.maximo) })),
      })),
    };
  }
}
