import { QueryClient, onlineManager } from "@tanstack/react-query"
import { AxiosError, AxiosHeaders } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/modules/entrenamientos/api/entrenamientos.api", () => ({
  EntrenamientosAPI: {
    createEntrenoFuerza: vi.fn(),
    createSerieFuerza: vi.fn(),
    closeEntrenoFuerzaActivo: vi.fn(),
  },
}))

import { pendientesDe, restaurarCola } from "@/lib/bandeja-salida"
import { queryKeys } from "@/lib/query-keys"
import {
  FALLIDOS_KEY,
  cargarFallidos,
  registerFallidosDefaults,
  reintentoEntreno,
} from "@/lib/sync-fallidos"
import { EntrenamientosAPI } from "@/modules/entrenamientos/api/entrenamientos.api"
import {
  aplicarCola,
  cerrarOtroYSubir,
  descartarEntreno,
  entrenamientosMutationKeys,
  registerEntrenamientosMutationDefaults,
  runEntrenoActivoAction,
} from "@/modules/entrenamientos/offline/entrenamientos-offline"
import type { EntrenoFuerzaSerieResponse } from "@/modules/entrenamientos/types/entrenamientos"

/**
 * Los casos con los que un entreno se perdia de verdad. Cada `abrirApp` es una recarga sin
 * nada en el cache: lo unico que sobrevive es la bandeja, que es lo que se quiere probar.
 */

const ACTIVO = queryKeys.entrenamientos.fuerzaActivo
const settle = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))

const errorHttp = (status?: number) =>
  new AxiosError(
    "fallo",
    "ERR",
    undefined,
    undefined,
    status === undefined
      ? undefined
      : { status, statusText: "", headers: {}, config: { headers: new AxiosHeaders() }, data: {} },
  )

const abrirApp = (usuario = 1) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0 } } })
  registerEntrenamientosMutationDefaults(client)
  registerFallidosDefaults(client)
  client.setQueryData(queryKeys.auth.profile, { id_usuario: usuario })
  return client
}

const lanzar = (client: QueryClient, mutationKey: readonly string[], variables: unknown) =>
  void client
    .getMutationCache()
    .build(client, { mutationKey })
    .execute(variables)
    .catch(() => undefined)

const iniciar = (client: QueryClient, id = "entreno-a") =>
  lanzar(client, entrenamientosMutationKeys.entrenoCreate, { id_gimnasio: 1, client_request_id: id })
const serie = (client: QueryClient, id: string, entreno = "entreno-a") =>
  lanzar(client, entrenamientosMutationKeys.serieCreate, {
    id_ejercicio: 1,
    es_calentamiento: false,
    cantidad_peso: 80,
    repeticiones: 8,
    client_request_id: id,
    entreno_client_request_id: entreno,
  })
const cerrar = (client: QueryClient, entreno = "entreno-a") =>
  lanzar(client, entrenamientosMutationKeys.entrenoClose, {
    client_request_id: `cierre-${entreno}`,
    entreno_client_request_id: entreno,
  })

const activo = (client: QueryClient) =>
  client.getQueryData<EntrenoFuerzaSerieResponse | null>(ACTIVO)
const ids = (client: QueryClient) => pendientesDe(client).map((item) => item.id)

let recibido: string[] = []

