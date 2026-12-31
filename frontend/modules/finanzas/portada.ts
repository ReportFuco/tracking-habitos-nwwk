import { addDays, formatMonth } from "@/lib/dates"
import { formatCLP } from "@/lib/format"
import type { AnaliticaResumenResponse, ResumenSemanalResponse } from "@/modules/finanzas/types/finanzas"

/** Lo que muestra el medidor de la portada: una etiqueta, una cifra y una frase que la explica. */
export interface LecturaPortada {
  etiqueta: string
  monto: number
  frase: string
  /** Porcentaje que queda (0 a 100): el arco se vacia a medida que se gasta. null = sin referencia. */
  queda: number | null
  excedido: boolean
}

const porcentaje = (parte: number, total: number) => Math.min(100, Math.max(0, (parte / total) * 100))

/** La semana en curso como respuesta a "cuanto puedo gastar hoy". */
export function leerSemana(resumen: ResumenSemanalResponse): LecturaPortada {
  const { meta_semanal: meta, gasto_semana: gastado, restante } = resumen
  if (!meta || restante === null) {
    return { etiqueta: "Esta semana llevas", monto: gastado, frase: "", queda: null, excedido: false }
  }
  if (restante < 0) {
    return {
      etiqueta: "Te pasaste por",
      monto: -restante,
      frase: `Llevas ${formatCLP(gastado)} de ${formatCLP(meta)}. El lunes partes de cero.`,
      queda: 0,
      excedido: true,
    }
  }
  const hoy = (resumen.disponible_hoy ?? 0) - (resumen.gasto_hoy ?? 0)
  const ultimoDia = resumen.dias_transcurridos >= 7
  return {
    etiqueta: hoy < 0 ? "Hoy te pasaste por" : "Hoy puedes gastar",
    monto: Math.abs(hoy),
    frase: ultimoDia
      ? `Último día: quedan ${formatCLP(restante)} de ${formatCLP(meta)}.`
      : `Te quedan ${formatCLP(restante)} hasta el domingo.`,
    queda: porcentaje(restante, meta),
    excedido: hoy < 0,
  }
}

/** El mes como "gastaste tanto de lo que entro". */
export function leerMes(resumen: AnaliticaResumenResponse): LecturaPortada {
  const { gasto_total: gastado, ingreso_total: entro, balance_total: balance } = resumen
  const base = { etiqueta: `Gastaste en ${formatMonth(resumen.year, resumen.month)}`, monto: gastado }
  if (entro <= 0) {
    return { ...base, frase: "No hay ingresos anotados este mes.", queda: null, excedido: false }
  }
  return {
    ...base,
    frase:
      balance < 0
        ? `Entraron ${formatCLP(entro)}: gastaste ${formatCLP(-balance)} de más.`
        : `Entraron ${formatCLP(entro)}: quedan ${formatCLP(balance)}.`,
    queda: porcentaje(balance, entro),
    excedido: balance < 0,
  }
}

export type EstadoDia = "futuro" | "bien" | "pasado" | "neutro"

export interface DiaPortada {
  fecha: string
  gasto: number
  estado: EstadoDia
  esHoy: boolean
}

/** Los siete dias contra la parte diaria de la meta. Sin meta no se juzga ninguno. */
export function leerDias(resumen: ResumenSemanalResponse): DiaPortada[] {
  const topeDiario = resumen.meta_semanal ? resumen.meta_semanal / 7 : null
  const hoy = resumen.es_semana_actual ? addDays(resumen.semana_inicio, resumen.dias_transcurridos - 1) : null
  return resumen.dias.map((dia) => ({
    fecha: dia.fecha,
    gasto: dia.gasto_total,
    esHoy: dia.fecha === hoy,
    estado: dia.es_futuro
      ? "futuro"
      : topeDiario === null
        ? "neutro"
        : dia.gasto_total > topeDiario
          ? "pasado"
          : "bien",
  }))
}
