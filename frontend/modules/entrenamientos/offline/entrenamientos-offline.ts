"use client"

import type { QueryClient, UseMutationResult } from "@tanstack/react-query"
import { isAxiosError } from "axios"
import {
  EnvioRetenidoError,
  bloquearEnCola,
  comprobarVigente,
  descartarDeCola,
  encolar,
  pendientesDe,
  quedaEnCola,
  restaurarCola,
  sacarDeCola,
  type Pendiente,
} from "@/lib/bandeja-salida"
import { getFriendlyErrorMessage } from "@/lib/error-messages"
import { queryKeys } from "@/lib/query-keys"
import { isAppOffline } from "@/lib/online-only"
import { guardarFallido, quitarFallido, reintentoEntreno } from "@/lib/sync-fallidos"
import { randomUUID } from "@/lib/uuid"
import { EntrenamientosAPI } from "@/modules/entrenamientos/api/entrenamientos.api"
import type {
  EjercicioResponse,
  EntrenoFuerzaCierre,
  EntrenoFuerzaCreate,
  EntrenoFuerzaSerieResponse,
  GimnasioResponse,
  SerieFuerzaCreate,
  SerieFuerzaResponse,
} from "@/modules/entrenamientos/types/entrenamientos"

/**
 * Cola offline del entreno activo.
 *
 * Solo se encolan las acciones que se hacen en el gimnasio, que es donde falta senal:
 * registrar una serie y cerrar el entreno. Editar o borrar una serie NO se encola a
 * proposito, porque necesitan el id que asigna el backend y una serie creada sin
 * conexion todavia no lo tiene.
 *
 * Las mutaciones comparten scope para que TanStack las reenvie de a una y en orden
 * (MutationCache.canRun solo deja correr la primera pendiente del scope). Una rutina es
 * una secuencia: si las series se mandaran en paralelo llegarian desordenadas.
 *
 * Lo registrado vive en lib/bandeja-salida.ts. Lo que se ve en pantalla es siempre "lo del
 * servidor + la bandeja" (ver `aplicarCola`), asi que un refetch a mitad de la cola no hace
 * desaparecer lo que todavia no llego.
 */
export const ENTRENO_ACTIVO_SCOPE_ID = "entrenamientos-entreno-activo"

export const entrenamientosMutationKeys = {
  entrenoCreate: ["entrenamientos", "entreno", "create"] as const,
  serieCreate: ["entrenamientos", "serie", "create"] as const,
  entrenoClose: ["entrenamientos", "entreno", "close"] as const,
}

type ActivoCache = EntrenoFuerzaSerieResponse | null | undefined
type ColaContext = { id: string; previous?: ActivoCache }

/** Una serie con id negativo esta encolada, todavia no confirmada por el backend. */
export const isSeriePendiente = (serie: Pick<SerieFuerzaResponse, "id_fuerza_detalle">) =>
  serie.id_fuerza_detalle < 0

/** Un entreno con id negativo esta encolado, todavia no confirmado por el backend. */
export const isEntrenoPendiente = (
  entreno: Pick<EntrenoFuerzaSerieResponse, "id_entrenamiento_fuerza">,
) => entreno.id_entrenamiento_fuerza < 0

// El nombre del ejercicio se busca en el cache de catalogos, que tambien se persiste, de
// modo que la serie encolada se ve completa sin conexion en vez de aparecer en blanco.
const findEjercicio = (queryClient: QueryClient, idEjercicio: number) => {
  const entries = queryClient.getQueriesData<EjercicioResponse[]>({
    queryKey: queryKeys.entrenamientos.ejerciciosRoot,
  })

  for (const [, ejercicios] of entries) {
    const match = ejercicios?.find((item) => item.id_ejercicio === idEjercicio)

    if (match) {
      return match
    }
  }

  return null
}

// El listado de gimnasios se cachea por texto de busqueda, asi que hay que recorrer todas
// las entradas ya cargadas en vez de leer una sola query key.
const findGimnasio = (queryClient: QueryClient, idGimnasio: number) => {
  const entries = queryClient.getQueriesData<GimnasioResponse[]>({
    queryKey: queryKeys.entrenamientos.gimnasiosRoot,
  })

  for (const [, gimnasios] of entries) {
    const match = gimnasios?.find((item) => item.id_gimnasio === idGimnasio)

    if (match) {
      return match
    }
  }

  return null
}

