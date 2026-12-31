"use client"

import { useMemo, useSyncExternalStore } from "react"
import { isAxiosError } from "axios"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/lib/query-keys"

/**
 * Bandeja de salida: todo lo que el usuario registro y el servidor todavia no confirmo.
 *
 * Es la unica fuente de verdad de la cola offline. Antes la cola viajaba dentro del cache de
 * TanStack, que se escribe a IndexedDB con hasta 1 s de atraso y se borra al vencer la
 * sesion: recargar justo despues de guardar, o un 401 al reconectar, perdia el registro.
 *
 * Reglas:
 * 1. Se escribe en localStorage de forma sincrona, antes de tocar la red o navegar.
 * 2. Un registro sale solo cuando el servidor lo confirma, cuando pasa a la bandeja de "no
 *    sincronizados" o cuando el usuario lo descarta. Cerrar sesion no lo borra.
 * 3. Cada registro tiene duenio: con otra sesion abierta ni se muestra ni se envia.
 */

const STORAGE_KEY = "ritmo:bandeja-salida:v1"

export interface Pendiente<TVariables = unknown> {
  /** El client_request_id: reenviarlo no puede duplicar el registro. */
  id: string
  usuario: number | null
  mutationKey: readonly string[]
  variables: TVariables
  /** Id negativo y estable con el que se muestra mientras no tenga el del servidor. */
  idLocal: number
  fecha: string
  /** Motivo por el que el servidor lo rechazo, si espera una decision del usuario. */
  bloqueo?: string
  /** El rechazo fue un 409: ya habia otro entreno abierto. */
  conflicto?: boolean
}

const VACIA: Pendiente[] = []
const oyentes = new Set<() => void>()
// Respaldo si el navegador niega localStorage (lleno o bloqueado): al menos dura la sesion.
let memoria: string | null = null
let ultimoTexto: string | null = null
let ultimaLista: Pendiente[] = VACIA
let secuencia = 0
// Descartados mientras un envio suyo podia seguir dando vueltas en memoria.
const descartados = new Set<string>()

