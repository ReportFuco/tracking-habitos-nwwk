"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { clearStoredSession } from "@/lib/auth-session"
import { pendientesDe } from "@/lib/bandeja-salida"
import { clearPersistedQueryCache } from "@/lib/query-persistence"
import { olvidarRuta } from "@/lib/ultima-ruta"
import { AuthAPI } from "@/modules/auth/api/auth.api"
import { disableCurrentDeviceNotifications } from "@/modules/notifications/api/notifications.api"

/** Cierre de sesion compartido por el encabezado (escritorio) y Perfil (telefono). */
export function useCerrarSesion() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [cerrando, setCerrando] = useState(false)

  const cerrarSesion = async () => {
    setCerrando(true)
    try {
      await disableCurrentDeviceNotifications()
      await AuthAPI.logout()
    } catch {
      // sesion local se limpia igualmente
    }
    // Lo que no alcanzo a subir queda guardado a nombre de este usuario.
    const sinSubir = pendientesDe(queryClient).length
    clearStoredSession()
    olvidarRuta()
    queryClient.clear()
    await clearPersistedQueryCache()
    toast.success("Sesión cerrada", {
      description: sinSubir
        ? "Quedaron registros sin subir en este dispositivo. Se envían cuando vuelvas a entrar."
        : undefined,
    })
    router.replace("/login")
  }

  return { cerrando, cerrarSesion }
}