const buildEntrenoOptimista = (
  queryClient: QueryClient,
  { id, idLocal, variables, bloqueo }: Pendiente<EntrenoFuerzaCreate>,
): EntrenoFuerzaSerieResponse => {
  const gimnasio = findGimnasio(queryClient, variables.id_gimnasio)

  return {
    id_entrenamiento_fuerza: idLocal,
    client_request_id: id,
    sync_error: bloqueo ?? null,
    estado: "activo",
    inicio_at: variables.inicio_at ?? new Date().toISOString(),
    fin_at: null,
    nombre_gimnasio: gimnasio?.nombre_gimnasio ?? null,
    nombre_cadena: gimnasio?.nombre_cadena ?? null,
    comuna: gimnasio?.comuna ?? null,
    direccion: gimnasio?.direccion ?? null,
    latitud: gimnasio?.latitud ?? null,
    longitud: gimnasio?.longitud ?? null,
    series: [],
  }
}

const buildSerieOptimista = (
  queryClient: QueryClient,
  { id, idLocal, variables }: Pendiente<SerieFuerzaCreate>,
): SerieFuerzaResponse => {
  const ejercicio = findEjercicio(queryClient, variables.id_ejercicio)

  return {
    id_fuerza_detalle: idLocal,
    client_request_id: id,
    es_calentamiento: variables.es_calentamiento,
    cantidad_peso: variables.cantidad_peso,
    repeticiones: variables.repeticiones,
    repeticiones_negativas: variables.repeticiones_negativas ?? 0,
    id_ejercicio: variables.id_ejercicio,
    nombre_ejercicio: ejercicio?.nombre ?? null,
    tipo_ejercicio: ejercicio?.musculo_nombre ?? null,
    subcategoria_ejercicio: ejercicio?.subcategoria_nombre ?? null,
    url_video: ejercicio?.url_video ?? null,
    equipamiento_ejercicio: ejercicio?.equipamiento ?? null,
    url_imagen: ejercicio?.url_imagen ?? null,
    url_animacion: ejercicio?.url_animacion ?? null,
  }
}

const esTipo = <TVariables>(
  pendiente: Pendiente,
  mutationKey: readonly string[],
): pendiente is Pendiente<TVariables> => pendiente.mutationKey.join() === mutationKey.join()

export const esInicio = (pendiente: Pendiente): pendiente is Pendiente<EntrenoFuerzaCreate> =>
  esTipo(pendiente, entrenamientosMutationKeys.entrenoCreate)
export const esSerie = (pendiente: Pendiente): pendiente is Pendiente<SerieFuerzaCreate> =>
  esTipo(pendiente, entrenamientosMutationKeys.serieCreate)
export const esCierre = (pendiente: Pendiente): pendiente is Pendiente<EntrenoFuerzaCierre> =>
  esTipo(pendiente, entrenamientosMutationKeys.entrenoClose)

/** Series y cierre que pertenecen a un entreno de la bandeja. */
export const dependeDe = (pendiente: Pendiente, idEntreno: string) =>
  (esSerie(pendiente) || esCierre(pendiente)) &&
  pendiente.variables.entreno_client_request_id === idEntreno

/**
 * Entreno activo tal como lo ve el usuario: lo que hay en `base` mas lo que todavia no llego
 * al servidor. Es idempotente, asi que sirve igual sobre una respuesta recien traida que
 * sobre el cache que ya la tenia aplicada.
 */
export const aplicarCola = (queryClient: QueryClient, base: ActivoCache): ActivoCache => {
  let activo = base
  // Entreno que habia debajo de uno local: vuelve a verse cuando el local se cierra.
  let debajo: ActivoCache = null

  for (const pendiente of pendientesDe(queryClient)) {
    if (esInicio(pendiente)) {
      if (activo?.client_request_id === pendiente.id) {
        activo = { ...activo, sync_error: pendiente.bloqueo ?? null }
      } else {
        debajo = activo
        activo = buildEntrenoOptimista(queryClient, pendiente)
      }
      continue
    }

    if (!activo || !(esSerie(pendiente) || esCierre(pendiente))) {
      continue
    }

    const idEntreno = pendiente.variables.entreno_client_request_id

    if (idEntreno && idEntreno !== activo.client_request_id) {
      continue
    }

    if (esCierre(pendiente)) {
      activo = debajo ?? null
      debajo = null
    } else if (!activo.series?.some((serie) => serie.client_request_id === pendiente.id)) {
      activo = {
        ...activo,
        series: [...(activo.series ?? []), buildSerieOptimista(queryClient, pendiente)],
      }
    }
  }

  return activo
}

