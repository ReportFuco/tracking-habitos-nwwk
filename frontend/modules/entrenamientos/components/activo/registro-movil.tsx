"use client"

import Link from "next/link"
import { useEffect, useId, useRef, useState, type ComponentProps } from "react"
import { Check, ChevronLeft, CloudOff, Flame, LoaderCircle, Minus, Plus, Search } from "lucide-react"
import { Hoja } from "@/components/ui/hoja"
import { conComa, normalizarDecimal, normalizarEntero } from "@/lib/decimal"
import { cn } from "@/lib/utils"
import { EjercicioPicker } from "@/modules/entrenamientos/components/activo/ejercicio-picker"
import {
  PreguntaTipoSerie,
  useRegistroSerie,
  type SugerenciaSerie,
} from "@/modules/entrenamientos/components/activo/registro-serie"
import { SeriesSesion } from "@/modules/entrenamientos/components/activo/series-sesion"
import {
  ajustarValor,
  describirGrupoEjercicio,
  esConMancuernas,
  formatearPeso,
  rotuloPeso,
  textoNegativas,
} from "@/modules/entrenamientos/components/activo/shared"
import { EjercicioAnimacion, EjercicioMedia } from "@/modules/entrenamientos/components/ejercicio-media"
import { isSeriePendiente } from "@/modules/entrenamientos/offline/entrenamientos-offline"
import type { EjercicioUso } from "@/modules/entrenamientos/schemas/entrenamientos.schema"
import type {
  EjercicioResponse,
  Musculo,
  SerieFuerzaCreate,
  SerieFuerzaResponse,
} from "@/modules/entrenamientos/types/entrenamientos"

const tocable =
  "touch-manipulation transition active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"

const TUS_EJERCICIOS = 12

/**
 * Entreno activo en el telefono: una sola pantalla para usar con una mano entre series.
 * Arriba el ejercicio y lo que se lleva; abajo, al alcance del pulgar, peso, repeticiones y
 * guardar. Buscar un ejercicio y corregir series suben en una hoja.
 */
export function RegistroMovil({
  idEntreno,
  gimnasio,
  ejercicio,
  seriesEjercicio,
  sugerencia,
  recientes,
  usados,
  musculos,
  cargando,
  resumen,
  resumenAbierto,
  onResumen,
  reasignando,
  onCancelarReasignar,
  onSeleccionar,
  onAgregar,
  onTerminar,
}: {
  idEntreno: number
  gimnasio: string
  ejercicio: EjercicioResponse | null
  seriesEjercicio: SerieFuerzaResponse[]
  sugerencia: SugerenciaSerie
  recientes: EjercicioResponse[]
  usados: EjercicioUso[]
  musculos: Musculo[]
  cargando: boolean
  resumen: ComponentProps<typeof SeriesSesion>
  resumenAbierto: boolean
  onResumen: (abierto: boolean) => void
  /** Se busca a que ejercicio corresponde una serie ya guardada. */
  reasignando: boolean
  onCancelarReasignar: () => void
  onSeleccionar: (ejercicio: EjercicioResponse) => Promise<void>
  onAgregar: (payload: SerieFuerzaCreate) => Promise<boolean>
  onTerminar: () => void
}) {
  const [buscando, setBuscando] = useState(false)
  const total = resumen.series.length
  const buscar = () => setBuscando(true)

  const elegir = (elegido: EjercicioResponse) => {
    setBuscando(false)
    void onSeleccionar(elegido)
  }

  return (
    <div className="flex h-[calc(100dvh-var(--app-header-h)-env(safe-area-inset-bottom)-7.25rem)] min-h-[34.25rem] flex-col gap-2.5">
      <header className="flex shrink-0 items-center gap-1">
        <Link
          href="/app/entrenamientos"
          aria-label="Volver a entrenamientos"
          className={cn("-ml-2 flex size-11 shrink-0 items-center justify-center rounded-lg", tocable)}
        >
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{gimnasio}</h1>
        <button
          type="button"
          onClick={() => onResumen(true)}
          className={cn(
            "min-h-11 shrink-0 rounded-lg bg-[color:var(--surface-low)] px-3 text-sm font-semibold tabular-nums",
            tocable,
          )}
        >
          {total} {total === 1 ? "serie" : "series"}
        </button>
        <button
          type="button"
          onClick={onTerminar}
          disabled={resumen.submitting}
          className={cn("ml-1 min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-[color:var(--module-entrenamientos)]", tocable)}
        >
          Terminar
        </button>
      </header>

      {ejercicio ? (
        <>
          <CambioRapido actual={ejercicio} recientes={recientes} onElegir={elegir} onBuscar={buscar} />
          <Registro
            // Cada ejercicio parte con su propio estado en vez de heredar el anterior.
            key={ejercicio.id_ejercicio}
            idEntreno={idEntreno}
            ejercicio={ejercicio}
            series={seriesEjercicio}
            sugerencia={sugerencia}
            submitting={resumen.submitting}
            onAgregar={onAgregar}
            onVerSeries={() => onResumen(true)}
          />
        </>
      ) : (
        <Eleccion
          ejercicios={resumen.ejercicios}
          usados={usados}
          recientes={recientes}
          onElegir={elegir}
          onBuscar={buscar}
        />
      )}

      <Hoja
        alta
        abierta={buscando || reasignando}
        onCerrar={() => (reasignando ? onCancelarReasignar() : setBuscando(false))}
        titulo={reasignando ? "¿Qué ejercicio era?" : "Elige un ejercicio"}
      >
        <EjercicioPicker
          compacto
          ejercicios={resumen.ejercicios}
          musculos={musculos}
          cargando={cargando}
          recientes={recientes}
          usados={usados}
          onSeleccionar={elegir}
        />
      </Hoja>

      <Hoja abierta={resumenAbierto} onCerrar={() => onResumen(false)} titulo="Lo que llevas hoy">
        <SeriesSesion {...resumen} abiertas />
      </Hoja>
    </div>
  )
}

