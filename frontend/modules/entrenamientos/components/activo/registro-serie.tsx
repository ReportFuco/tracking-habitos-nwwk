"use client"

import { FormEvent, useEffect, useRef, useState } from "react"
import { CloudOff, LoaderCircle, Plus, Repeat } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { EjercicioAnimacion } from "@/modules/entrenamientos/components/ejercicio-media"
import {
  CampoNegativas,
  CampoNumerico,
  SelectorTipoSerie,
  convieneConfirmarCalentamiento,
  describirGrupoEjercicio,
  esConMancuernas,
  formatearPeso,
  rotuloPeso,
  textoNegativas,
} from "@/modules/entrenamientos/components/activo/shared"
import { isSeriePendiente } from "@/modules/entrenamientos/offline/entrenamientos-offline"
import type {
  EjercicioResponse,
  SerieFuerzaCreate,
  SerieFuerzaResponse,
} from "@/modules/entrenamientos/types/entrenamientos"

const BORRADOR_LS_KEY = "ritmo:borrador-serie"

type BorradorSerie = {
  idEntreno: number
  idEjercicio: number
  peso: string
  repeticiones: string
  esCalentamiento: boolean
  negativas: number
}

/**
 * Lo que esta escrito en el formulario, aunque no se haya guardado. Al volver a abrir la
 * app a mitad de una serie se retoma tal cual. Solo vale para el mismo entreno y
 * ejercicio: en otro caso manda la sugerencia (la ultima serie registrada).
 */
function leerBorrador(idEntreno: number, idEjercicio: number): BorradorSerie | null {
  try {
    const raw = localStorage.getItem(BORRADOR_LS_KEY)
    const borrador = raw ? (JSON.parse(raw) as BorradorSerie) : null
    return borrador?.idEntreno === idEntreno && borrador.idEjercicio === idEjercicio
      ? borrador
      : null
  } catch {
    return null
  }
}

function guardarBorrador(borrador: BorradorSerie) {
  try {
    localStorage.setItem(BORRADOR_LS_KEY, JSON.stringify(borrador))
  } catch {}
}

export type SugerenciaSerie = {
  cantidad_peso: string
  repeticiones: string
  es_calentamiento: boolean
}

type RegistroSerieArgs = {
  idEntreno: number
  ejercicio: EjercicioResponse
  /** Series de este ejercicio ya registradas en la sesion, en orden. */
  series: SerieFuerzaResponse[]
  sugerencia: SugerenciaSerie
  onAgregar: (payload: SerieFuerzaCreate) => Promise<boolean>
  onGuardada?: () => void
}

/** Estado y reglas del registro de una serie; lo comparten el telefono y el escritorio. */
export function useRegistroSerie({
  idEntreno,
  ejercicio,
  series,
  sugerencia,
  onAgregar,
  onGuardada,
}: RegistroSerieArgs) {
  // Se lee una vez al montar: el componente se monta por ejercicio (`key`).
  const [borrador] = useState(() => leerBorrador(idEntreno, ejercicio.id_ejercicio))
  const [peso, setPeso] = useState(borrador?.peso ?? sugerencia.cantidad_peso)
  const [repeticiones, setRepeticiones] = useState(
    borrador?.repeticiones ?? sugerencia.repeticiones,
  )
  const [esCalentamiento, setEsCalentamiento] = useState(
    borrador?.esCalentamiento ?? sugerencia.es_calentamiento,
  )
  // No se arrastra a la serie siguiente como el peso: las negativas son de la ultima.
  const [negativas, setNegativas] = useState(borrador?.negativas ?? 0)

  useEffect(() => {
    guardarBorrador({
      idEntreno,
      idEjercicio: ejercicio.id_ejercicio,
      peso,
      repeticiones,
      esCalentamiento,
      negativas,
    })
  }, [idEntreno, ejercicio.id_ejercicio, peso, repeticiones, esCalentamiento, negativas])
  // Se abre al guardar como calentamiento con mas peso que la serie anterior.
  const [preguntandoTipo, setPreguntandoTipo] = useState(false)
  const anterior = series.at(-1)

  const guardar = async (comoCalentamiento: boolean) => {
    setPreguntandoTipo(false)
    // El tipo elegido en la pregunta queda en el selector: la serie siguiente suele ser
    // igual, y si fue de trabajo no hay que volver a cambiarlo a mano.
    setEsCalentamiento(comoCalentamiento)

    const guardada = await onAgregar({
      id_ejercicio: ejercicio.id_ejercicio,
      es_calentamiento: comoCalentamiento,
      cantidad_peso: Number(peso),
      repeticiones: Number(repeticiones),
      repeticiones_negativas: negativas,
    })
    if (guardada) {
      setNegativas(0)
      onGuardada?.()
    }
  }

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()

    if (convieneConfirmarCalentamiento(esCalentamiento, Number(peso), anterior)) {
      setPreguntandoTipo(true)
      return
    }

    void guardar(esCalentamiento)
  }

  return {
    peso,
    setPeso,
    repeticiones,
    setRepeticiones,
    esCalentamiento,
    setEsCalentamiento,
    negativas,
    setNegativas,
    puedeGuardar: peso !== "" && repeticiones !== "" && Number(repeticiones) > 0,
    enviar,
    pregunta: {
      abierta: preguntandoTipo,
      peso,
      anterior,
      onElegir: guardar,
      onCerrar: () => setPreguntandoTipo(false),
    },
  }
}

