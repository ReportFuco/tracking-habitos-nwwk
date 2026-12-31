"use client"

import Link from "next/link"
import { useState } from "react"
import { Activity, AlertTriangle, Lightbulb, ListChecks, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { getFriendlyErrorMessage } from "@/lib/error-messages"
import { fechaLocal } from "@/modules/entrenamientos/components/seguimiento/detalle-zona"
import { useSeguimientos } from "@/modules/entrenamientos/hooks/useSeguimiento"
import type { Seguimiento } from "@/modules/entrenamientos/schemas/seguimiento.schema"

const TIPOS: Record<string, { etiqueta: string; icono: typeof Activity }> = {
  seguimiento: { etiqueta: "Seguimiento", icono: Activity },
  sugerencia: { etiqueta: "Sugerencia", icono: Lightbulb },
  alerta: { etiqueta: "Alerta", icono: AlertTriangle },
  plan: { etiqueta: "Plan", icono: ListChecks },
}

/** Notas que deja la IA por MCP. Sin titulo: lo pone quien la muestra (tarjeta u hoja). */
export function NotasIA({
  nombres,
  onSeleccionarZona,
}: {
  nombres: Map<string, string>
  onSeleccionarZona: (codigo: string) => void
}) {
  const { seguimientos, cargando, eliminar, eliminando } = useSeguimientos()
  const [confirmando, setConfirmando] = useState<number | null>(null)

  const borrar = async (nota: Seguimiento) => {
    try {
      await eliminar(nota.id_seguimiento)
      toast.success("Nota eliminada")
    } catch (error) {
      toast.error("No pudimos eliminar la nota", { description: getFriendlyErrorMessage(error) })
    } finally {
      setConfirmando(null)
    }
  }

  return (
    <>
      {cargando ? (
        <div className="mt-4 h-24 animate-pulse rounded-xl bg-[color:var(--surface-low)]" aria-hidden />
      ) : seguimientos.length === 0 ? (
        <div className="mt-3 space-y-3 text-sm text-muted-foreground">
          <p className="text-foreground">&ldquo;Revisa mi carga de esta semana y déjame sugerencias en Ritmo&rdquo;</p>
          <p>
            Díselo a tu asistente y su respuesta aparece aquí.{" "}
            <Link href="/app/perfil/conexiones" className="font-semibold text-foreground underline underline-offset-4">
              Conectarlo
            </Link>
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {seguimientos.map((nota) => {
            const tipo = TIPOS[nota.tipo] ?? TIPOS.seguimiento
            const Icono = tipo.icono
            return (
              <li key={nota.id_seguimiento} className="rounded-xl bg-[color:var(--surface-low)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Icono className="size-3.5" aria-hidden />
                      {tipo.etiqueta}
                      <span aria-hidden>·</span>
                      <span className="font-normal">
                        {fechaLocal(nota.created_at)}
                        {nota.origen ? ` · ${nota.origen}` : ""}
                      </span>
                    </p>
                    <h3 className="mt-1 font-semibold">{nota.titulo}</h3>
                  </div>
                  {confirmando === nota.id_seguimiento ? (
                    <div className="flex shrink-0 gap-1">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmando(null)}>
                        No
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={eliminando === nota.id_seguimiento}
                        onClick={() => void borrar(nota)}
                      >
                        Eliminar
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Eliminar nota"
                      className="size-11 shrink-0 rounded-full p-0 text-muted-foreground hover:text-[color:var(--destructive)]"
                      onClick={() => setConfirmando(nota.id_seguimiento)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  )}
                </div>
                <p className="mt-2 text-sm leading-6 whitespace-pre-line text-foreground/90">{nota.contenido}</p>
                {nota.zonas.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {nota.zonas.map((codigo) => (
                      <button
                        key={codigo}
                        type="button"
                        onClick={() => {
                          onSeleccionarZona(codigo)
                        }}
                        className="min-h-8 rounded-sm bg-[color:var(--surface-lowest)] px-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        {nombres.get(codigo) ?? codigo}
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
