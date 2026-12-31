"use client"

import { useRef, useState, type PointerEvent, type ReactNode } from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const CIERRA_A = 90

/**
 * Hoja inferior: contenido secundario que sube desde abajo sin sacar de la pantalla.
 * Se cierra con la X, tocando afuera, con Escape o arrastrando el encabezado hacia abajo.
 */
export function Hoja({
  abierta,
  onCerrar,
  titulo,
  alta = false,
  children,
}: {
  abierta: boolean
  onCerrar: () => void
  titulo: ReactNode
  /** Casi toda la pantalla y de alto fijo: para buscar, que el teclado no tape el campo. */
  alta?: boolean
  children: ReactNode
}) {
  const inicio = useRef<number | null>(null)
  const [arrastre, setArrastre] = useState(0)

  const empezar = (evento: PointerEvent<HTMLElement>) => {
    if ((evento.target as HTMLElement).closest("button")) return
    inicio.current = evento.clientY
    evento.currentTarget.setPointerCapture(evento.pointerId)
  }
  const mover = (evento: PointerEvent<HTMLElement>) => {
    if (inicio.current === null) return
    setArrastre(Math.max(0, evento.clientY - inicio.current))
  }
  const soltar = () => {
    if (inicio.current === null) return
    inicio.current = null
    if (arrastre > CIERRA_A) onCerrar()
    setArrastre(0)
  }

  return (
    <Dialog open={abierta} onOpenChange={(open) => !open && onCerrar()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          style={arrastre ? { transform: `translateY(${arrastre}px)` } : undefined}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-xl flex-col rounded-t-4xl bg-[color:var(--surface-lowest)] text-foreground outline-none",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom duration-300 motion-reduce:animate-none",
            alta ? "h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)]" : "max-h-[82dvh]",
            arrastre === 0 && "transition-transform motion-reduce:transition-none",
          )}
        >
          <header
            onPointerDown={empezar}
            onPointerMove={mover}
            onPointerUp={soltar}
            onPointerCancel={soltar}
            className="shrink-0 touch-none px-4 pt-2 select-none"
          >
            <span aria-hidden className="mx-auto block h-1 w-10 rounded-full bg-foreground/20" />
            <div className="flex min-h-13 items-center justify-between gap-3">
              <DialogTitle className="min-w-0 text-lg leading-tight">{titulo}</DialogTitle>
              <DialogPrimitive.Close
                aria-label="Cerrar"
                className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X className="size-5" aria-hidden />
              </DialogPrimitive.Close>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
