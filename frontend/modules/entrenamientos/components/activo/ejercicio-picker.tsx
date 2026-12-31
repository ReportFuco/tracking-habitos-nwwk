"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowRight, History, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { EjercicioMedia } from "@/modules/entrenamientos/components/ejercicio-media"
import {
  Chip,
  coincideBusqueda,
  describirGrupoEjercicio,
  normalizarTexto,
} from "@/modules/entrenamientos/components/activo/shared"
import { cn } from "@/lib/utils"
import type { EjercicioUso } from "@/modules/entrenamientos/schemas/entrenamientos.schema"
import type {
  EjercicioResponse,
  Musculo,
} from "@/modules/entrenamientos/types/entrenamientos"

// El catalogo son mas de mil ejercicios: pintarlos todos de golpe bloquea el hilo
// principal en el telefono. Se muestran de a tandas conforme el usuario baja.
const TAMANO_TANDA = 24

const describirUltimaCarga = (uso: EjercicioUso | undefined) => {
  if (!uso || uso.ultimo_peso == null || uso.ultimas_repeticiones == null) {
    return null
  }

  return `Última vez: ${uso.ultimo_peso.toLocaleString("es-CL")} kg × ${uso.ultimas_repeticiones}`
}

function TarjetaEjercicio({
  ejercicio,
  uso,
  onSeleccionar,
  priority,
}: {
  ejercicio: EjercicioResponse
  uso?: EjercicioUso
  onSeleccionar: (ejercicio: EjercicioResponse) => void
  priority: boolean
}) {
  const ultimaCarga = describirUltimaCarga(uso)

  return (
    <button
      type="button"
      onClick={() => onSeleccionar(ejercicio)}
      aria-label={`Elegir ${ejercicio.nombre}`}
      className="group flex min-h-20 w-full touch-manipulation items-center gap-3 rounded-xl bg-surface-lowest p-3 text-left shadow-(--shadow-airy) transition duration-200 hover:shadow-(--shadow-airy-lg) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <EjercicioMedia src={ejercicio.url_imagen} alt="" size={56} priority={priority} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="line-clamp-2 text-sm leading-snug font-medium text-foreground">
          {ejercicio.nombre}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {ultimaCarga ?? ejercicio.equipamiento ?? describirGrupoEjercicio(ejercicio)}
        </p>
      </div>
      <span
        className="flex size-10 shrink-0 items-center justify-center rounded-md text-[color:var(--module-entrenamientos)] transition-colors group-hover:bg-surface-low"
        aria-hidden
      >
        <ArrowRight className="size-4" />
      </span>
    </button>
  )
}

/**
 * Eleccion del ejercicio a registrar.
 *
 * Reemplaza a los dos desplegables encadenados que habia antes. El musculo pasa a ser una
 * fila de chips -- se ve de un vistazo que grupos hay y cuantos ejercicios tiene cada uno,
 * sin abrir nada -- y el ejercicio se elige por su imagen, que es como se reconoce un
 * movimiento cuando no se recuerda como se llama.
 *
 * De los mil ejercicios del catalogo cada persona hace unos pocos: esos van primero, con
 * la carga con la que se dejaron, y el resto del catalogo queda debajo.
 */
