"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, LogOut, Menu, Shield } from "lucide-react"
import { toast } from "sonner"
import { BrandMark } from "@/components/brand/brand-mark"
import { FullScreenLoader } from "@/components/feedback/loaders/full-screen-loader"
import { ThemeToggle } from "@/components/theme/theme-toggle"
import { Button } from "@/components/ui/button"
import { clearStoredSession } from "@/lib/auth-session"
import { olvidarRuta } from "@/lib/ultima-ruta"
import { cn } from "@/lib/utils"
import { pendientesDe } from "@/lib/bandeja-salida"
import { clearPersistedQueryCache } from "@/lib/query-persistence"
import { AuthAPI } from "@/modules/auth/api/auth.api"
import { disableCurrentDeviceNotifications } from "@/modules/notifications/api/notifications.api"
import type { UsuarioProfile } from "@/modules/auth/types/auth"

interface TopbarProps {
  profile: UsuarioProfile | null
  onMenu: () => void
  variant?: "user" | "admin"
  showMenuButton?: boolean
}

export function Topbar({
  profile,
  onMenu,
  variant = "user",
  showMenuButton = true,
}: TopbarProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [closingSession, setClosingSession] = useState(false)

  const handleLogout = async () => {
    setClosingSession(true)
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
    toast.success("Sesion cerrada", {
      description: sinSubir
        ? "Quedaron registros sin subir en este dispositivo. Se envían cuando vuelvas a entrar."
        : undefined,
    })
    router.replace("/login")
  }

  const initials = profile
    ? `${profile.nombre?.[0] ?? ""}${profile.apellido?.[0] ?? ""}`.toUpperCase() || "?"
    : "?"

  return (
    <>
      {closingSession ? (
        <div className="fixed inset-0 z-50">
          <FullScreenLoader accent="brick" label="Cerrando sesion..." mode="session" />
        </div>
      ) : null}

      {/*
        Sin sidebar el header es fixed, no sticky: iOS 26 pinta la barra de estado con el
        fondo opaco de un elemento fixed pegado arriba; si no lo encuentra, difumina lo que
        queda debajo (el logo y el escudo). app-shell deja un espaciador del mismo alto, que
        incluye el aire extra de la app instalada (--app-header-extra en globals.css).
      */}
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-30 flex h-(--app-header-h) items-center gap-3 border-b border-transparent bg-[color:var(--background)] px-4 pt-[calc(env(safe-area-inset-top)+var(--app-header-extra))] sm:px-8",
          variant === "admin" ? "md:sticky" : "lg:sticky",
        )}
      >
        {showMenuButton ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={onMenu}
            aria-label="Abrir menu"
          >
            <Menu className="size-5" />
          </Button>
        ) : null}

        <div className="flex items-center gap-2">
          <Link
            href={variant === "admin" ? "/administrador" : "/app/dashboard"}
            className={cn("flex items-center gap-2", variant === "admin" ? "md:hidden" : "lg:hidden")}
          >
            <BrandMark size="sm" />
          </Link>
          {variant === "admin" ? (
            <span className="rounded-sm bg-highlight px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-highlight-foreground">
              admin
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <ThemeToggle compact className="hidden sm:inline-flex" />
          {variant === "admin" ? (
            <Link
              href="/app/dashboard"
              aria-label="Volver a la app"
              title="Volver a la app"
              className="flex size-9 items-center justify-center rounded-md bg-[color:var(--surface-low)] text-foreground transition hover:bg-[color:var(--surface-variant)]"
            >
              <ArrowLeft className="size-4" />
            </Link>
          ) : null}

          {profile ? (
            // En movil es el unico acceso a Perfil: el nav inferior solo lleva los modulos.
            <Link
              href="/app/perfil"
              aria-label="Perfil"
              title="Perfil"
              className="flex items-center gap-3 rounded-md transition hover:opacity-85"
            >
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium leading-tight">
                  {profile.nombre} {profile.apellido}
                </p>
                <p className="font-[family-name:var(--font-label)] text-[0.7rem] uppercase tracking-wider text-muted-foreground">
                  @{profile.username}
                </p>
              </div>
              <span
                className="flex size-9 items-center justify-center rounded-md bg-[color:var(--primary)] text-xs font-bold text-[color:var(--primary-foreground)]"
                aria-hidden
              >
                {initials}
              </span>
            </Link>
          ) : null}

          {profile?.is_superuser && variant === "user" ? (
            <Link
              href="/administrador"
              aria-label="Panel de administracion"
              title="Panel de administracion"
              className="flex size-9 items-center justify-center rounded-md bg-highlight text-highlight-foreground transition hover:opacity-85"
            >
              <Shield className="size-4" />
            </Link>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            disabled={closingSession}
            aria-label="Cerrar sesion"
            title="Cerrar sesion"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>
    </>
  )
}
