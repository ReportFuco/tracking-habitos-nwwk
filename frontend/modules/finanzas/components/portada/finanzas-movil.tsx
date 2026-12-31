"use client"

import Link from "next/link"
import { useState } from "react"
import {
  ArrowDownLeft,
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  HandCoins,
  Landmark,
  Plus,
  RefreshCw,
  Tags,
  Target,
  type LucideIcon,
} from "lucide-react"
import { BarList } from "@/components/charts/bar-list"
import { ColumnChart } from "@/components/charts/column-chart"
import { MenuList, MenuRow } from "@/components/shell/menu-group"
import { Hoja } from "@/components/ui/hoja"
import { formatMonth } from "@/lib/dates"
import { formatCLP, formatCLPCompact } from "@/lib/format"
import { cn } from "@/lib/utils"
import { DiasSemana, fraseDia } from "@/modules/finanzas/components/portada/dias-semana"
import { Medidor } from "@/modules/finanzas/components/portada/medidor"
import { usePeriodoMensual } from "@/modules/finanzas/components/periodo-selector"
import { SaldoCuentas } from "@/modules/finanzas/components/saldo-cuentas"
import {
  useAnaliticaDistribucionCategorias,
  useAnaliticaResumen,
  useAnaliticaTendencia,
  useFinanzas,
  useResumenSemanal,
} from "@/modules/finanzas/hooks/useFinanzas"
import { leerDias, leerMes, leerSemana } from "@/modules/finanzas/portada"
import { resumirSaldos } from "@/modules/finanzas/saldo"
import type { ResumenSemanalResponse } from "@/modules/finanzas/types/finanzas"

type Vista = "semana" | "mes"
type HojaAbierta = "saldo" | "categorias" | "mas" | null

const VISTAS = [
  { valor: "semana", etiqueta: "Semana" },
  { valor: "mes", etiqueta: "Mes" },
] as const

const foco = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
const tocable = `touch-manipulation transition active:scale-[0.98] motion-reduce:transition-none ${foco}`

/**
 * Portada de finanzas en el telefono: una sola pantalla. Arriba, cuanto se puede gastar;
 * abajo, lo que hay y en que se va. El detalle sube en una hoja.
 */
