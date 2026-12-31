import { formatCLP } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { LecturaPortada } from "@/modules/finanzas/portada"

const ARCO = "M 14 104 A 86 86 0 0 1 186 104"

/** Medidor de media luna: parte lleno y se vacia con cada gasto. La cifra va al centro. */
export function Medidor({ lectura }: { lectura: LecturaPortada | null }) {
  const queda = lectura?.queda ?? null
  const largo = lectura && formatCLP(lectura.monto).length > 9

  return (
    // El arco toma el mayor ancho que cabe en el espacio libre y la cifra escala con el.
    <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">
      <div className="relative w-(--ancho) [--ancho:min(100cqw,178cqh,21rem)]">
        <svg viewBox="0 0 200 112" className="block w-full" aria-hidden>
          <path d={ARCO} fill="none" strokeWidth="14" strokeLinecap="round" className="stroke-[color:var(--hero-line)]" />
          {queda !== null ? (
            <path
              d={ARCO}
              pathLength={100}
              fill="none"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray="100 200"
              strokeDashoffset={100 - (lectura?.excedido && queda === 0 ? 100 : queda)}
              className={cn(
                "transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none",
                lectura?.excedido
                  ? "stroke-[color:var(--gasto)] dark:stroke-[color:var(--hero-accent)]"
                  : "stroke-[color:var(--hero-accent)]",
                // Un trazo de largo cero con punta redonda igual dibuja un punto.
                queda === 0 && !lectura?.excedido && "opacity-0",
              )}
            />
          ) : null}
        </svg>
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-[calc(var(--ancho)*0.012)] text-center">
          {lectura ? (
            <>
              <p className="text-[length:clamp(0.75rem,calc(var(--ancho)*0.043),0.9rem)] text-[color:var(--hero-muted)] first-letter:uppercase">{lectura.etiqueta}</p>
              <p
                key={lectura.monto}
                className={cn(
                  "ritmo-entrada font-display leading-none tabular-nums text-[color:var(--hero-accent)]",
                  largo ? "text-[length:calc(var(--ancho)*0.084)]" : "text-[length:calc(var(--ancho)*0.1)]",
                )}
              >
                {formatCLP(lectura.monto)}
              </p>
            </>
          ) : (
            <span aria-hidden className="h-1/4 w-1/2 animate-pulse rounded-md bg-[color:var(--hero-line)] motion-reduce:animate-none" />
          )}
        </div>
      </div>
    </div>
  )
}
