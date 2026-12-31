import { AlertTriangle } from "lucide-react"
import { formatShortDate, toLocalIsoDate } from "@/lib/dates"
import {
  ETIQUETA_NIVEL,
  MuestraNivel,
  formatearSeries,
} from "@/modules/entrenamientos/components/seguimiento/mapa-cuerpo"
import type { NIVELES_CARGA, ZonaCarga } from "@/modules/entrenamientos/schemas/seguimiento.schema"

export const RANGO_NIVEL: Record<(typeof NIVELES_CARGA)[number], string> = {
  sin_trabajo: "0",
  bajo: "< 4",
  moderado: "4–10",
  optimo: "10–20",
  alto: "> 20",
}

export const fechaLocal = (valor: string) => formatShortDate(toLocalIsoDate(new Date(valor)))

export const formatearKg = (valor: number) =>
  `${Math.round(valor).toLocaleString("es-CL")} kg`

export function DetalleZona({ zona }: { zona: ZonaCarga }) {
  return (
    <article className="rounded-xl bg-[color:var(--surface-low)] p-4" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-label text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">Zona</p>
          <h3 className="mt-1 text-lg font-semibold">{zona.nombre}</h3>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-[color:var(--surface-lowest)] px-2 py-1 text-xs font-medium">
          <MuestraNivel nivel={zona.nivel} />
          {ETIQUETA_NIVEL[zona.nivel]}
          {zona.nivel === "alto" ? <AlertTriangle className="size-3.5" aria-label="Posible sobrecarga" /> : null}
        </span>
      </div>
      <p className="mt-3 font-display text-4xl leading-none tabular-nums">
        {formatearSeries(zona.series)}
        <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">series efectivas</span>
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Directas</dt>
          <dd className="font-semibold tabular-nums">{zona.directas}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Como secundario</dt>
          <dd className="font-semibold tabular-nums">{zona.indirectas}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Tonelaje</dt>
          <dd className="font-semibold tabular-nums">{zona.tonelaje > 0 ? formatearKg(zona.tonelaje) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Última vez</dt>
          <dd className="font-semibold">{zona.ultima_vez ? fechaLocal(zona.ultima_vez) : "—"}</dd>
        </div>
      </dl>
      {zona.ejercicios.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs text-muted-foreground">Ejercicios directos</p>
          <ul className="mt-1 space-y-0.5 text-sm">
            {zona.ejercicios.map((ejercicio) => (
              <li key={ejercicio} className="truncate">
                {ejercicio}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  )
}