const servidorOk = () => {
  vi.mocked(EntrenamientosAPI.createEntrenoFuerza).mockImplementation(async (payload) => {
    recibido.push(payload.client_request_id!)
    return {
      id_entrenamiento: 1,
      id_entrenamiento_fuerza: 9,
      estado: "activo",
      inicio_at: "2026-12-31T10:00:00",
      fin_at: null,
    }
  })
  vi.mocked(EntrenamientosAPI.createSerieFuerza).mockImplementation(async (payload) => {
    recibido.push(payload.client_request_id!)
    return {
      id_fuerza_detalle: 50 + recibido.length,
      es_calentamiento: false,
      cantidad_peso: 80,
      repeticiones: 8,
    }
  })
  vi.mocked(EntrenamientosAPI.closeEntrenoFuerzaActivo).mockImplementation(async (payload) => {
    recibido.push(payload.client_request_id)
    return {
      id_entrenamiento: 1,
      id_entrenamiento_fuerza: 9,
      estado: "cerrado",
      inicio_at: "2026-12-31T10:00:00",
      fin_at: "2026-12-31T11:00:00",
    }
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  recibido = []
  onlineManager.setOnline(true)
})

afterEach(() => {
  vi.restoreAllMocks()
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe("bandeja de salida", () => {
  it("queda en disco en el mismo instante en que se registra, sin esperar nada", () => {
    const client = abrirApp()
    onlineManager.setOnline(false)
    iniciar(client)
    expect(ids(client)).toEqual(["entreno-a"])
  })

  it("empezar offline y recargar al tiro conserva el entreno y lo envia al reconectar", async () => {
    const antes = abrirApp()
    onlineManager.setOnline(false)
    iniciar(antes)

    const despues = abrirApp()
    void restaurarCola(despues)
    expect(activo(despues)?.client_request_id).toBe("entreno-a")
    await settle()

    servidorOk()
    onlineManager.setOnline(true)
    await despues.resumePausedMutations()
    await settle()

    expect(recibido).toEqual(["entreno-a"])
    expect(ids(despues)).toEqual([])
    expect(activo(despues)?.id_entrenamiento_fuerza).toBe(9)
  })

  it("entreno completo offline: sobrevive a la recarga y sube completo y en orden", async () => {
    const antes = abrirApp()
    onlineManager.setOnline(false)
    iniciar(antes)
    serie(antes, "s1")
    serie(antes, "s2")
    cerrar(antes)
    await settle()
    expect(activo(antes)).toBeNull()

    const despues = abrirApp()
    void restaurarCola(despues)
    expect(activo(despues)).toBeNull()

    servidorOk()
    onlineManager.setOnline(true)
    await despues.resumePausedMutations()
    await settle()
    expect(recibido).toEqual(["entreno-a", "s1", "s2", "cierre-entreno-a"])
  })

  it("la red mala no agota los reintentos; un error 500 propio del registro si", () => {
    expect(reintentoEntreno.retry(500, errorHttp())).toBe(true)
    expect(reintentoEntreno.retry(500, errorHttp(502))).toBe(true)
    expect(reintentoEntreno.retry(4, errorHttp(500))).toBe(false)
    expect(reintentoEntreno.retry(0, errorHttp(409))).toBe(false)
  })

  it("sesion vencida: nada sale de la bandeja y sube al volver a entrar", async () => {
    const antes = abrirApp()
    vi.mocked(EntrenamientosAPI.createEntrenoFuerza).mockRejectedValue(errorHttp(401))
    iniciar(antes)
    serie(antes, "s1")
    cerrar(antes)
    await settle()
    expect(ids(antes)).toEqual(["entreno-a", "s1", "cierre-entreno-a"])
    expect(EntrenamientosAPI.createSerieFuerza).not.toHaveBeenCalled()

    servidorOk()
    const despues = abrirApp()
    await restaurarCola(despues)
    expect(recibido).toEqual(["entreno-a", "s1", "cierre-entreno-a"])
  })

  it("con otro usuario no se muestra ni se envia", async () => {
    const antes = abrirApp(1)
    onlineManager.setOnline(false)
    iniciar(antes)
    await settle()
    onlineManager.setOnline(true)
    servidorOk()

    const otro = abrirApp(2)
    await restaurarCola(otro)
    expect(recibido).toEqual([])
    expect(ids(otro)).toEqual([])
    expect(ids(abrirApp(1))).toEqual(["entreno-a"])
  })

  it("409: series y cierre esperan, y suben al cerrar el otro entreno", async () => {
    const client = abrirApp()
    servidorOk()
    vi.mocked(EntrenamientosAPI.createEntrenoFuerza).mockRejectedValueOnce(errorHttp(409))
    iniciar(client)
    serie(client, "s1")
    cerrar(client)
    await settle()

    expect(recibido).toEqual([])
    expect(pendientesDe(client)[0]).toMatchObject({ id: "entreno-a", conflicto: true })
    expect(client.getQueryData(FALLIDOS_KEY) ?? []).toEqual([])

    await cerrarOtroYSubir(client)
    await settle()
    expect(recibido.slice(1)).toEqual(["entreno-a", "s1", "cierre-entreno-a"])
    expect(ids(client)).toEqual([])
  })

  it("descartar un entreno rechazado no toca los registros de otro", async () => {
    const client = abrirApp()
    vi.mocked(EntrenamientosAPI.createEntrenoFuerza).mockRejectedValue(errorHttp(409))
    iniciar(client, "entreno-d")
    serie(client, "d1", "entreno-d")
    await settle()
    onlineManager.setOnline(false)
    serie(client, "d2", "entreno-b")

    descartarEntreno(client, "entreno-d")
    expect(ids(client)).toEqual(["d2"])
    expect(activo(client)).toBeNull()
  })

  it("un refetch a mitad de la cola conserva lo pendiente y no duplica lo que ya llego", async () => {
    const client = abrirApp()
    onlineManager.setOnline(false)
    serie(client, "s1")
    serie(client, "s2")
    const delServidor: EntrenoFuerzaSerieResponse = {
      id_entrenamiento_fuerza: 9,
      client_request_id: "entreno-a",
      estado: "activo",
      inicio_at: "2026-12-31T10:00:00",
      fin_at: null,
      series: [
        {
          id_fuerza_detalle: 50,
          client_request_id: "s1",
          es_calentamiento: false,
          cantidad_peso: 80,
          repeticiones: 8,
        },
      ],
    }
    const vista = aplicarCola(client, delServidor)
    expect(vista?.series?.map((item) => item.client_request_id)).toEqual(["s1", "s2"])
    expect(aplicarCola(client, vista)?.series).toHaveLength(2)
  })

  it("una serie rechazada sobrevive al borrado del cache por sesion vencida", async () => {
    const antes = abrirApp()
    vi.mocked(EntrenamientosAPI.createSerieFuerza).mockRejectedValue(errorHttp(422))
    serie(antes, "s1")
    await settle()

    const despues = abrirApp()
    cargarFallidos(despues)
    expect(despues.getQueryData(FALLIDOS_KEY)).toMatchObject([{ id: "s1" }])
  })
})

describe("el formulario no se queda pegado", () => {
  it("con la red colgada suelta el formulario a los 2,5 s", async () => {
    vi.useFakeTimers()
    try {
      const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(() => new Promise<never>(() => {})) }
      const resultado = runEntrenoActivoAction(mutation, {})
      await vi.advanceTimersByTimeAsync(2_500)
      expect(await resultado).toEqual({ ok: true, queued: true })
    } finally {
      vi.useRealTimers()
    }
  })
})
