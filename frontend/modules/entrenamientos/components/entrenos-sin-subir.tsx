"use client"

import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { CloudUpload, TriangleAlert } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { restaurarCola, usePendientes, type Pendiente } from "@/lib/bandeja-salida"
import { getFriendlyErrorMessage } from "@/lib/error-messages"
import { queryKeys } from "@/lib/query-keys"
import {
  cerrarOtroYSubir,
  dependeDe,
  descartarEntreno,
  esCierre,
  esInicio,
  esSerie,
} from "@/modules/entrenamientos/offline/entrenamientos-offline"
import type {
  EntrenoFuerzaCreate,
  GimnasioResponse,
} from "@/modules/entrenamientos/types/entrenamientos"

// Con buena senal todo sube en menos de un segundo: avisar antes seria un parpadeo.
const DEMORA_AVISO_MS = 3_000

const contarSeries = (cantidad: number) => (cantidad === 1 ? "1 serie" : `${cantidad} series`)

const fechaCorta = new Intl.DateTimeFormat("es-CL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
})

/**
 * Lo registrado que sigue en el telefono: un aviso tranquilo mientras espera senal, y una
 * tarjeta con opciones por cada entreno que el servidor rechazo.
 */
export function EntrenosSinSubir() {
  const pathname = usePathname()
  const pendientes = usePendientes().filter(
    (item) => esInicio(item) || esSerie(item) || esCierre(item),
  )
  const rechazados = pendientes.filter(esInicio).filter((item) => item.bloqueo)
  const enEspera = pendientes.filter(
    (item) =>
      !item.bloqueo && !rechazados.some((entreno) => dependeDe(item, entreno.id)),
  )
  const hayEspera = enEspera.length > 0
  const [avisar, setAvisar] = useState(false)

  useEffect(() => {
    const reloj = setTimeout(() => setAvisar(hayEspera), hayEspera ? DEMORA_AVISO_MS : 0)
    return () => clearTimeout(reloj)
  }, [hayEspera])

  const series = enEspera.filter(esSerie).length
  // En el entreno en curso cada serie ya muestra que esta pendiente.
  const mostrarAviso = avisar && hayEspera && pathname !== "/app/entrenamientos/activo"

  return (
    <>
      {rechazados.map((entreno) => (
        <EntrenoRechazado
          key={entreno.id}
          entreno={entreno}
          series={
            pendientes.filter((item) => esSerie(item) && dependeDe(item, entreno.id)).length
          }
        />
      ))}

      {mostrarAviso ? (
        <p
          role="status"
          className="flex items-start gap-3 rounded-xl bg-surface-low p-4 text-sm leading-6 text-foreground"
        >
          <CloudUpload className="mt-1 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">
              {series > 0
                ? `${contarSeries(series)} por subir.`
                : "Tu entrenamiento está por subir."}
            </span>{" "}
            Todo está guardado en este teléfono y se envía solo cuando haya buena señal.
          </span>
        </p>
      ) : null}
    </>
  )
}

function EntrenoRechazado({
  entreno,
  series,
}: {
  entreno: Pendiente<EntrenoFuerzaCreate>
  series: number
}) {
  const queryClient = useQueryClient()
  const [ocupado, setOcupado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const gimnasio = queryClient
    .getQueriesData<GimnasioResponse[]>({ queryKey: queryKeys.entrenamientos.gimnasiosRoot })
    .flatMap(([, lista]) => lista ?? [])
    .find((item) => item.id_gimnasio === entreno.variables.id_gimnasio)

  const subir = async () => {
    setOcupado(true)
    try {
      if (entreno.conflicto) {
        await cerrarOtroYSubir(queryClient)
      } else {
        void restaurarCola(queryClient)
      }
    } catch (error) {
      toast.error("Todavía no se pudo subir", { description: getFriendlyErrorMessage(error) })
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section
      aria-label="Entrenamiento sin subir"
      className="space-y-3 rounded-xl bg-destructive/10 p-4 text-sm leading-6 text-destructive sm:rounded-2xl sm:p-5"
    >
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        Este entrenamiento no se pudo subir
      </p>
      <div className="rounded-lg bg-surface-lowest p-3 text-foreground">
        <p className="font-medium">
          {gimnasio?.nombre_gimnasio ?? "Entrenamiento"} · {contarSeries(series)}
        </p>
        <p className="text-xs text-muted-foreground">
          {fechaCorta.format(new Date(entreno.variables.inicio_at ?? entreno.fecha))}
        </p>
        <p className="mt-2">
          {entreno.conflicto
            ? "Hay otro entrenamiento abierto en tu cuenta. Ciérralo para poder subir este."
            : entreno.bloqueo}{" "}
          Sigue guardado en este teléfono.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {confirmando ? (
            <>
              <Button
                variant="destructive"
                className="min-h-11"
                onClick={() => descartarEntreno(queryClient, entreno.id)}
              >
                Sí, borrar {contarSeries(series)}
              </Button>
              <Button variant="ghost" className="min-h-11" onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
            </>
          ) : (
            <>
              <Button className="min-h-11" disabled={ocupado} onClick={() => void subir()}>
                {entreno.conflicto ? "Cerrar el otro y subir este" : "Reintentar"}
              </Button>
              <Button
                variant="ghost"
                className="min-h-11"
                disabled={ocupado}
                onClick={() => setConfirmando(true)}
              >
                Descartar
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
