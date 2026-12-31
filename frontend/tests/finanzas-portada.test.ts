import { describe, expect, it } from "vitest"
import { formatCLP } from "@/lib/format"
import { leerDias, leerMes, leerSemana } from "@/modules/finanzas/portada"
import type { AnaliticaResumenResponse, ResumenSemanalResponse } from "@/modules/finanzas/types/finanzas"

const DIAS = [28, 29, 30, 31].map((d) => `2026-12-${d}`).concat(["2027-01-01", "2027-01-02", "2027-01-03"])

/** Semana del 28-12 vista el jueves 31, con lo gastado cada dia. */
const semana = (meta: number | null, gastos: number[]): ResumenSemanalResponse => {
  const gasto = gastos.reduce((suma, monto) => suma + monto, 0)
  const antes = gasto - gastos[3]
  return {
    semana_inicio: DIAS[0],
    semana_fin: DIAS[6],
    es_semana_actual: true,
    dias_transcurridos: 4,
    gasto_semana: gasto,
    gasto_hoy: gastos[3],
    promedio_diario: gasto / 4,
    proyeccion_semana: null,
    meta_semanal: meta,
    restante: meta === null ? null : meta - gasto,
    porcentaje_meta: meta === null ? null : (gasto / meta) * 100,
    disponible_hoy: meta === null ? null : Math.floor(Math.max(0, meta - antes) / 4),
    gasto_semana_anterior: 0,
    gasto_semana_anterior_misma_altura: 0,
    variacion_misma_altura: 0,
    variacion_misma_altura_pct: null,
    gasto_excluido: 0,
    dias: DIAS.map((fecha, i) => ({ fecha, gasto_total: gastos[i] ?? 0, es_futuro: i > 3 })),
    categorias: [],
    alertas: [],
  }
}

const mes = (entro: number, gastado: number) =>
  ({ year: 2026, month: 12, gasto_total: gastado, ingreso_total: entro, balance_total: entro - gastado }) as AnaliticaResumenResponse

describe("portada de finanzas: la semana", () => {
  it("descuenta lo de hoy del tope del dia", () => {
    const lectura = leerSemana(semana(70000, [10000, 10000, 10000, 4000]))
    expect(lectura).toMatchObject({ etiqueta: "Hoy puedes gastar", monto: 6000, excedido: false })
    expect(lectura.frase).toContain(formatCLP(36000))
    expect(lectura.queda).toBeCloseTo((36000 / 70000) * 100)
  })

  it("avisa si hoy se paso aunque a la semana le quede", () => {
    const lectura = leerSemana(semana(70000, [10000, 10000, 10000, 15000]))
    expect(lectura).toMatchObject({ etiqueta: "Hoy te pasaste por", monto: 5000, excedido: true })
    expect(lectura.queda).toBeGreaterThan(0)
  })

  it("pasada la meta dice por cuanto, no un disponible en cero", () => {
    expect(leerSemana(semana(90000, [234533, 31000, 130326, 0]))).toMatchObject({
      etiqueta: "Te pasaste por",
      monto: 305859,
      queda: 0,
      excedido: true,
    })
  })

  it("sin meta solo cuenta lo gastado", () => {
    expect(leerSemana(semana(null, [1000, 0, 0, 0]))).toMatchObject({ monto: 1000, queda: null, excedido: false })
    expect(leerDias(semana(null, [1000, 0, 0, 0]))[0].estado).toBe("neutro")
  })

  it("marca cada dia contra la parte diaria de la meta", () => {
    const dias = leerDias(semana(70000, [10000, 10001, 0, 0]))
    expect(dias.map((dia) => dia.estado)).toEqual(["bien", "pasado", "bien", "bien", "futuro", "futuro", "futuro"])
    expect(dias.filter((dia) => dia.esHoy).map((dia) => dia.fecha)).toEqual(["2026-12-31"])
  })
})

describe("portada de finanzas: el mes", () => {
  it("compara lo gastado con lo que entro", () => {
    expect(leerMes(mes(1000, 750))).toMatchObject({ monto: 750, queda: 25, excedido: false })
    expect(leerMes(mes(1000, 1200))).toMatchObject({ monto: 1200, queda: 0, excedido: true })
    expect(leerMes(mes(0, 500))).toMatchObject({ monto: 500, queda: null, excedido: false })
  })
})