export function EjercicioPicker({
  ejercicios,
  musculos,
  cargando,
  recientes,
  usados,
  onSeleccionar,
  onCancelar,
  titulo,
  descripcion,
  compacto = false,
}: {
  ejercicios: EjercicioResponse[]
  musculos: Musculo[]
  cargando: boolean
  /** Ejercicios ya usados en esta sesion; volver a uno es el gesto mas repetido. */
  recientes: EjercicioResponse[]
  /** Ejercicios que el usuario ya registro alguna vez, del mas reciente al mas antiguo. */
  usados: EjercicioUso[]
  onSeleccionar: (ejercicio: EjercicioResponse) => void
  onCancelar?: () => void
  titulo?: string
  descripcion?: string
  /** Dentro de una hoja: solo buscador y filtros, fijos arriba, y la lista. */
  compacto?: boolean
}) {
  const [busqueda, setBusqueda] = useState("")
  const [idMusculo, setIdMusculo] = useState<number | null>(null)
  const [tanda, setTanda] = useState({ clave: "", visibles: TAMANO_TANDA })

  const centinela = useRef<HTMLDivElement | null>(null)

  // Solo se ofrecen los grupos que tienen ejercicios cargados: un chip que no devuelve
  // nada al tocarlo es una promesa rota.
  const gruposConEjercicios = useMemo(() => {
    const conteo = new Map<number, number>()

    for (const ejercicio of ejercicios) {
      if (ejercicio.id_musculo != null) {
        conteo.set(ejercicio.id_musculo, (conteo.get(ejercicio.id_musculo) ?? 0) + 1)
      }
    }

    return musculos
      .filter((musculo) => musculo.activo && conteo.has(musculo.id_musculo))
      .map((musculo) => ({ musculo, total: conteo.get(musculo.id_musculo) ?? 0 }))
  }, [ejercicios, musculos])

  const termino = normalizarTexto(busqueda)

  const filtrados = useMemo(() => {
    if (idMusculo === null && !termino) {
      return ejercicios
    }

    return ejercicios.filter((ejercicio) => {
      if (idMusculo !== null && ejercicio.id_musculo !== idMusculo) {
        return false
      }

      if (!termino) {
        return true
      }

      // El catalogo guarda el nombre original en ingles: buscar "bench press" tiene que
      // encontrar "Press de banca con barra".
      return coincideBusqueda(termino, [
        ejercicio.nombre,
        ejercicio.nombre_original,
        ejercicio.equipamiento,
        ejercicio.musculo_nombre,
        ejercicio.subcategoria_nombre,
      ])
    })
  }, [ejercicios, idMusculo, termino])

  const usoPorId = useMemo(
    () => new Map(usados.map((uso, indice) => [uso.id_ejercicio, { uso, indice }])),
    [usados],
  )

  // Los propios van en el orden de `usados` (el mas reciente primero); el resto conserva
  // el orden alfabetico del catalogo.
  const { propios, resto } = useMemo(() => {
    const propios: EjercicioResponse[] = []
    const resto: EjercicioResponse[] = []

    for (const ejercicio of filtrados) {
      ;(usoPorId.has(ejercicio.id_ejercicio) ? propios : resto).push(ejercicio)
    }

    propios.sort(
      (a, b) =>
        (usoPorId.get(a.id_ejercicio)?.indice ?? 0) - (usoPorId.get(b.id_ejercicio)?.indice ?? 0),
    )

    return { propios, resto }
  }, [filtrados, usoPorId])

  // Cuantos se muestran va atado a los filtros con los que se conto: si cambian, el valor
  // guardado deja de aplicar y se vuelve a la primera tanda sin un efecto que recorte la
  // lista en un segundo render.
  const clave = `${idMusculo ?? ""}|${termino}`
  const visibles = tanda.clave === clave ? tanda.visibles : TAMANO_TANDA

  useEffect(() => {
    const nodo = centinela.current

    if (!nodo || visibles >= resto.length) {
      return
    }

    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas[0]?.isIntersecting) {
          setTanda({ clave, visibles: visibles + TAMANO_TANDA })
        }
      },
      // Se adelanta a que el centinela entre en pantalla para que la lista no se corte.
      { rootMargin: "600px" },
    )

    observador.observe(nodo)
    return () => observador.disconnect()
  }, [clave, visibles, resto.length])

  const mostrados = resto.slice(0, visibles)
  const hayFiltro = idMusculo !== null || termino !== ""

  return (
    <section
      className={cn(
        !compacto &&
          "overflow-hidden rounded-2xl bg-surface-lowest shadow-(--shadow-airy-lg) sm:rounded-3xl",
      )}
    >
      <div className={compacto ? "space-y-4" : "space-y-5 p-4 sm:p-6"}>
        {compacto ? null : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-tertiary-foreground"
                style={{ background: "var(--module-entrenamientos)" }}
                aria-hidden
              >
                1
              </span>
              <p className="font-label text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                Elige un ejercicio
              </p>
            </div>
            <h2 className="mt-2 text-lg font-semibold tracking-[-0.01em] text-foreground sm:text-xl">
              {titulo}
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">{descripcion}</p>
          </div>
          {onCancelar ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancelar}
              className="min-h-11 shrink-0 rounded-sm px-4"
            >
              Cancelar
            </Button>
          ) : null}
        </div>
        )}

        {!compacto && recientes.length > 0 ? (
          <div className="space-y-2.5 rounded-xl bg-surface-low p-3 sm:p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <History className="size-4 text-[color:var(--module-entrenamientos)]" aria-hidden />
              Repetir un ejercicio de esta sesión
            </p>
            {/* Scroll horizontal en vez de envolver: no empuja el catalogo hacia abajo. */}
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:-mx-4 sm:px-4">
              {recientes.map((ejercicio) => (
                <button
                  key={ejercicio.id_ejercicio}
                  type="button"
                  onClick={() => onSeleccionar(ejercicio)}
                  aria-label={`Volver a registrar ${ejercicio.nombre}`}
                  className="flex w-44 shrink-0 touch-manipulation items-center gap-2.5 rounded-lg bg-surface-lowest p-2 text-left shadow-(--shadow-airy) transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <EjercicioMedia src={ejercicio.url_imagen} alt="" size={44} />
                  <span className="line-clamp-2 text-xs leading-snug font-medium text-foreground">
                    {ejercicio.nombre}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div
          className={
            compacto
              ? "sticky top-0 z-10 -mx-4 space-y-2.5 bg-surface-lowest px-4 pt-1 pb-2"
              : "space-y-5"
          }
        >
        <div className="space-y-2">
          <label
            htmlFor="buscar-ejercicio-activo"
            className={compacto ? "sr-only" : "text-sm font-medium text-foreground"}
          >
            Buscar en el catálogo
          </label>
          <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id="buscar-ejercicio-activo"
            type="search"
            inputMode="search"
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
            placeholder="Buscar ejercicio o equipo..."
            className="h-13 w-full rounded-lg border-0 bg-surface-low pr-11 pl-11 [&::-webkit-search-cancel-button]:hidden text-base text-foreground outline-none transition motion-reduce:transition-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring sm:text-sm"
          />
          {busqueda ? (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              aria-label="Limpiar búsqueda"
              className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
          </div>
        </div>

        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6"
          aria-label="Filtrar por grupo muscular"
        >
          <Chip activo={idMusculo === null} onClick={() => setIdMusculo(null)}>
            Todos
          </Chip>
          {gruposConEjercicios.map(({ musculo, total }) => (
            <Chip
              key={musculo.id_musculo}
              activo={idMusculo === musculo.id_musculo}
              onClick={() =>
                setIdMusculo(idMusculo === musculo.id_musculo ? null : musculo.id_musculo)
              }
            >
              {musculo.nombre}
              <span
                className={
                  idMusculo === musculo.id_musculo
                    ? "text-[11px] opacity-70"
                    : "text-[11px] text-muted-foreground/60"
                }
              >
                {total}
              </span>
            </Chip>
          ))}
        </div>

        </div>

        <div
          className={cn("flex items-center justify-between gap-3", compacto && "sr-only")}
          aria-live="polite"
        >
          <p className="text-sm font-medium text-foreground">
            {hayFiltro ? "Resultados" : "Todos los ejercicios"}
          </p>
          <span className="text-xs text-muted-foreground">
            {filtrados.length} {filtrados.length === 1 ? "ejercicio" : "ejercicios"}
          </span>
        </div>

        {cargando && ejercicios.length === 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, indice) => (
              <div
                key={indice}
                className="flex min-h-18 items-center gap-3 rounded-xl bg-surface-lowest p-2.5 shadow-(--shadow-airy)"
              >
                <Skeleton className="size-13 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filtrados.length === 0 ? (
          <div className="rounded-xl bg-surface-low p-6 text-center">
            <p className="text-sm text-muted-foreground">
              Ningún ejercicio coincide con la búsqueda.
            </p>
            {hayFiltro ? (
              <Button
                variant="ghost"
                className="mt-2 min-h-11"
                onClick={() => {
                  setBusqueda("")
                  setIdMusculo(null)
                }}
              >
                Limpiar filtros
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            {propios.length > 0 ? (
              <div className="space-y-2">
                <p className="font-label text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  Tus ejercicios
                </p>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                  {propios.map((ejercicio, indice) => (
                    <TarjetaEjercicio
                      key={ejercicio.id_ejercicio}
                      ejercicio={ejercicio}
                      uso={usoPorId.get(ejercicio.id_ejercicio)?.uso}
                      onSeleccionar={onSeleccionar}
                      priority={indice < 4}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {resto.length > 0 ? (
              <div className="space-y-2">
                {propios.length > 0 ? (
                  <p className="font-label text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                    {hayFiltro ? "Más del catálogo" : "Resto del catálogo"}
                  </p>
                ) : null}
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                  {mostrados.map((ejercicio, indice) => (
                    <TarjetaEjercicio
                      key={ejercicio.id_ejercicio}
                      ejercicio={ejercicio}
                      onSeleccionar={onSeleccionar}
                      // Las primeras entran con la pagina; el resto al acercarse.
                      priority={propios.length === 0 && indice < 4}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            <div ref={centinela} aria-hidden className="h-px" />
          </>
        )}
      </div>
    </section>
  )
}