/** Sin ejercicio todavia: los propios a un toque y, si no esta, el buscador. */
function Eleccion({
  ejercicios,
  usados,
  recientes,
  onElegir,
  onBuscar,
}: {
  ejercicios: EjercicioResponse[]
  usados: EjercicioUso[]
  recientes: EjercicioResponse[]
  onElegir: (ejercicio: EjercicioResponse) => void
  onBuscar: () => void
}) {
  const propios = usados
    .slice(0, TUS_EJERCICIOS)
    .map((uso) => ({ uso, ejercicio: ejercicios.find((item) => item.id_ejercicio === uso.id_ejercicio) }))
    .filter((item): item is { uso: EjercicioUso; ejercicio: EjercicioResponse } => Boolean(item.ejercicio))

  return (
    <>
      <button
        type="button"
        onClick={onBuscar}
        className={cn(
          "flex min-h-24 shrink-0 items-center justify-between gap-3 rounded-2xl bg-[color:var(--hero)] px-4 text-left text-[color:var(--hero-foreground)]",
          tocable,
        )}
      >
        <span className="font-display text-xl leading-tight">
          {recientes.length > 0 ? "¿Qué viene ahora?" : "¿Con qué partes?"}
        </span>
        <span className="flex size-13 shrink-0 items-center justify-center rounded-xl bg-[color:var(--hero-accent)] text-[color:var(--hero-accent-foreground)]">
          <Search className="size-6" aria-hidden />
          <span className="sr-only">Buscar un ejercicio</span>
        </span>
      </button>
      {propios.length > 0 ? (
        <section aria-label="Tus ejercicios" className="flex min-h-0 flex-1 flex-col gap-2">
          <h2 className="shrink-0 text-sm font-semibold">Tus últimos ejercicios</h2>
          <ul className="-mx-4 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 pb-2">
            {propios.map(({ uso, ejercicio }) => (
              <li key={ejercicio.id_ejercicio}>
                <button
                  type="button"
                  onClick={() => onElegir(ejercicio)}
                  className={cn(
                    "flex min-h-16 w-full items-center gap-3 rounded-xl bg-[color:var(--surface-lowest)] p-2 pr-3 text-left shadow-[var(--shadow-airy)]",
                    tocable,
                  )}
                >
                  <EjercicioMedia src={ejercicio.url_imagen} alt="" size={48} />
                  <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-medium">{ejercicio.nombre}</span>
                  {uso.ultimo_peso != null && uso.ultimas_repeticiones != null ? (
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatearPeso(uso.ultimo_peso)} kg × {uso.ultimas_repeticiones}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

/** Los ejercicios de hoy a un toque, para alternar entre ellos, y el buscador. */
function CambioRapido({
  actual,
  recientes,
  onElegir,
  onBuscar,
}: {
  actual: EjercicioResponse
  recientes: EjercicioResponse[]
  onElegir: (ejercicio: EjercicioResponse) => void
  onBuscar: () => void
}) {
  const otros = recientes.filter((item) => item.id_ejercicio !== actual.id_ejercicio)

  return (
    <div className="flex shrink-0 gap-2">
      <button
        type="button"
        onClick={onBuscar}
        className={cn(
          "flex min-h-12 items-center gap-2 rounded-xl bg-foreground px-4 text-sm font-semibold text-background",
          otros.length > 0 ? "shrink-0" : "flex-1 justify-center",
          tocable,
        )}
      >
        <Search className="size-4" aria-hidden />
        {otros.length > 0 ? "Cambiar" : "Cambiar ejercicio"}
      </button>
      {otros.length > 0 ? (
        <ul
          aria-label="Ejercicios de hoy"
          className="-mr-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pr-4 [scrollbar-width:none]"
        >
          {otros.map((item) => (
            <li key={item.id_ejercicio} className="shrink-0">
              <button
                type="button"
                onClick={() => onElegir(item)}
                className={cn(
                  "flex h-12 w-40 items-center gap-2 rounded-xl bg-[color:var(--surface-lowest)] p-1 pr-2 text-left shadow-[var(--shadow-airy)]",
                  tocable,
                )}
              >
                <EjercicioMedia src={item.url_imagen} alt="" size={40} />
                <span className="line-clamp-2 min-w-0 text-xs leading-tight font-medium">{item.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Registro({
  idEntreno,
  ejercicio,
  series,
  sugerencia,
  submitting,
  onAgregar,
  onVerSeries,
}: {
  idEntreno: number
  ejercicio: EjercicioResponse
  series: SerieFuerzaResponse[]
  sugerencia: SugerenciaSerie
  submitting: boolean
  onAgregar: (payload: SerieFuerzaCreate) => Promise<boolean>
  onVerSeries: () => void
}) {
  const [guardadas, setGuardadas] = useState(0)
  const [avisando, setAvisando] = useState(false)
  const registro = useRegistroSerie({
    idEntreno,
    ejercicio,
    series,
    sugerencia,
    onAgregar,
    onGuardada: () => {
      setGuardadas((previo) => previo + 1)
      setAvisando(true)
    },
  })

  // El boton confirma un momento lo guardado y vuelve a ofrecer la serie siguiente.
  useEffect(() => {
    if (guardadas === 0) return
    const espera = setTimeout(() => setAvisando(false), 1400)
    return () => clearTimeout(espera)
  }, [guardadas])

  // La ultima serie siempre a la vista, aunque no quepan todas.
  const fila = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (fila.current) fila.current.scrollLeft = fila.current.scrollWidth
  }, [series.length])

  const mancuernas = esConMancuernas(ejercicio.equipamiento)
  const { peso, repeticiones, negativas, esCalentamiento } = registro
  const rotulo = rotuloPeso(mancuernas, peso)

  return (
    <form onSubmit={registro.enviar} className="ritmo-entrada flex min-h-0 flex-1 flex-col gap-2.5">
      <section className="flex min-h-39 flex-1 flex-col justify-between gap-3 rounded-2xl bg-[color:var(--hero)] p-3 text-[color:var(--hero-foreground)]">
        <div className="flex min-h-0 flex-1 items-center gap-3">
          <EjercicioAnimacion
            imagen={ejercicio.url_imagen}
            animacion={ejercicio.url_animacion}
            alt=""
            className="size-16 [@media(min-height:760px)]:size-24 [@media(min-height:840px)]:size-28 [@media(min-height:920px)]:size-32"
            priority
          />
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-3 text-lg leading-tight font-bold">{ejercicio.nombre}</h2>
            <p className="mt-1 truncate text-sm text-[color:var(--hero-muted)]">{describirGrupoEjercicio(ejercicio)}</p>
          </div>
        </div>
        {series.length > 0 ? (
          <button
            ref={fila}
            type="button"
            onClick={onVerSeries}
            aria-label={`Ver y corregir las ${series.length} series de este ejercicio`}
            className={cn(
              "-mx-3 flex min-h-14 shrink-0 items-center overflow-x-auto px-3 [scrollbar-width:none]",
              tocable,
            )}
          >
            {series.map((serie, indice) => (
              <span
                // Por posicion: confirmar una serie encolada no la vuelve a animar.
                key={indice}
                className="ritmo-entrada flex min-w-19 shrink-0 flex-col border-l border-[color:var(--hero-line)] px-3 text-left tabular-nums first:border-l-0 first:pl-0"
              >
                <span className="flex items-center gap-1 text-xs text-[color:var(--hero-muted)]">
                  {serie.es_calentamiento ? (
                    <>
                      <Flame className="size-3" aria-hidden />
                      Calent.
                    </>
                  ) : (
                    `Serie ${indice + 1}`
                  )}
                  {isSeriePendiente(serie) ? <CloudOff className="size-3" aria-label="Se sube con señal" /> : null}
                </span>
                <span className="text-base leading-tight font-bold whitespace-nowrap">
                  {formatearPeso(serie.cantidad_peso)} kg
                </span>
                <span className="text-sm leading-tight whitespace-nowrap">
                  {serie.repeticiones} reps{textoNegativas(serie.repeticiones_negativas)}
                </span>
              </span>
            ))}
          </button>
        ) : (
          <p className="flex min-h-11 shrink-0 items-center text-sm text-[color:var(--hero-muted)]">
            {sugerencia.cantidad_peso
              ? `La última vez: ${conComa(sugerencia.cantidad_peso)} kg × ${sugerencia.repeticiones}`
              : "Es tu primera vez con este ejercicio"}
          </p>
        )}
      </section>

      <Cifra
        etiqueta={mancuernas ? "Peso por mancuerna" : "Peso"}
        unidad={mancuernas && Number(peso) > 0 ? `kg · ${rotulo.sufijo}` : "kg"}
        valor={peso}
        paso={2.5}
        decimales
        disabled={submitting}
        onChange={registro.setPeso}
      />
      <Cifra
        etiqueta="Repeticiones"
        unidad="reps"
        valor={repeticiones}
        paso={1}
        minimo={1}
        disabled={submitting}
        onChange={registro.setRepeticiones}
      />

      <div className="grid shrink-0 grid-cols-2 gap-2.5">
        <button
          type="button"
          aria-pressed={esCalentamiento}
          disabled={submitting}
          onClick={() => registro.setEsCalentamiento(!esCalentamiento)}
          className={cn(
            "flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-medium",
            esCalentamiento ? "bg-foreground text-background" : "bg-[color:var(--surface-low)] text-muted-foreground",
            tocable,
          )}
        >
          <Flame className="size-4" aria-hidden />
          Calentamiento
        </button>
        <Negativas valor={negativas} disabled={submitting} onChange={registro.setNegativas} />
      </div>

      <button
        type="submit"
        disabled={submitting || !registro.puedeGuardar}
        className={cn(
          "flex min-h-14 shrink-0 items-center justify-center gap-2 rounded-xl bg-[color:var(--module-entrenamientos-fill)] text-base font-bold text-[color:var(--module-entrenamientos-on)] disabled:opacity-50",
          tocable,
        )}
      >
        {submitting ? (
          <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : avisando ? (
          <Check className="size-5" aria-hidden />
        ) : (
          <Plus className="size-5" aria-hidden />
        )}
        <span aria-live="polite">
          {submitting ? "Guardando…" : avisando ? "¡Guardada!" : `Guardar serie ${series.length + 1}`}
        </span>
      </button>

      <PreguntaTipoSerie {...registro.pregunta} mancuernas={mancuernas} submitting={submitting} />
    </form>
  )
}

/** Una cifra grande con menos y mas a los lados; al tocarla se escribe encima. */
function Cifra({
  etiqueta,
  unidad,
  valor,
  paso,
  minimo = 0,
  decimales = false,
  disabled,
  onChange,
}: {
  etiqueta: string
  unidad: string
  valor: string
  paso: number
  minimo?: number
  decimales?: boolean
  disabled: boolean
  onChange: (valor: string) => void
}) {
  const id = useId()
  const claseBoton = cn(
    "flex w-18 shrink-0 items-center justify-center rounded-lg bg-[color:var(--surface-low)] disabled:opacity-40",
    tocable,
  )

  return (
    <div
      role="group"
      aria-label={etiqueta}
      className="flex min-h-17 shrink-0 gap-1.5 rounded-xl bg-[color:var(--surface-lowest)] p-1.5 shadow-[var(--shadow-airy)]"
    >
      <button
        type="button"
        aria-label={`Bajar ${etiqueta.toLowerCase()}`}
        disabled={disabled}
        onClick={() => onChange(ajustarValor(valor, -paso, minimo))}
        className={claseBoton}
      >
        <Minus className="size-6" aria-hidden />
      </button>
      <label
        htmlFor={id}
        className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg focus-within:ring-2 focus-within:ring-ring"
      >
        <span className="sr-only">{etiqueta}</span>
        <input
          id={id}
          // De texto y no "number": ese tipo descarta la coma del teclado del iPhone.
          type="text"
          inputMode={decimales ? "decimal" : "numeric"}
          autoComplete="off"
          placeholder="0"
          value={conComa(valor)}
          disabled={disabled}
          onFocus={(evento) => evento.target.select()}
          onChange={(evento) =>
            onChange((decimales ? normalizarDecimal : normalizarEntero)(evento.target.value))
          }
          className="w-full bg-transparent text-center font-display text-3xl leading-none tabular-nums outline-none placeholder:text-muted-foreground"
        />
        <span className="mt-0.5 truncate text-xs text-muted-foreground">{unidad}</span>
      </label>
      <button
        type="button"
        aria-label={`Subir ${etiqueta.toLowerCase()}`}
        disabled={disabled}
        onClick={() => onChange(ajustarValor(valor, paso, minimo))}
        className={claseBoton}
      >
        <Plus className="size-6" aria-hidden />
      </button>
    </div>
  )
}

/** Casi siempre es cero: un boton, y solo al sumar aparece el contador. */
function Negativas({
  valor,
  disabled,
  onChange,
}: {
  valor: number
  disabled: boolean
  onChange: (valor: number) => void
}) {
  if (valor === 0) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(1)}
        className={cn(
          "flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-[color:var(--surface-low)] text-sm font-medium text-muted-foreground",
          tocable,
        )}
      >
        <Plus className="size-4" aria-hidden />
        Negativas
      </button>
    )
  }

  return (
    <div
      role="group"
      aria-label="Negativas"
      className="flex min-h-12 items-center justify-between rounded-xl bg-foreground text-background"
    >
      <button
        type="button"
        aria-label="Bajar negativas"
        disabled={disabled}
        onClick={() => onChange(valor - 1)}
        className={cn("flex size-12 items-center justify-center rounded-xl", tocable)}
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <span aria-live="polite" className="text-sm font-semibold tabular-nums">
        {valor} neg.
      </span>
      <button
        type="button"
        aria-label="Subir negativas"
        disabled={disabled || valor >= 50}
        onClick={() => onChange(valor + 1)}
        className={cn("flex size-12 items-center justify-center rounded-xl", tocable)}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  )
}
