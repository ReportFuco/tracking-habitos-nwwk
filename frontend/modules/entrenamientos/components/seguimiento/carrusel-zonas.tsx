"use client"

import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import {
  RANGO_NIVEL,
  fechaLocal,
} from "@/modules/entrenamientos/components/seguimiento/detalle-zona"
import {
  ETIQUETA_NIVEL,
  MuestraNivel,
  RELLENO_NIVEL,
  formatearSeries,
} from "@/modules/entrenamientos/components/seguimiento/mapa-cuerpo"
import type { ZonaCarga } from "@/modules/entrenamientos/schemas/seguimiento.schema"

// La barra llega a 24 series: deja ver el tramo optimo (10 a 20) y un poco de exceso.
const TOPE = 24
const ESPERA_REPOSO = 90

/**
 * Una ficha por musculo, deslizable, sincronizada con el cuerpo: deslizar cambia el musculo
 * marcado y tocar un musculo trae su ficha.
 */
export function CarruselZonas({
  zonas,
  activa,
  onSeleccionar,
  onAbrir,
}: {
  zonas: ZonaCarga[]
  activa: string
  onSeleccionar: (codigo: string) => void
  onAbrir: () => void
}) {
  const pista = useRef<HTMLDivElement | null>(null)
  const reposo = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Codigo que se eligio deslizando: la pista ya esta ahi, no hay que moverla.
  const elegidaDeslizando = useRef<string | null>(null)
  const montada = useRef(false)
  const orden = zonas.map((zona) => zona.codigo).join()

  useEffect(() => {
    const yaEsta = elegidaDeslizando.current === activa
    elegidaDeslizando.current = null
    const contenedor = pista.current
    const ficha = contenedor?.children[orden.split(",").indexOf(activa)] as HTMLElement | undefined
    if (yaEsta || !contenedor || !ficha) return

    const suave =
      montada.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    montada.current = true
    contenedor.scrollTo({
      left: ficha.offsetLeft - (contenedor.clientWidth - ficha.offsetWidth) / 2,
      behavior: suave ? "smooth" : "auto",
    })
  }, [activa, orden])

  useEffect(
    () => () => {
      if (reposo.current) clearTimeout(reposo.current)
    },
    [],
  )

  // Con el scroll quieto, y no en cada evento: al tocar un musculo lejano la pista pasa por
  // todas las fichas intermedias y no deben marcarse. (scrollend aun no esta en todo Safari.)
  const alDeslizar = () => {
    if (reposo.current) clearTimeout(reposo.current)
    reposo.current = setTimeout(() => {
      const contenedor = pista.current
      if (!contenedor || contenedor.clientWidth === 0) return
      const centro = contenedor.scrollLeft + contenedor.clientWidth / 2
      let cercana = 0
      let distancia = Infinity
      Array.from(contenedor.children).forEach((hijo, indice) => {
        const ficha = hijo as HTMLElement
        const d = Math.abs(ficha.offsetLeft + ficha.offsetWidth / 2 - centro)
        if (d < distancia) {
          distancia = d
          cercana = indice
        }
      })
      const codigo = zonas[cercana]?.codigo
      if (codigo && codigo !== activa) {
        elegidaDeslizando.current = codigo
        onSeleccionar(codigo)
      }
    }, ESPERA_REPOSO)
  }

  const zonaActiva = zonas.find((zona) => zona.codigo === activa)

  return (
    <section aria-label="Detalle por músculo" aria-roledescription="carrusel" className="-mx-4 shrink-0">
      <div
        ref={pista}
        onScroll={alDeslizar}
        className="relative flex snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain px-[7%] py-1 [scrollbar-width:none]"
      >
        {zonas.map((zona, indice) => {
          const esActiva = zona.codigo === activa
          return (
            <div
              key={zona.codigo}
              role="group"
              aria-roledescription="ficha"
              aria-label={`${indice + 1} de ${zonas.length}`}
              className="w-full shrink-0 snap-center"
            >
              <button
                type="button"
                onClick={() => (esActiva ? onAbrir() : onSeleccionar(zona.codigo))}
                className={cn(
                  "w-full touch-manipulation rounded-2xl bg-[color:var(--surface-lowest)] p-4 text-left shadow-[var(--shadow-airy)] transition duration-300 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.98] motion-reduce:transition-none",
                  !esActiva && "scale-[0.95] opacity-55",
                )}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="truncate text-lg font-semibold">{zona.nombre}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
                    <MuestraNivel nivel={zona.nivel} />
                    {ETIQUETA_NIVEL[zona.nivel]}
                  </span>
                </span>

                <span className="mt-2 flex items-end justify-between gap-3">
                  <span className="font-display text-4xl leading-none tabular-nums">
                    {formatearSeries(zona.series)}
                    <span className="ml-1.5 font-sans text-sm font-normal text-muted-foreground">series</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {zona.ultima_vez ? `Última vez ${fechaLocal(zona.ultima_vez)}` : "Aún nada"}
                  </span>
                </span>

                <span aria-hidden className="relative mt-3 block h-2.5 overflow-hidden rounded-sm bg-[color:var(--surface-low)]">
                  <span
                    className="absolute inset-y-0 bg-foreground/12"
                    style={{ left: `${(10 / TOPE) * 100}%`, width: `${(10 / TOPE) * 100}%` }}
                  />
                  <span
                    className="absolute inset-0 origin-left rounded-sm transition-transform duration-500 ease-out motion-reduce:transition-none"
                    style={{
                      background: RELLENO_NIVEL[zona.nivel],
                      transform: `scaleX(${esActiva ? Math.min(1, zona.series / TOPE) : 0})`,
                    }}
                  />
                </span>
                <span
                  className="mt-1 block text-center text-[11px] text-muted-foreground"
                  style={{ marginLeft: `${(10 / TOPE) * 100}%`, width: `${(10 / TOPE) * 100}%` }}
                >
                  meta {RANGO_NIVEL.optimo}
                </span>
              </button>
            </div>
          )
        })}
      </div>
      <p role="status" className="sr-only">
        {zonaActiva
          ? `${zonaActiva.nombre}: ${formatearSeries(zonaActiva.series)} series, ${ETIQUETA_NIVEL[zonaActiva.nivel]}`
          : ""}
      </p>
    </section>
  )
}