const leerTexto = () => {
  if (memoria !== null) {
    return memoria
  }

  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

// Devuelve la misma referencia mientras no cambie el contenido (useSyncExternalStore).
const leer = (): Pendiente[] => {
  const texto = leerTexto()

  if (texto === ultimoTexto) {
    return ultimaLista
  }

  ultimoTexto = texto
  try {
    ultimaLista = texto ? (JSON.parse(texto) as Pendiente[]) : VACIA
  } catch {
    ultimaLista = VACIA
  }
  return ultimaLista
}

const escribir = (lista: Pendiente[]) => {
  const texto = JSON.stringify(lista)

  try {
    window.localStorage.setItem(STORAGE_KEY, texto)
    memoria = null
  } catch (error) {
    console.error("[bandeja-salida] no se pudo escribir en el dispositivo", error)
    memoria = texto
  }

  oyentes.forEach((avisar) => avisar())
}

export const usuarioActual = (queryClient: QueryClient) =>
  queryClient.getQueryData<{ id_usuario: number }>(queryKeys.auth.profile)?.id_usuario ?? null

const esDe = (pendiente: Pendiente, usuario: number | null) =>
  pendiente.usuario === null || pendiente.usuario === usuario

/** Lo pendiente del usuario con sesion abierta, en el orden en que lo registro. */
export const pendientesDe = (queryClient: QueryClient) => {
  const usuario = usuarioActual(queryClient)
  return leer().filter((item) => esDe(item, usuario))
}

export const encolar = <TVariables>(
  queryClient: QueryClient,
  registro: Pick<Pendiente<TVariables>, "id" | "mutationKey" | "variables">,
) => {
  const lista = leer()

  // Reintentar algo que ya estaba no lo mueve de su lugar: el orden es el de la rutina.
  if (lista.some((item) => item.id === registro.id)) {
    return
  }

  escribir([
    ...lista,
    {
      ...registro,
      usuario: usuarioActual(queryClient),
      idLocal: -(Date.now() + secuencia++),
      fecha: new Date().toISOString(),
    },
  ])
}

export const sacarDeCola = (...ids: string[]) => {
  const lista = leer()

  if (lista.some((item) => ids.includes(item.id))) {
    escribir(lista.filter((item) => !ids.includes(item.id)))
  }
}

/** Descarte pedido por el usuario: ademas de salir de la bandeja, no se vuelve a enviar. */
export const descartarDeCola = (...ids: string[]) => {
  ids.forEach((id) => descartados.add(id))
  sacarDeCola(...ids)
}

export const bloquearEnCola = (id: string, bloqueo: string, conflicto: boolean) =>
  escribir(leer().map((item) => (item.id === id ? { ...item, bloqueo, conflicto } : item)))

/** El registro no se pudo enviar todavia, pero sigue guardado: no es un rechazo. */
export class EnvioRetenidoError extends Error {
  constructor() {
    super("Guardado en este dispositivo; se enviará más tarde.")
    this.name = "EnvioRetenidoError"
  }
}

/** Sesion vencida o envio retenido: el registro se queda en la bandeja tal como esta. */
export const quedaEnCola = (error: unknown) =>
  error instanceof EnvioRetenidoError ||
  (isAxiosError(error) && error.response?.status === 401)

/**
 * Impide que un envio que quedo dando vueltas en memoria salga con la sesion de otra
 * persona (o sin ninguna) despues de cambiar de usuario, o despues de descartarlo.
 */
export const comprobarVigente = (queryClient: QueryClient, id: string | undefined) => {
  const pendiente = leer().find((item) => item.id === id)

  if (
    (id && descartados.has(id)) ||
    (pendiente && !esDe(pendiente, usuarioActual(queryClient)))
  ) {
    throw new EnvioRetenidoError()
  }
}

const idDe = (variables: unknown) =>
  (variables as { client_request_id?: string } | undefined)?.client_request_id

/**
 * Vuelve a poner en marcha todo lo pendiente. Se llama al abrir la app, al volver a entrar
 * tras una sesion vencida y al reintentar a mano; repetirla es inofensivo, porque lo que ya
 * se esta enviando se deja como esta.
 *
 * `meta.alRestaurar` (en los defaults de cada mutacion) repone lo registrado en pantalla.
 */
export const restaurarCola = (queryClient: QueryClient) => {
  const cache = queryClient.getMutationCache()

  // Versiones anteriores guardaban la cola dentro del cache de TanStack: lo que haya quedado
  // ahi se pasa a la bandeja una unica vez.
  const enBandeja = new Set(leer().map((item) => item.id))
  for (const mutation of cache.getAll()) {
    const id = idDe(mutation.state.variables)
    const mutationKey = mutation.options.mutationKey as readonly string[] | undefined

    if (
      mutation.state.status === "pending" &&
      mutation.options.scope &&
      id &&
      mutationKey &&
      !enBandeja.has(id)
    ) {
      encolar(queryClient, { id, mutationKey, variables: mutation.state.variables })
      cache.remove(mutation)
    }
  }

  const enCurso = new Set(
    cache
      .getAll()
      .filter((mutation) => mutation.state.status === "pending")
      .map((mutation) => idDe(mutation.state.variables)),
  )

  // Primero se crean todas y despues se arrancan: cada scope deja salir solo a la primera
  // pendiente, y para eso tienen que estar todas en su lugar.
  const mutaciones = pendientesDe(queryClient)
    .filter((item) => !enCurso.has(item.id))
    .map((item) =>
      cache.build(
        queryClient,
        { mutationKey: item.mutationKey },
        {
          context: { id: item.id },
          data: undefined,
          error: null,
          failureCount: 0,
          failureReason: null,
          isPaused: true,
          status: "pending",
          variables: item.variables,
          submittedAt: Date.now(),
        },
      ),
    )

  for (const mutation of mutaciones) {
    const alRestaurar = mutation.meta?.alRestaurar as ((variables: unknown) => void) | undefined
    alRestaurar?.(mutation.state.variables)
  }

  return Promise.all(mutaciones.map((mutation) => mutation.continue().catch(() => undefined)))
}

const suscribir = (avisar: () => void) => {
  oyentes.add(avisar)
  window.addEventListener("storage", avisar)
  return () => {
    oyentes.delete(avisar)
    window.removeEventListener("storage", avisar)
  }
}

export const usePendientes = () => {
  const queryClient = useQueryClient()
  const lista = useSyncExternalStore(suscribir, leer, () => VACIA)
  const usuario = usuarioActual(queryClient)

  return useMemo(() => lista.filter((item) => esDe(item, usuario)), [lista, usuario])
}
