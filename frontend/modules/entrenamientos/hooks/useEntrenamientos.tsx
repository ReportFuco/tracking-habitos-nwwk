"use client"

import { randomUUID } from "@/lib/uuid"
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react"
import { AxiosError } from "axios"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { getFriendlyErrorMessage } from "@/lib/error-messages"
import { isAppOffline, OFFLINE_ACTION_MESSAGE, runOnlineOnlyAction } from "@/lib/online-only"
import { pendientesDe } from "@/lib/bandeja-salida"
import { quitarFallido } from "@/lib/sync-fallidos"
import { queryKeys } from "@/lib/query-keys"
import { EntrenamientosAPI } from "@/modules/entrenamientos/api/entrenamientos.api"
import { entrenosFuerzaQueryOptions } from "@/modules/entrenamientos/queries"
import {
  aplicarCola,
  descartarEntreno,
  entrenamientosMutationKeys,
  runEntrenoActivoAction,
} from "@/modules/entrenamientos/offline/entrenamientos-offline"
import {
  EntrenoFuerzaCierre,
  EntrenoFuerzaCreate,
  EntrenoFuerzaResponse,
  EntrenoFuerzaSerieResponse,
  EjerciciosParams,
  GimnasioCreate,
  GimnasioEdit,
  SerieFuerzaCreate,
  SerieFuerzaPatch,
  SerieFuerzaResponse,
} from "@/modules/entrenamientos/types/entrenamientos"

const ONE_MINUTE = 1000 * 60
const THIRTY_SECONDS = 1000 * 30
const SIX_HOURS = ONE_MINUTE * 60 * 6
const ONE_DAY = ONE_MINUTE * 60 * 24
const ONE_WEEK = ONE_DAY * 7
const persistMeta = { persist: true }

type EntrenamientosContextValue = ReturnType<typeof useEntrenamientosState>

const EntrenamientosContext = createContext<EntrenamientosContextValue | null>(null)

// Lo que devuelve el servidor no incluye lo que sigue en la bandeja de salida: se suma aca para
// que un refetch a mitad de la cola no borre de la pantalla lo recien registrado.
const getEntrenoActivoOrNull = async ({ client }: { client: QueryClient }) => {
  let delServidor: EntrenoFuerzaSerieResponse | null = null

  try {
    delServidor = await EntrenamientosAPI.getEntrenoFuerzaActivo()
  } catch (err) {
    if (!(err instanceof AxiosError && err.response?.status === 404)) {
      throw err
    }
  }

  return aplicarCola(client, delServidor) ?? null
}