export function FinanzasMovil() {
  const [vista, setVista] = useState<Vista>("semana")
  const [hoja, setHoja] = useState<HojaAbierta>(null)
  const [diaElegido, setDiaElegido] = useState<string | null>(null)
  const { periodo, esMesActual, mover } = usePeriodoMensual()
  const semanaQuery = useResumenSemanal()
  const mesQuery = useAnaliticaResumen(periodo)
  const categoriasQuery = useAnaliticaDistribucionCategorias({ ...periodo, tipo_movimiento: "gasto" })
  const { cuentas } = useFinanzas()

  const esSemana = vista === "semana"
  const semana = semanaQuery.data
  const query = esSemana ? semanaQuery : mesQuery
  const lectura = esSemana ? (semana ? leerSemana(semana) : null) : mesQuery.data ? leerMes(mesQuery.data) : null
  const dias = semana ? leerDias(semana) : []
  const indiceDia = dias.findIndex((dia) => dia.fecha === diaElegido)
  const sinMeta = esSemana && semana !== undefined && !semana.meta_semanal
  const frase = esSemana && indiceDia >= 0 ? fraseDia(dias[indiceDia], indiceDia) : lectura?.frase

  const saldos = resumirSaldos(cuentas)
  const principal = esSemana
    ? semana?.categorias.find((categoria) => categoria.total > 0)
    : categoriasQuery.data?.items.reduce<{ categoria: string; total: number } | undefined>(
        (mayor, item) => (item.total > (mayor?.total ?? 0) ? item : mayor),
        undefined,
      )
  const cerrar = () => setHoja(null)

  return (
    <div className="flex h-[calc(100dvh-var(--app-header-h)-env(safe-area-inset-bottom)-7.25rem)] min-h-[32rem] flex-col gap-2.5 lg:hidden">
      <header className="flex shrink-0 items-center justify-between gap-3">
        <h1 className="font-display text-2xl leading-none">Finanzas</h1>
        <div
          role="radiogroup"
          aria-label="Período"
          className="relative grid w-44 grid-cols-2 rounded-xl bg-[color:var(--surface-low)] p-1"
        >
          <span
            aria-hidden
            className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-[color:var(--surface-lowest)] shadow-[var(--shadow-airy)] transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: esSemana ? "none" : "translateX(100%)" }}
          />
          {VISTAS.map((opcion) => (
            <button
              key={opcion.valor}
              type="button"
              role="radio"
              aria-checked={vista === opcion.valor}
              onClick={() => setVista(opcion.valor)}
              className={cn(
                "relative min-h-11 touch-manipulation rounded-lg text-sm transition-colors",
                foco,
                vista === opcion.valor ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {opcion.etiqueta}
            </button>
          ))}
        </div>
      </header>

      <section
        aria-label={esSemana ? "Esta semana" : `${formatMonth(periodo.year, periodo.month)} ${periodo.year}`}
        className="flex min-h-0 flex-1 flex-col items-center gap-2 rounded-2xl bg-[color:var(--hero)] px-4 pt-4 pb-3 text-[color:var(--hero-foreground)]"
      >
        {query.isError && !query.data ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm">
            <p>No pudimos cargar tus gastos.</p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4"
            >
              <RefreshCw className="size-4" aria-hidden />
              Reintentar
            </button>
          </div>
        ) : (
          <>
            <Medidor lectura={lectura} />
            {sinMeta ? (
              <Link
                href="/app/finanzas/metas"
                className="flex min-h-11 shrink-0 items-center text-sm font-semibold underline underline-offset-4"
              >
                Fija tu meta y te digo cuánto gastar
              </Link>
            ) : (
              <p aria-live="polite" className="flex min-h-10 shrink-0 items-center text-center text-sm text-balance">
                {frase}
              </p>
            )}
            {esSemana ? (
              semana ? (
                <DiasSemana dias={dias} elegido={diaElegido} onElegir={setDiaElegido} />
              ) : (
                <span aria-hidden className="h-13 shrink-0" />
              )
            ) : (
              <div className="flex h-13 w-full shrink-0 items-center justify-between">
                <FlechaMes etiqueta="Mes anterior" icono={ChevronLeft} onClick={() => mover(-1)} />
                <p className="text-sm font-semibold first-letter:uppercase" aria-live="polite">
                  {formatMonth(periodo.year, periodo.month)} {periodo.year}
                </p>
                <FlechaMes etiqueta="Mes siguiente" icono={ChevronRight} onClick={() => mover(1)} disabled={esMesActual} />
              </div>
            )}
          </>
        )}
      </section>

      <div className="grid shrink-0 grid-cols-2 gap-2.5">
        <Ficha
          etiqueta="Tienes"
          valor={saldos.conSaldo > 0 ? formatCLP(saldos.disponible) : "Anota tu saldo"}
          onClick={() => setHoja("saldo")}
        />
        <Ficha
          etiqueta={principal ? `Más en ${principal.categoria}` : "En qué se va"}
          valor={principal ? formatCLP(principal.total) : "Sin gastos"}
          onClick={() => setHoja("categorias")}
        />
      </div>

      <div className="grid shrink-0 grid-cols-[3fr_2fr] gap-2.5">
        <Link
          href="/app/finanzas/registrar-movimiento"
          className={cn(
            "flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[color:var(--module-finanzas-fill)] font-semibold text-[color:var(--module-finanzas-on)]",
            tocable,
          )}
        >
          <Plus className="size-5" aria-hidden />
          Anotar gasto
        </Link>
        <Link
          href="/app/finanzas/registrar-movimiento?tipo=ingreso"
          className={cn(
            "flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[color:var(--surface-lowest)] text-sm font-semibold shadow-[var(--shadow-airy)]",
            tocable,
          )}
        >
          <ArrowDownLeft className="size-4 text-[color:var(--module-finanzas)]" aria-hidden />
          Ingreso
        </Link>
      </div>

      <nav aria-label="Secciones de finanzas" className="grid shrink-0 grid-cols-4">
        <Acceso href="/app/finanzas/movimientos" icono={ArrowLeftRight} etiqueta="Movimientos" />
        <Acceso href="/app/finanzas/deudas" icono={HandCoins} etiqueta="Deudas" />
        <Acceso href="/app/finanzas/metas" icono={Target} etiqueta="Metas" />
        <button type="button" onClick={() => setHoja("mas")} className={claseAcceso}>
          <Ellipsis className="size-5" aria-hidden />
          Más
        </button>
      </nav>

      <Hoja abierta={hoja === "saldo"} onCerrar={cerrar} titulo="Lo que tienes">
        <SaldoCuentas />
      </Hoja>

      <Hoja
        abierta={hoja === "categorias"}
        onCerrar={cerrar}
        titulo={esSemana ? "En qué se va la semana" : `En qué se fue ${formatMonth(periodo.year, periodo.month)}`}
      >
        {esSemana ? (
          <CategoriasSemana semana={semana} />
        ) : categoriasQuery.data?.items.length ? (
          <BarList
            label="Gasto por categoría"
            color="var(--gasto)"
            formatValue={formatCLP}
            items={categoriasQuery.data.items.map((item) => ({
              id: item.id_categoria,
              label: item.categoria,
              value: item.total,
              share: item.porcentaje_del_total,
            }))}
          />
        ) : (
          <p className="py-3 text-sm text-muted-foreground">
            {categoriasQuery.isError ? "No pudimos cargar las categorías." : categoriasQuery.data ? "Sin gastos este mes." : "Cargando…"}
          </p>
        )}
      </Hoja>

      <Hoja abierta={hoja === "mas"} onCerrar={cerrar} titulo="Más de finanzas">
        <div className="flex flex-col gap-5">
          <MenuList>
            <MenuRow href="/app/finanzas/semana" icon={CalendarDays} title="Semana a semana" module="finanzas" />
            <MenuRow href="/app/finanzas/cuentas" icon={Landmark} title="Cuentas" module="finanzas" />
            <MenuRow href="/app/finanzas/categorias" icon={Tags} title="Categorías" module="finanzas" />
          </MenuList>
          <UltimosMeses />
        </div>
      </Hoja>
    </div>
  )
}

