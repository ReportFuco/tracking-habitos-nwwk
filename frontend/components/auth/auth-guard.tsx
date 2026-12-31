"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ReactNode, useEffect, useRef } from "react"
import { CloudOff } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { FullScreenLoader } from "@/components/feedback/loaders/full-screen-loader"
import { RetomarRuta } from "@/components/shell/retomar-ruta"
import { restaurarCola } from "@/lib/bandeja-salida"
import { cargarFallidos, esErrorTransitorio } from "@/lib/sync-fallidos"
import { useProfile } from "@/modules/auth/hooks/useProfile"

interface AuthGuardProps {
  children: ReactNode
  redirectTo?: string
}

export function AuthGuard({ children, redirectTo = "/login" }: AuthGuardProps) {
  const router = useRouter()
  const pathname = usePathname()
  // Con la query: pantallas como /app/conexiones/autorizar?solicitud=... la necesitan
  // intacta al volver del login.
  const initialPathRef = useRef(
    typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : pathname,
  )
  const profileQuery = useProfile()
  const queryClient = useQueryClient()
  const idUsuario = profileQuery.data?.id_usuario
  // Mala senal o servidor caido no dicen nada de la sesion: solo un rechazo del servidor
  // manda a login. Con el perfil guardado se sigue usando la app.
  const sesionRechazada = profileQuery.isError && !esErrorTransitorio(profileQuery.error)

  // Recien con el usuario confirmado se sabe de quien es lo pendiente. Corre al abrir la app
  // y tambien al volver a entrar despues de una sesion vencida.
  useEffect(() => {
    if (idUsuario !== undefined) {
      cargarFallidos(queryClient)
      void restaurarCola(queryClient)
    }
  }, [idUsuario, queryClient])

  useEffect(() => {
    const next = initialPathRef.current
      ? `?next=${encodeURIComponent(initialPathRef.current)}`
      : ""

    if (sesionRechazada) {
      router.replace(`${redirectTo}${next}`)
    }
  }, [sesionRechazada, redirectTo, router])

  const sinRespuesta =
    profileQuery.fetchStatus === "paused" ||
    (profileQuery.isError && !sesionRechazada && !profileQuery.isFetching)

  if (!profileQuery.data && sinRespuesta) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-6 text-foreground">
        <section className="w-full max-w-md rounded-4xl bg-[color:var(--surface-lowest)] p-8 text-center shadow-[var(--shadow-airy-lg)]">
          <span className="mx-auto flex size-14 items-center justify-center rounded-md bg-primary/10 text-primary">
            <CloudOff className="size-6" aria-hidden />
          </span>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">
            Necesitamos validar tu sesión.
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            No hay un perfil guardado en este dispositivo. Conéctate una vez para abrir tu espacio.
          </p>
          {profileQuery.isError ? (
            <button
              type="button"
              onClick={() => void profileQuery.refetch()}
              className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground"
            >
              Reintentar
            </button>
          ) : (
            <Link
              href="/offline"
              className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground"
            >
              Ver estado offline
            </Link>
          )}
        </section>
      </main>
    )
  }

  if (!profileQuery.data) {
    return <FullScreenLoader accent="olive" label="Validando acceso..." mode="session" />
  }

  return <RetomarRuta usuario={profileQuery.data.id_usuario}>{children}</RetomarRuta>
}
