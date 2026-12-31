"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight, CircleHelp, List, Sparkles } from "lucide-react"
import { Hoja } from "@/components/ui/hoja"
import { addDays, formatShortDate } from "@/lib/dates"
import { cn } from "@/lib/utils"
import type { ModoCarga } from "@/modules/entrenamientos/api/seguimiento.api"
import { CarruselZonas } from "@/modules/entrenamientos/components/seguimiento/carrusel-zonas"
import { DetalleZona, RANGO_NIVEL } from "@/modules/entrenamientos/components/seguimiento/detalle-zona"
import {
  ETIQUETA_NIVEL,
  MapaCuerpo,
  MuestraNivel,
  RELLENO_NIVEL,
  formatearSeries,
} from "@/modules/entrenamientos/components/seguimiento/mapa-cuerpo"
import { NotasIA } from "@/modules/entrenamientos/components/seguimiento/notas-ia"
import { useSeguimientos } from "@/modules/entrenamientos/hooks/useSeguimiento"
import {
  NIVELES_CARGA,
  type CargaMuscular,
  type ZonaCarga,
} from "@/modules/entrenamientos/schemas/seguimiento.schema"

type HojaAbierta = "zona" | "lista" | "notas" | "ayuda" | null

const PERIODOS = [
  { valor: "7d", etiqueta: "7 días" },
  { valor: "semana", etiqueta: "Semana" },
] as const

const claseIcono =
  "flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg text-foreground transition active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-30 motion-reduce:transition-none"

const claseAcceso =
  "flex min-h-12 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[color:var(--surface-lowest)] text-sm font-semibold shadow-[var(--shadow-airy)] transition active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"

/**
 * Seguimiento en el telefono: una sola pantalla, sin desplazar. El cuerpo ocupa el alto que
 * sobra y su detalle va pegado debajo; lista, notas y ayuda suben en una hoja.
 */