export const registerEntrenamientosMutationDefaults = (queryClient: QueryClient) => {
  const activoKey = queryKeys.entrenamientos.fuerzaActivo

  const mostrarCola = () => {
    queryClient.setQueryData<ActivoCache>(activoKey, (current) =>
      aplicarCola(queryClient, current),
    )
  }

  // No se espera a que termine: con mala senal un refetch puede tardar 15 s y mientras tanto
  // la siguiente serie de la cola no saldria.
  const refrescar = (_data: unknown, error: unknown) => {
    if (quedaEnCola(error)) {
      return
    }

    void queryClient.invalidateQueries({ queryKey: activoKey })
    void queryClient.invalidateQueries({ queryKey: queryKeys.entrenamientos.fuerzaLista })
    // Lo que el usuario hace y con que carga: alimenta el selector del entreno.
    void queryClient.invalidateQueries({ queryKey: queryKeys.entrenamientos.ejerciciosMios })
  }

  // Guardar en la bandeja es lo primero y es sincrono: desde ahi, cerrar la app o recargar
  // no pierde nada. Recien despues se toca la pantalla y la red.
  const registrar = async (
    mutationKey: readonly string[],
    variables: { client_request_id?: string },
  ): Promise<ColaContext> => {
    const id = variables.client_request_id ?? randomUUID()
    encolar(queryClient, { id, mutationKey, variables })
    // Se cancela cualquier refetch en curso para que no pise lo recien registrado.
    await queryClient.cancelQueries({ queryKey: activoKey })
    const previous = queryClient.getQueryData<ActivoCache>(activoKey)
    mostrarCola()
    return { id, previous }
  }

  // Una serie o un cierre no salen antes que el alta de su entreno: si el alta fallo, el
  // servidor los rechazaria por no existir el entreno. Esperan en la bandeja.
  const comprobarEnvio = (variables: SerieFuerzaCreate | EntrenoFuerzaCierre) => {
    comprobarVigente(queryClient, variables.client_request_id)

    if (
      pendientesDe(queryClient).some(
        (item) => esInicio(item) && item.id === variables.entreno_client_request_id,
      )
    ) {
      throw new EnvioRetenidoError()
    }
  }

  const comun = {
    scope: { id: ENTRENO_ACTIVO_SCOPE_ID },
    ...reintentoEntreno,
    meta: { alRestaurar: mostrarCola },
    onSettled: refrescar,
  }

  queryClient.setMutationDefaults(entrenamientosMutationKeys.entrenoCreate, {
    ...comun,
    mutationFn: async (variables: EntrenoFuerzaCreate) => {
      comprobarVigente(queryClient, variables.client_request_id)
      return EntrenamientosAPI.createEntrenoFuerza(variables)
    },
    onMutate: (variables: EntrenoFuerzaCreate) =>
      registrar(entrenamientosMutationKeys.entrenoCreate, variables),
    onSuccess: (created, _variables, context) => {
      const { id } = context as ColaContext
      sacarDeCola(id)
      // La respuesta de abrir no trae `series`: el spread conserva las que ya se hayan
      // registrado mientras esta mutacion esperaba salir.
      queryClient.setQueryData<ActivoCache>(activoKey, (current) =>
        current?.client_request_id === id
          ? { ...current, ...created, client_request_id: id, sync_error: null }
          : current,
      )
    },
    // Un rechazo (tipicamente 409: ya habia otro entreno abierto) no descarta nada: el
    // entreno queda en la bandeja, con sus series, hasta que el usuario decida que hacer
    // (ver components/entrenos-sin-subir.tsx).
    onError: (error, _variables, context) => {
      if (quedaEnCola(error)) {
        return
      }

      const conflicto = isAxiosError(error) && error.response?.status === 409
      bloquearEnCola((context as ColaContext).id, getFriendlyErrorMessage(error), conflicto)
      mostrarCola()
    },
  })

  queryClient.setMutationDefaults(entrenamientosMutationKeys.serieCreate, {
    ...comun,
    mutationFn: async (variables: SerieFuerzaCreate) => {
      comprobarEnvio(variables)
      return EntrenamientosAPI.createSerieFuerza(variables)
    },
    onMutate: (variables: SerieFuerzaCreate) =>
      registrar(entrenamientosMutationKeys.serieCreate, variables),
    onSuccess: (creada: SerieFuerzaResponse, variables, context) => {
      const { id } = context as ColaContext
      sacarDeCola(id)
      quitarFallido(queryClient, variables.client_request_id)
      // La pendiente pasa a ser la real en su mismo lugar, sin esperar el refetch.
      queryClient.setQueryData<ActivoCache>(activoKey, (current) =>
        current
          ? {
              ...current,
              series: current.series?.map((serie) =>
                serie.client_request_id === id
                  ? { ...serie, ...creada, client_request_id: id }
                  : serie,
              ),
            }
          : current,
      )
    },
    // Se quita solo la serie rechazada: las otras siguen su camino. No se pierde, pasa a la
    // bandeja de no sincronizadas, desde donde se reintenta.
    onError: (error, variables, context) => {
      if (quedaEnCola(error)) {
        return
      }

      const { id } = context as ColaContext
      sacarDeCola(id)

      if (variables.client_request_id) {
        const ejercicio = findEjercicio(queryClient, variables.id_ejercicio)
        guardarFallido(queryClient, {
          id: variables.client_request_id,
          tipo: "serie",
          payload: variables,
          descripcion: `${ejercicio?.nombre ?? "Serie"} · ${variables.cantidad_peso} kg × ${variables.repeticiones}`,
          error,
        })
      }

      queryClient.setQueryData<ActivoCache>(activoKey, (current) =>
        current
          ? {
              ...current,
              series: (current.series ?? []).filter((item) => item.client_request_id !== id),
            }
          : current,
      )
    },
  })

  queryClient.setMutationDefaults(entrenamientosMutationKeys.entrenoClose, {
    ...comun,
    mutationFn: async (variables: EntrenoFuerzaCierre) => {
      comprobarEnvio(variables)
      return EntrenamientosAPI.closeEntrenoFuerzaActivo(variables)
    },
    onMutate: (variables: EntrenoFuerzaCierre) =>
      registrar(entrenamientosMutationKeys.entrenoClose, variables),
    onSuccess: (_cerrado, _variables, context) => sacarDeCola((context as ColaContext).id),
    onError: (error, _variables, context) => {
      if (quedaEnCola(error)) {
        return
      }

      const { id, previous } = context as ColaContext
      sacarDeCola(id)

      // 404: el servidor ya no tiene nada abierto, que es justo lo que se queria. En otro
      // caso el entreno sigue activo y vuelve a verse. Tras recargar no hay `previous`, y el
      // refetch de onSettled trae el estado real.
      const yaNoExiste = isAxiosError(error) && error.response?.status === 404

      if (previous !== undefined && !yaNoExiste) {
        queryClient.setQueryData<ActivoCache>(activoKey, previous)
      }
    },
  })
}

