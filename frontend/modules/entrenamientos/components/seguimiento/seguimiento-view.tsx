"use client"

import { useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { addDays, formatShortDate, startOfWeek, toLocalIsoDate } from "@/lib/dates"
import { getFriendlyErrorMessage } from "@/lib/error-messages"
import { cn } from "@/lib/utils"
import type { ModoCarga } from "@/modules/entrenamientos/api/seguimiento.api"
import {
  ETIQUETA_NIVEL,
  MapaCuerpo,
  MuestraNivel,
  formatearSeries,
} from "@/modules/entrenamientos/components/seguimiento/mapa-cuerpo"
import { DetalleZona, RANGO_NIVEL } from "@/modules/entrenamientos/components/seguimiento/detalle-zona"
import { NotasIA } from "@/modules/entrenamientos/components/seguimiento/notas-ia"
import { SeguimientoMovil } from "@/modules/entrenamientos/components/seguimiento/seguimiento-movil"
import { useCargaMuscular } from "@/modules/entrenamientos/hooks/useSeguimiento"
import { NIVELES_CARGA } from "@/modules/entrenamientos/schemas/seguimiento.schema"

export function SeguimientoView() {
  const [modo, setModo] = useState<ModoCarga>("7d")
  const hoy = toLocalIsoDate()
  const lunesActual = startOfWeek(hoy)
  const [lunes, setLunes] = useState(lunesActual)
  const { carga, cargando, refrescando, error } = useCargaMuscular(modo, lunes)
  const [seleccionada, setSeleccionada] = useState<string | null>(null)

  const zonas = useMemo(() => carga?.zonas ?? [], [carga])
  const trabajadas = useMemo(
    () => zonas.filter((zona) => zona.series > 0).sort((a, b) => b.series - a.series),
    [zonas],
  )
  const sinTrabajo = zonas.filter((zona) => zona.series === 0)
  const zonaActiva = zonas.find((zona) => zona.codigo === seleccionada) ?? trabajadas[0] ?? null
  const escala = Math.max(20, ...trabajadas.map((zona) => zona.series))

  const nombres = new Map(zonas.map((zona) => [zona.codigo, zona.nombre]))

  return (
    <>
    <SeguimientoMovil
      modo={modo}
      onModo={setModo}
      lunes={lunes}
      lunesActual={lunesActual}
      onLunes={setLunes}
      carga={carga}
      trabajadas={trabajadas}
      sinTrabajo={sinTrabajo}
      activa={zonaActiva ?? sinTrabajo[0] ?? null}
      nombres={nombres}
      onSeleccionar={setSeleccionada}
      refrescando={refrescando}
      error={error && !carga ? getFriendlyErrorMessage(error) : null}
    />

    {/* Con espacio de sobra (escritorio) todo cabe abierto a la vez. */}
    <div className="hidden flex-col gap-6 lg:flex">
      <section className="rounded-2xl bg-[color:var(--surface-lowest)] p-4 shadow-[var(--shadow-airy)] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="radiogroup"
            aria-label="Período"
            className="grid grid-cols-2 gap-1 rounded-xl bg-[color:var(--surface-low)] p-1 sm:w-80"
          >
            {(
              [
                { valor: "7d", etiqueta: "Últimos 7 días" },
                { valor: "semana", etiqueta: "Lun a dom" },
              ] as const
            ).map((opcion) => (
              <button
                key={opcion.valor}
                type="button"
                role="radio"
                aria-checked={modo === opcion.valor}
                onClick={() => setModo(opcion.valor)}
                className={cn(
                  "min-h-11 rounded-lg text-sm transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                  modo === opcion.valor
                    ? "bg-[color:var(--surface-lowest)] font-medium text-foreground shadow-[var(--shadow-airy)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opcion.etiqueta}
              </button>
            ))}
          </div>

          {modo === "semana" ? (
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-11 p-0"
                aria-label="Semana anterior"
                onClick={() => setLunes(addDays(lunes, -7))}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <p className="text-center text-sm font-medium tabular-nums">
                {formatShortDate(lunes)} – {formatShortDate(addDays(lunes, 6))}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-11 p-0"
                aria-label="Semana siguiente"
                disabled={lunes >= lunesActual}
                onClick={() => setLunes(addDays(lunes, 7))}
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Acumulado continuo hasta hoy, sin reinicio los lunes.
            </p>
          )}
        </div>

        {error && !carga ? (
          <p className="mt-6 text-sm text-[color:var(--destructive)]">{getFriendlyErrorMessage(error)}</p>
        ) : null}

        {cargando && !carga ? (
          <div className="mt-6 h-80 animate-pulse rounded-xl bg-[color:var(--surface-low)]" aria-hidden />
        ) : null}

        {carga ? (
          <div className={cn("mt-5 transition-opacity", refrescando && "opacity-70")}>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              <span className="font-semibold text-foreground">{carga.sesiones}</span>{" "}
              {carga.sesiones === 1 ? "sesión" : "sesiones"} ·{" "}
              <span className="font-semibold text-foreground">{carga.series_trabajo}</span> series de trabajo
            </p>

            <div className="mt-4 grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
              <MapaCuerpo
                zonas={zonas}
                seleccionada={zonaActiva?.codigo ?? null}
                onSeleccionar={setSeleccionada}
              />
              {zonaActiva ? <DetalleZona zona={zonaActiva} /> : null}
            </div>

            <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2" aria-label="Niveles de carga">
              {NIVELES_CARGA.map((nivel) => (
                <li key={nivel} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MuestraNivel nivel={nivel} />
                  <span className="text-foreground">{ETIQUETA_NIVEL[nivel]}</span>
                  <span>{RANGO_NIVEL[nivel]}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Series efectivas por semana: cada serie de trabajo cuenta 1 para el músculo principal
              y 0,5 para los secundarios. Los calentamientos no cuentan.
            </p>
          </div>
        ) : null}
      </section>

      {carga ? (
        <section
          aria-labelledby="carga-por-musculo"
          className="rounded-2xl bg-[color:var(--surface-lowest)] p-4 shadow-[var(--shadow-airy)] sm:p-5"
        >
          <h2 id="carga-por-musculo" className="text-base font-semibold">
            Carga por músculo
          </h2>
          {trabajadas.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No hay series de trabajo en este período.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {trabajadas.map((zona) => (
                <li key={zona.codigo}>
                  <button
                    type="button"
                    onClick={() => setSeleccionada(zona.codigo)}
                    aria-pressed={zonaActiva?.codigo === zona.codigo}
                    className="flex w-full items-center gap-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <MuestraNivel nivel={zona.nivel} />
                    <span className="w-28 shrink-0 truncate text-sm font-medium sm:w-36">{zona.nombre}</span>
                    <span className="relative h-2 min-w-0 flex-1 rounded-sm bg-[color:var(--surface-low)]">
                      <span
                        className="absolute inset-y-0 left-0 rounded-sm"
                        style={{
                          width: `${Math.max(3, (zona.series / escala) * 100)}%`,
                          background: "var(--carga-3)",
                        }}
                      />
                    </span>
                    <span className="w-24 shrink-0 text-right text-sm tabular-nums">
                      <span className="font-semibold">{formatearSeries(zona.series)}</span>
                      <span className="text-xs text-muted-foreground"> · {ETIQUETA_NIVEL[zona.nivel]}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sinTrabajo.length > 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Sin trabajo:</span>{" "}
              {sinTrabajo.map((zona) => zona.nombre).join(", ")}.
            </p>
          ) : null}
        </section>
      ) : null}

      <section
        aria-labelledby="notas-ia"
        className="rounded-2xl bg-[color:var(--surface-lowest)] p-4 shadow-[var(--shadow-airy)] sm:p-5"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-[color:var(--module-entrenamientos)]" aria-hidden />
          <h2 id="notas-ia" className="text-base font-semibold">
            Notas de tu asistente
          </h2>
        </div>
        <NotasIA
          nombres={nombres}
          onSeleccionarZona={(codigo) => {
            setSeleccionada(codigo)
            window.scrollTo({ top: 0, behavior: "smooth" })
          }}
        />
      </section>
    </div>
    </>
  )
}