export function SeguimientoMovil({
  modo,
  onModo,
  lunes,
  lunesActual,
  onLunes,
  carga,
  trabajadas,
  sinTrabajo,
  activa,
  nombres,
  onSeleccionar,
  refrescando,
  error,
}: {
  modo: ModoCarga
  onModo: (modo: ModoCarga) => void
  lunes: string
  lunesActual: string
  onLunes: (lunes: string) => void
  carga: CargaMuscular | null
  trabajadas: ZonaCarga[]
  sinTrabajo: ZonaCarga[]
  activa: ZonaCarga | null
  nombres: Map<string, string>
  onSeleccionar: (codigo: string) => void
  refrescando: boolean
  error: string | null
}) {
  const [hoja, setHoja] = useState<HojaAbierta>(null)
  const { seguimientos } = useSeguimientos()
  const cerrar = () => setHoja(null)
  const elegir = (codigo: string) => {
    onSeleccionar(codigo)
    cerrar()
  }
  const escala = Math.max(20, ...trabajadas.map((zona) => zona.series))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 lg:hidden">
      <div className="flex shrink-0 items-center gap-1">
        <div
          role="radiogroup"
          aria-label="Período"
          className="relative grid flex-1 grid-cols-2 rounded-xl bg-[color:var(--surface-low)] p-1"
        >
          <span
            aria-hidden
            className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-[color:var(--surface-lowest)] shadow-[var(--shadow-airy)] transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: modo === "semana" ? "translateX(100%)" : "none" }}
          />
          {PERIODOS.map((opcion) => (
            <button
              key={opcion.valor}
              type="button"
              role="radio"
              aria-checked={modo === opcion.valor}
              onClick={() => onModo(opcion.valor)}
              className={cn(
                "relative min-h-11 touch-manipulation rounded-lg text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                modo === opcion.valor ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {opcion.etiqueta}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Qué significan los colores" onClick={() => setHoja("ayuda")} className={claseIcono}>
          <CircleHelp className="size-5" aria-hidden />
        </button>
      </div>

      {modo === "semana" ? (
        <div className="ritmo-entrada flex shrink-0 items-center justify-between">
          <button type="button" aria-label="Semana anterior" onClick={() => onLunes(addDays(lunes, -7))} className={claseIcono}>
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <p className="text-sm font-semibold tabular-nums" aria-live="polite">
            {formatShortDate(lunes)} – {formatShortDate(addDays(lunes, 6))}
          </p>
          <button
            type="button"
            aria-label="Semana siguiente"
            disabled={lunes >= lunesActual}
            onClick={() => onLunes(addDays(lunes, 7))}
            className={claseIcono}
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {carga && activa ? (
        <>
          <MapaCuerpo
            ajustado
            zonas={carga.zonas}
            seleccionada={activa.codigo}
            onSeleccionar={onSeleccionar}
            className={cn("min-h-0 flex-1 transition-opacity", refrescando && "opacity-60")}
          />

          <CarruselZonas
            zonas={[...trabajadas, ...sinTrabajo]}
            activa={activa.codigo}
            onSeleccionar={onSeleccionar}
            onAbrir={() => setHoja("zona")}
          />

          <div className="grid shrink-0 grid-cols-2 gap-2.5">
            <button type="button" onClick={() => setHoja("lista")} className={claseAcceso}>
              <List className="size-4" aria-hidden />
              Ver todos
            </button>
            <button type="button" onClick={() => setHoja("notas")} className={claseAcceso}>
              <Sparkles className="size-4 text-[color:var(--module-entrenamientos)]" aria-hidden />
              Notas IA
              {seguimientos.length > 0 ? (
                <span className="flex min-w-5 items-center justify-center rounded-sm bg-foreground/8 px-1.5 text-[11px] tabular-nums">
                  {seguimientos.length}
                </span>
              ) : null}
            </button>
          </div>

          <Hoja abierta={hoja === "zona"} onCerrar={cerrar} titulo="Detalle">
            <DetalleZona zona={activa} />
          </Hoja>

          <Hoja
            abierta={hoja === "lista"}
            onCerrar={cerrar}
            titulo={`${carga.sesiones} ${carga.sesiones === 1 ? "sesión" : "sesiones"} · ${carga.series_trabajo} series`}
          >
            <ul className="divide-y divide-border">
              {trabajadas.map((zona) => (
                <li key={zona.codigo}>
                  <button
                    type="button"
                    onClick={() => elegir(zona.codigo)}
                    aria-pressed={zona.codigo === activa.codigo}
                    className="flex min-h-12 w-full touch-manipulation items-center gap-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <span className="w-28 shrink-0 truncate text-sm font-medium">{zona.nombre}</span>
                    <span aria-hidden className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-[color:var(--surface-low)]">
                      <span
                        className="block h-full rounded-sm"
                        style={{
                          width: `${Math.max(3, (zona.series / escala) * 100)}%`,
                          background: RELLENO_NIVEL[zona.nivel],
                        }}
                      />
                    </span>
                    <span className="w-9 shrink-0 text-right text-sm font-semibold tabular-nums">
                      {formatearSeries(zona.series)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {sinTrabajo.length > 0 ? (
              <>
                <h3 className="mt-4 text-sm font-semibold">Sin trabajo</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {sinTrabajo.map((zona) => (
                    <button
                      key={zona.codigo}
                      type="button"
                      onClick={() => elegir(zona.codigo)}
                      className="min-h-11 touch-manipulation rounded-lg bg-[color:var(--surface-low)] px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {zona.nombre}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </Hoja>
        </>
      ) : error ? null : (
        <div className="min-h-0 flex-1 animate-pulse rounded-2xl bg-[color:var(--surface-low)] motion-reduce:animate-none" aria-hidden />
      )}

      <Hoja abierta={hoja === "notas"} onCerrar={cerrar} titulo="Notas de tu asistente">
        <NotasIA nombres={nombres} onSeleccionarZona={elegir} />
      </Hoja>

      <Hoja abierta={hoja === "ayuda"} onCerrar={cerrar} titulo="Series por semana">
        <ul className="divide-y divide-border">
          {NIVELES_CARGA.map((nivel) => (
            <li key={nivel} className="flex min-h-11 items-center gap-3 text-sm">
              <MuestraNivel nivel={nivel} className="size-4" />
              <span className="flex-1 font-medium">{ETIQUETA_NIVEL[nivel]}</span>
              <span className="text-muted-foreground tabular-nums">{RANGO_NIVEL[nivel]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          Músculo principal suma 1, secundario 0,5. El calentamiento no cuenta.
        </p>
      </Hoja>
    </div>
  )
}