/** Sale al guardar como calentamiento una serie mas pesada que la anterior. */
export function PreguntaTipoSerie({
  abierta,
  peso,
  anterior,
  mancuernas,
  submitting,
  onElegir,
  onCerrar,
}: {
  abierta: boolean
  peso: string
  anterior: SerieFuerzaResponse | undefined
  mancuernas: boolean
  submitting: boolean
  onElegir: (comoCalentamiento: boolean) => Promise<void>
  onCerrar: () => void
}) {
  return (
    <Dialog open={abierta} onOpenChange={(open) => !open && onCerrar()}>
      <DialogContent className="rounded-2xl border-0 bg-surface-lowest p-5 shadow-(--shadow-airy-lg) sm:max-w-md sm:rounded-3xl sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            Subiste a {formatearPeso(Number(peso))} kg{mancuernas ? " c/u" : ""}
          </DialogTitle>
          <DialogDescription className="text-sm leading-6 text-muted-foreground">
            La serie anterior fue de{" "}
            {anterior ? formatearPeso(anterior.cantidad_peso) : ""} kg y esta quedaría
            como calentamiento. ¿Qué tipo de serie es?
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button
            type="button"
            autoFocus
            disabled={submitting}
            onClick={() => void onElegir(false)}
            className="min-h-12 rounded-lg bg-[color:var(--module-entrenamientos)] text-[color:var(--module-entrenamientos-foreground)] hover:bg-[color:var(--module-entrenamientos)]/90"
          >
            De trabajo
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => void onElegir(true)}
            className="min-h-12 rounded-lg bg-surface-low text-foreground"
          >
            Sigue siendo calentamiento
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Registro de series de un ejercicio.
 *
 * La animacion preside el panel: es la referencia de como se ejecuta el movimiento y estar
 * mirandola mientras se carga la serie es justo lo que se pedia de esta pantalla.
 *
 * Tras guardar, el peso y las repeticiones se mantienen. Una rutina son varias series
 * iguales seguidas, asi que dejar los campos cargados convierte la segunda y la tercera en
 * un solo toque; cuando cambia la carga, los botones de mas y menos la ajustan.
 *
 * El componente se monta por ejercicio (`key`), asi que su estado nace del ultimo valor
 * conocido de ese ejercicio y no arrastra el del anterior.
 */
export function RegistroSerie({
  idEntreno,
  ejercicio,
  series,
  sugerencia,
  submitting,
  onAgregar,
  onCambiarEjercicio,
}: {
  idEntreno: number
  ejercicio: EjercicioResponse
  /** Series de este ejercicio ya registradas en la sesion, en orden. */
  series: SerieFuerzaResponse[]
  sugerencia: SugerenciaSerie
  submitting: boolean
  onAgregar: (payload: SerieFuerzaCreate) => Promise<boolean>
  onCambiarEjercicio: () => void
}) {
  const {
    peso,
    setPeso,
    repeticiones,
    setRepeticiones,
    esCalentamiento,
    setEsCalentamiento,
    negativas,
    setNegativas,
    puedeGuardar,
    enviar,
    pregunta,
  } = useRegistroSerie({ idEntreno, ejercicio, series, sugerencia, onAgregar })
  const tituloRef = useRef<HTMLHeadingElement | null>(null)

  useEffect(() => {
    tituloRef.current?.focus()
  }, [])

  const grupo = describirGrupoEjercicio(ejercicio)
  const mancuernas = esConMancuernas(ejercicio.equipamiento)
  const rotulo = rotuloPeso(mancuernas, peso)

  return (
    // clip y no hidden: hidden crea su propio scroll y anula el boton pegado abajo.
    <section className="overflow-clip rounded-2xl bg-surface-lowest shadow-(--shadow-airy-lg) sm:rounded-3xl">
      <form onSubmit={enviar} className="space-y-4 p-4 sm:space-y-5 sm:p-6">
        <div className="flex items-start gap-3 sm:gap-4">
          <EjercicioAnimacion
            imagen={ejercicio.url_imagen}
            animacion={ejercicio.url_animacion}
            alt={ejercicio.nombre}
            className="size-24 shrink-0 rounded-xl sm:size-32"
            priority
          />

          <div className="min-w-0 flex-1 sm:pt-1">
            <div className="flex items-center gap-2">
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-tertiary-foreground"
                style={{ background: "var(--module-entrenamientos)" }}
                aria-hidden
              >
                2
              </span>
              <p className="font-label text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                Registra tu serie
              </p>
            </div>
            <h2
              ref={tituloRef}
              tabIndex={-1}
              className="mt-2 line-clamp-2 text-base leading-tight font-semibold tracking-[-0.01em] text-foreground outline-none sm:text-xl"
            >
              {ejercicio.nombre}
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {grupo ? (
                <span
                  className="rounded-sm px-2.5 py-1 text-[11px] font-medium text-tertiary-foreground"
                  style={{ background: "var(--module-entrenamientos)" }}
                >
                  {grupo}
                </span>
              ) : null}
              {ejercicio.equipamiento ? (
                <span className="rounded-sm bg-surface-low px-2.5 py-1 text-[11px] text-muted-foreground">
                  {ejercicio.equipamiento}
                </span>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCambiarEjercicio}
              className="mt-1 min-h-11 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
            >
              <Repeat className="size-3.5" aria-hidden />
              Cambiar ejercicio
            </Button>
          </div>
        </div>

        {/* grid-cols-1 y no la columna implicita: esa es `auto` y crece hasta el ancho
            intrinseco del input numerico, empujando el boton + fuera de la tarjeta. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <CampoNumerico
            etiqueta={rotulo.etiqueta}
            sufijo={rotulo.sufijo}
            valor={peso}
            paso={2.5}
            decimales
            onChange={setPeso}
            disabled={submitting}
          />
          <CampoNumerico
            etiqueta="Repeticiones"
            valor={repeticiones}
            paso={1}
            minimo={1}
            onChange={setRepeticiones}
            disabled={submitting}
          />
        </div>

        <CampoNegativas valor={negativas} onChange={setNegativas} disabled={submitting} />

        <SelectorTipoSerie
          esCalentamiento={esCalentamiento}
          onChange={setEsCalentamiento}
          disabled={submitting}
        />

        {/* Pegado sobre la barra inferior: guardar es lo que mas se toca entre series y no
            deberia pedir scroll en ningun telefono. */}
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-10 rounded-xl bg-surface-low p-2 lg:bottom-4">
          <Button
            type="submit"
            disabled={submitting || !puedeGuardar}
            className="min-h-14 w-full rounded-lg bg-[color:var(--module-entrenamientos)] text-base text-[color:var(--module-entrenamientos-foreground)] shadow-(--shadow-airy) transition hover:bg-[color:var(--module-entrenamientos)]/90 motion-reduce:transition-none"
          >
            {submitting ? (
              <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : (
              <Plus className="size-5" aria-hidden />
            )}
            {submitting ? "Guardando serie..." : `Guardar serie ${series.length + 1}`}
          </Button>
        </div>

        {series.length > 0 ? (
          <div className="space-y-2" aria-live="polite">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-foreground">Series de este ejercicio</p>
              <span className="text-xs text-muted-foreground">
                {series.length} {series.length === 1 ? "guardada" : "guardadas"}
              </span>
            </div>
            {/* Solo lectura: editar y borrar viven en el resumen de la sesion, para que no
                haya dos caminos distintos que hagan lo mismo. */}
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
              {series.map((serie, indice) => (
                <span
                  // Por posicion: confirmar una serie encolada no la vuelve a animar.
                  key={indice}
                  className={`ritmo-entrada inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs ${
                    serie.es_calentamiento
                      ? "bg-surface-low text-muted-foreground"
                      : "bg-foreground/5 text-foreground"
                  }`}
                >
                  <span className="flex size-5 items-center justify-center rounded-md bg-surface-lowest font-label text-[10px] text-muted-foreground">
                    {indice + 1}
                  </span>
                  {formatearPeso(serie.cantidad_peso)} kg{mancuernas ? " c/u" : ""} ×{" "}
                  {serie.repeticiones}
                  {textoNegativas(serie.repeticiones_negativas)}
                  {isSeriePendiente(serie) ? (
                    <CloudOff
                      className="size-3 text-muted-foreground"
                      aria-label="Pendiente de enviar"
                    />
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </form>

      <PreguntaTipoSerie {...pregunta} mancuernas={mancuernas} submitting={submitting} />
    </section>
  )
}