/** Saca de la bandeja un entreno que no subio, con sus series y su cierre. */
export const descartarEntreno = (queryClient: QueryClient, idEntreno: string) => {
  const suyos = pendientesDe(queryClient).filter((item) => dependeDe(item, idEntreno))
  descartarDeCola(idEntreno, ...suyos.map((item) => item.id))

  const activoKey = queryKeys.entrenamientos.fuerzaActivo
  queryClient.setQueryData<ActivoCache>(activoKey, (current) =>
    current?.client_request_id === idEntreno ? null : current,
  )
  void queryClient.invalidateQueries({ queryKey: activoKey })
}

/**
 * Sube un entreno que choco con otro que seguia abierto en el servidor: cierra ese otro y
 * vuelve a enviar este.
 */
export const cerrarOtroYSubir = async (queryClient: QueryClient) => {
  try {
    // Sin clave de entreno el servidor cierra el que tiene activo, que es el otro.
    await EntrenamientosAPI.closeEntrenoFuerzaActivo({ client_request_id: randomUUID() })
  } catch (error) {
    // 404: ya no habia otro abierto, el camino esta libre.
    if (!(isAxiosError(error) && error.response?.status === 404)) {
      throw error
    }
  }

  void restaurarCola(queryClient)
}

export type QueueableActionResult = Promise<
  { ok: true; queued?: boolean } | { ok: false; message: string }
>

/** Lo que se espera la respuesta antes de soltar el formulario. */
const ESPERA_FORMULARIO_MS = 2_500

/**
 * Registra sin hacer esperar al usuario por la red.
 *
 * El registro queda a salvo en la bandeja apenas se llama a la mutacion, asi que la
 * respuesta solo importa para mostrar al tiro un rechazo. Si no llega pronto (sin red, wifi
 * sin internet real) se sigue de largo y la cola lo envia sola. Con `hayCola` ni se espera:
 * va detras de otros que todavia no salen.
 */
export const runEntrenoActivoAction = async <TData, TVariables>(
  mutation: Pick<UseMutationResult<TData, Error, TVariables>, "mutate" | "mutateAsync">,
  variables: TVariables,
  hayCola = false,
): QueueableActionResult => {
  if (isAppOffline() || hayCola) {
    mutation.mutate(variables)
    return { ok: true, queued: true }
  }

  let reloj: ReturnType<typeof setTimeout> | undefined
  const demora = new Promise<{ ok: true; queued: true }>((resolve) => {
    reloj = setTimeout(() => resolve({ ok: true, queued: true }), ESPERA_FORMULARIO_MS)
  })
  const envio = mutation.mutateAsync(variables).then(
    () => ({ ok: true as const }),
    (error: unknown) =>
      quedaEnCola(error)
        ? { ok: true as const, queued: true }
        : { ok: false as const, message: getFriendlyErrorMessage(error) },
  )

  const resultado = await Promise.race([envio, demora])
  clearTimeout(reloj)
  return resultado
}