const useEntrenamientosState = () => {
  const queryClient = useQueryClient()
  const [gimnasiosSearch, setGimnasiosSearch] = useState<string | undefined>()
  const [ejercicioParams, setEjercicioParams] = useState<EjerciciosParams | undefined>()

  const gimnasiosQuery = useQuery({
    queryKey: queryKeys.entrenamientos.gimnasios(gimnasiosSearch),
    queryFn: () => EntrenamientosAPI.getGimnasios(gimnasiosSearch),
    staleTime: SIX_HOURS,
    gcTime: ONE_WEEK,
    meta: persistMeta,
  })
  const entrenamientosQuery = useQuery({ ...entrenosFuerzaQueryOptions(), enabled: false })
  // El entreno activo es el caso critico offline: se registra en el gimnasio, que es
  // justo donde suele no haber senal.
  const entrenamientoActivoQuery = useQuery({
    queryKey: queryKeys.entrenamientos.fuerzaActivo,
    queryFn: getEntrenoActivoOrNull,
    staleTime: THIRTY_SECONDS,
    refetchOnWindowFocus: false,
    // Al reconectar lo refresca la propia cola a medida que envia (onSettled).
    refetchOnReconnect: false,
    meta: persistMeta,
  })
  const ejerciciosQuery = useQuery({
    queryKey: queryKeys.entrenamientos.ejercicios(ejercicioParams),
    queryFn: () => EntrenamientosAPI.getEjercicios(ejercicioParams),
    staleTime: ONE_DAY,
    gcTime: ONE_WEEK,
    meta: persistMeta,
    enabled: false,
  })
  const musculosQuery = useQuery({
    queryKey: queryKeys.entrenamientos.musculos,
    queryFn: EntrenamientosAPI.getMusculos,
    staleTime: ONE_DAY,
    gcTime: ONE_WEEK,
    meta: persistMeta,
    enabled: false,
  })

  const invalidate = useCallback(async (...keys: readonly (readonly unknown[])[]) => {
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  }, [queryClient])

  const gimnasioCreateMutation = useMutation({
    mutationFn: EntrenamientosAPI.createGimnasio,
    onSuccess: () => invalidate(queryKeys.entrenamientos.gimnasiosRoot),
  })
  const gimnasioUpdateMutation = useMutation({
    mutationFn: ({ idGimnasio, payload }: { idGimnasio: number; payload: GimnasioEdit }) =>
      EntrenamientosAPI.updateGimnasio(idGimnasio, payload),
    onSuccess: () => invalidate(queryKeys.entrenamientos.gimnasiosRoot),
  })
  const gimnasioDeleteMutation = useMutation({
    mutationFn: EntrenamientosAPI.deleteGimnasio,
    onSuccess: () => invalidate(queryKeys.entrenamientos.gimnasiosRoot),
  })
  // Estas tres van sin mutationFn a proposito: la toman de los defaults registrados en
  // app/providers.tsx, que es lo que permite reconstruirlas al rehidratar la cola
  // offline. Ahi tambien viven su update optimista y la invalidacion.
  // Sin mutationFn inline TanStack no puede inferir el tipo de las variables, asi que se
  // declara explicito para no perder chequeo en los llamadores.
  const entrenoCreateMutation = useMutation<EntrenoFuerzaResponse, Error, EntrenoFuerzaCreate>({
    mutationKey: entrenamientosMutationKeys.entrenoCreate,
  })
  const entrenoCloseMutation = useMutation<EntrenoFuerzaResponse, Error, EntrenoFuerzaCierre>({
    mutationKey: entrenamientosMutationKeys.entrenoClose,
  })
  const serieCreateMutation = useMutation<SerieFuerzaResponse, Error, SerieFuerzaCreate>({
    mutationKey: entrenamientosMutationKeys.serieCreate,
  })
  const serieUpdateMutation = useMutation({
    mutationFn: ({
      idFuerzaDetalle,
      payload,
    }: {
      idFuerzaDetalle: number
      payload: SerieFuerzaPatch
    }) => EntrenamientosAPI.updateSerieFuerza(idFuerzaDetalle, payload),
    onSuccess: () => invalidate(queryKeys.entrenamientos.fuerzaActivo),
  })
  const serieDeleteMutation = useMutation({
    mutationFn: EntrenamientosAPI.deleteSerieFuerza,
    onSuccess: () => invalidate(queryKeys.entrenamientos.fuerzaActivo),
  })

  // Cuenta solo mientras el formulario espera la respuesta. No se usa `isPending` de las
  // mutaciones: sin red siguen pendientes por minutos y bloquearian el formulario.
  const [enviando, setEnviando] = useState(0)
  const registrar = async <TData, TVariables>(
    mutation: Parameters<typeof runEntrenoActivoAction<TData, TVariables>>[0],
    variables: TVariables,
  ) => {
    setEnviando((actual) => actual + 1)
    try {
      return await runEntrenoActivoAction(
        mutation,
        variables,
        pendientesDe(queryClient).length > 0,
      )
    } finally {
      setEnviando((actual) => actual - 1)
    }
  }
  // Con que se abrio el entreno en curso: las series y el cierre viajan con esa clave.
  const claveEntreno = () =>
    queryClient.getQueryData<EntrenoFuerzaSerieResponse | null>(
      queryKeys.entrenamientos.fuerzaActivo,
    )?.client_request_id ?? undefined

  const fetchResumen = useCallback(() =>
    invalidate(
      queryKeys.entrenamientos.gimnasiosRoot,
      queryKeys.entrenamientos.fuerzaLista,
      queryKeys.entrenamientos.fuerzaActivo
    ), [invalidate])

  const fetchGimnasios = useCallback(async (q?: string) => {
    setGimnasiosSearch(q)
    return queryClient.fetchQuery({
      queryKey: queryKeys.entrenamientos.gimnasios(q),
      queryFn: () => EntrenamientosAPI.getGimnasios(q),
      staleTime: SIX_HOURS,
      gcTime: ONE_WEEK,
    })
  }, [queryClient])

  const fetchEjercicios = useCallback(async (params?: EjerciciosParams) => {
    setEjercicioParams(params)
    return queryClient.fetchQuery({
      queryKey: queryKeys.entrenamientos.ejercicios(params),
      queryFn: () => EntrenamientosAPI.getEjercicios(params),
      staleTime: ONE_DAY,
      gcTime: ONE_WEEK,
      meta: persistMeta,
    })
  }, [queryClient])

  const fetchMusculos = useCallback(() =>
    queryClient.fetchQuery({
      queryKey: queryKeys.entrenamientos.musculos,
      queryFn: EntrenamientosAPI.getMusculos,
      staleTime: ONE_DAY,
      gcTime: ONE_WEEK,
      meta: persistMeta,
    }), [queryClient])

  // El catalogo se baja al entrar al modulo y no recien al abrir el entreno: si ahi ya no hay
  // senal, sin catalogo no se puede elegir ejercicio. Dura un dia en el dispositivo.
  useEffect(() => {
    // Directo al cache y no con fetchEjercicios, que ademas cambia el filtro en pantalla.
    void queryClient.prefetchQuery({
      queryKey: queryKeys.entrenamientos.ejercicios(),
      queryFn: () => EntrenamientosAPI.getEjercicios(),
      staleTime: ONE_DAY,
      gcTime: ONE_WEEK,
      meta: persistMeta,
    })
    fetchMusculos().catch(() => undefined)
  }, [queryClient, fetchMusculos])

  const fetchEntrenosFuerza = useCallback(() =>
    queryClient.fetchQuery({
      queryKey: queryKeys.entrenamientos.fuerzaLista,
      queryFn: EntrenamientosAPI.getEntrenosFuerza,
      staleTime: ONE_MINUTE,
    }), [queryClient])

  const fetchEntrenamientoActivo = useCallback(() =>
    queryClient.fetchQuery({
      queryKey: queryKeys.entrenamientos.fuerzaActivo,
      queryFn: getEntrenoActivoOrNull,
      staleTime: THIRTY_SECONDS,
    }), [queryClient])

  const fetchDetalleEntrenoFuerza = useCallback(async (idEntrenamientoFuerza: number) => {
    const queryKey = queryKeys.entrenamientos.fuerzaDetalle(idEntrenamientoFuerza)
    // Sin red fetchQuery queda en pausa y no responde nunca: se usa lo ya visto o se avisa.
    if (isAppOffline()) {
      const guardado =
        queryClient.getQueryData<
          Awaited<ReturnType<typeof EntrenamientosAPI.getEntrenoFuerzaDetalle>>
        >(queryKey)
      if (guardado) return guardado
      throw new Error(OFFLINE_ACTION_MESSAGE)
    }
    return queryClient.fetchQuery({
      queryKey,
      queryFn: () => EntrenamientosAPI.getEntrenoFuerzaDetalle(idEntrenamientoFuerza),
      staleTime: ONE_MINUTE,
    })
  }, [queryClient])

  const error =
    gimnasiosQuery.error ??
    entrenamientosQuery.error ??
    entrenamientoActivoQuery.error ??
    ejerciciosQuery.error ??
    musculosQuery.error ??
    null

  return {
    ejercicios: ejerciciosQuery.data ?? [],
    musculos: musculosQuery.data ?? [],
    gimnasios: gimnasiosQuery.data ?? [],
    entrenamientosFuerza: entrenamientosQuery.data ?? [],
    entrenamientoActivo: entrenamientoActivoQuery.data ?? null,
    loading:
      gimnasiosQuery.isLoading ||
      entrenamientosQuery.isLoading ||
      entrenamientoActivoQuery.isLoading ||
      ejerciciosQuery.isLoading ||
      musculosQuery.isLoading,
    submitting:
      gimnasioCreateMutation.isPending ||
      gimnasioUpdateMutation.isPending ||
      gimnasioDeleteMutation.isPending ||
      enviando > 0 ||
      serieUpdateMutation.isPending ||
      serieDeleteMutation.isPending,
    error: error ? getFriendlyErrorMessage(error) : null,
    fetchResumen,
    fetchEjercicios,
    fetchGimnasios,
    fetchMusculos,
    fetchEntrenosFuerza,
    fetchEntrenamientoActivo,
    fetchDetalleEntrenoFuerza,
    crearGimnasio: (payload: GimnasioCreate) =>
      runOnlineOnlyAction(() => gimnasioCreateMutation.mutateAsync(payload)),
    editarGimnasio: (idGimnasio: number, payload: GimnasioEdit) =>
      runOnlineOnlyAction(() => gimnasioUpdateMutation.mutateAsync({ idGimnasio, payload })),
    eliminarGimnasio: (idGimnasio: number) =>
      runOnlineOnlyAction(() => gimnasioDeleteMutation.mutateAsync(idGimnasio)),
    // La hora viaja siempre con el alta: la cola puede salir horas despues y el backend,
    // si no, registraria la hora en que sincronizo y no la del entreno. No basta con
    // mandarla solo offline: con wifi sin internet real el telefono se cree conectado.
    // El backend la acota (nunca en el futuro), asi que un reloj desfasado no rompe nada.
    iniciarEntrenoFuerza: async (payload: EntrenoFuerzaCreate) => {
      const clientRequestId = payload.client_request_id ?? randomUUID()
      const resultado = await registrar(entrenoCreateMutation, {
        ...payload,
        client_request_id: clientRequestId,
        inicio_at: payload.inicio_at ?? new Date().toISOString(),
      })
      // Rechazado al tiro y con el formulario a la vista: no hay series que cuidar, asi que
      // no queda un entreno a medias.
      if (!resultado.ok) {
        descartarEntreno(queryClient, clientRequestId)
      }
      return resultado
    },
    // La clave se genera acá porque este es el único llamador y no arma un payload propio:
    // así el componente que confirma el cierre no cambia.
    cerrarEntrenoFuerzaActivo: () =>
      registrar(entrenoCloseMutation, {
        client_request_id: randomUUID(),
        entreno_client_request_id: claveEntreno(),
        fin_at: new Date().toISOString(),
      }),
    agregarSerieFuerza: async (payload: SerieFuerzaCreate) => {
      const resultado = await registrar(serieCreateMutation, {
        ...payload,
        entreno_client_request_id: payload.entreno_client_request_id ?? claveEntreno(),
      })
      // Con conexion el error ya se muestra en el formulario, que conserva los valores
      // para volver a enviarla: no hace falta ademas dejarla en la bandeja.
      if (!resultado.ok) {
        quitarFallido(queryClient, payload.client_request_id)
      }
      return resultado
    },
    // Desde la bandeja de no sincronizadas: si vuelve a fallar tiene que quedarse ahi.
    reintentarSerieFuerza: (payload: SerieFuerzaCreate) =>
      registrar(serieCreateMutation, payload),
    editarSerieFuerza: (idFuerzaDetalle: number, payload: SerieFuerzaPatch) =>
      runOnlineOnlyAction(() => serieUpdateMutation.mutateAsync({ idFuerzaDetalle, payload })),
    eliminarSerieFuerza: (idFuerzaDetalle: number) =>
      runOnlineOnlyAction(() => serieDeleteMutation.mutateAsync(idFuerzaDetalle)),
  }
}

export function EntrenamientosProvider({ children }: { children: ReactNode }) {
  const value = useEntrenamientosState()

  return <EntrenamientosContext.Provider value={value}>{children}</EntrenamientosContext.Provider>
}

export const useEntrenamientos = () => {
  const context = useContext(EntrenamientosContext)

  if (!context) {
    throw new Error("useEntrenamientos debe usarse dentro de un EntrenamientosProvider")
  }

  return context
}