const claseAcceso = `flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium ${tocable}`

function Acceso({ href, icono: Icono, etiqueta }: { href: string; icono: LucideIcon; etiqueta: string }) {
  return (
    <Link href={href} className={claseAcceso}>
      <Icono className="size-5" aria-hidden />
      {etiqueta}
    </Link>
  )
}

function FlechaMes({
  etiqueta,
  icono: Icono,
  onClick,
  disabled,
}: {
  etiqueta: string
  icono: LucideIcon
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      onClick={onClick}
      disabled={disabled}
      className="flex size-11 touch-manipulation items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-[color:var(--hero-accent)] focus-visible:outline-none disabled:opacity-30"
    >
      <Icono className="size-5" aria-hidden />
    </button>
  )
}

function Ficha({ etiqueta, valor, onClick }: { etiqueta: string; valor: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-16 min-w-0 items-center gap-1 rounded-xl bg-[color:var(--surface-lowest)] py-2.5 pr-2 pl-3.5 text-left shadow-[var(--shadow-airy)]",
        tocable,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-xs text-muted-foreground">{etiqueta}</span>
        <span className="truncate text-lg leading-tight font-bold tabular-nums">{valor}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  )
}

/** Cada categoria con lo gastado y, si tiene presupuesto, cuanto le queda. */
function CategoriasSemana({ semana }: { semana?: ResumenSemanalResponse }) {
  if (!semana?.categorias.length) {
    return <p className="py-3 text-sm text-muted-foreground">Sin gastos esta semana.</p>
  }
  return (
    <ul className="divide-y divide-border">
      {semana.categorias.map((categoria) => {
        const queda = categoria.presupuesto_semanal === null ? null : categoria.presupuesto_semanal - categoria.total
        return (
          <li key={categoria.id_categoria} className="flex min-h-14 items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate text-sm font-medium">{categoria.categoria}</span>
            <span className="flex shrink-0 flex-col items-end tabular-nums">
              <span className="font-semibold">{formatCLP(categoria.total)}</span>
              {queda !== null ? (
                <span className={cn("text-xs", queda < 0 ? "font-semibold text-[color:var(--gasto)]" : "text-muted-foreground")}>
                  {queda < 0 ? `${formatCLP(-queda)} de más` : `quedan ${formatCLP(queda)}`}
                </span>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function UltimosMeses() {
  const { data } = useAnaliticaTendencia(6)
  if (!data?.items.length) return null
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Últimos 6 meses</h3>
      <ColumnChart
        label="Ingresos y gastos de los últimos seis meses"
        height={170}
        series={[
          { key: "ingreso", label: "Ingresos", color: "var(--serie-ingreso)" },
          { key: "gasto", label: "Gastos", color: "var(--serie-gasto)" },
        ]}
        formatValue={formatCLP}
        formatTick={formatCLPCompact}
        data={data.items.map((item, indice, items) => ({
          id: item.label,
          label: formatMonth(item.year, item.month, "short"),
          fullLabel: `${formatMonth(item.year, item.month)} ${item.year}`,
          values: { ingreso: item.ingreso_total, gasto: item.gasto_total },
          current: indice === items.length - 1,
        }))}
      />
    </section>
  )
}
