import { Check, X } from "lucide-react"
import { formatShortDate } from "@/lib/dates"
import { formatCLP } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { DiaPortada } from "@/modules/finanzas/portada"

const LETRAS = ["L", "M", "X", "J", "V", "S", "D"]
const NOMBRES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

/** "Martes 29 dic: gastaste $31.000." */
export function fraseDia(dia: DiaPortada, indice: number) {
  const nombre = `${NOMBRES[indice]} ${formatShortDate(dia.fecha)}`
  return dia.gasto > 0 ? `${nombre}: gastaste ${formatCLP(dia.gasto)}.` : `${nombre}: sin gastos.`
}

/** Los siete dias como semaforo: visto si el dia cupo en la meta, cruz si se paso. */
export function DiasSemana({
  dias,
  elegido,
  onElegir,
}: {
  dias: DiaPortada[]
  elegido: string | null
  onElegir: (fecha: string | null) => void
}) {
  return (
    <div role="group" aria-label="Días de la semana" className="grid w-full shrink-0 grid-cols-7">
      {dias.map((dia, indice) => (
        <button
          key={dia.fecha}
          type="button"
          disabled={dia.estado === "futuro"}
          aria-pressed={dia.fecha === elegido}
          aria-label={`${fraseDia(dia, indice)}${dia.estado === "pasado" ? " Sobre tu meta diaria." : ""}`}
          onClick={() => onElegir(dia.fecha === elegido ? null : dia.fecha)}
          className="flex min-h-13 touch-manipulation flex-col items-center justify-center gap-1 rounded-lg transition active:scale-95 focus-visible:ring-2 focus-visible:ring-[color:var(--hero-accent)] focus-visible:outline-none motion-reduce:transition-none"
        >
          <span
            aria-hidden
            className={cn(
              "text-xs",
              dia.esHoy ? "font-bold text-[color:var(--hero-foreground)]" : "text-[color:var(--hero-muted)]",
            )}
          >
            {dia.esHoy ? "Hoy" : LETRAS[indice]}
          </span>
          <span
            aria-hidden
            className={cn(
              "flex size-6 items-center justify-center rounded-full",
              dia.estado === "bien" && "bg-[color:var(--hero-accent)] text-[color:var(--hero-accent-foreground)]",
              dia.estado === "pasado" && "bg-[color:var(--gasto)] text-[color:var(--gasto-on)]",
              dia.estado === "neutro" && "bg-[color:var(--hero-line)]",
              dia.estado === "futuro" && "border border-[color:var(--hero-bar)]",
              dia.fecha === elegido && "ring-2 ring-[color:var(--hero-foreground)] ring-offset-2 ring-offset-[color:var(--hero)]",
            )}
          >
            {dia.estado === "bien" ? <Check className="size-3.5" strokeWidth={3} /> : null}
            {dia.estado === "pasado" ? <X className="size-3.5" strokeWidth={3} /> : null}
          </span>
        </button>
      ))}
    </div>
  )
}
