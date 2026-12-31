"use client"

import { createContext, ReactNode, useContext, useMemo } from "react"
import {
  onlineManager,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { toast } from "sonner"
import { getFriendlyErrorMessage } from "@/lib/error-messages"
import { runOnlineOnlyAction } from "@/lib/online-only"
import { quitarFallido } from "@/lib/sync-fallidos"
import { queryKeys } from "@/lib/query-keys"
import { FinanzasAPI } from "@/modules/finanzas/api/finanzas.api"
import {
  finanzasMutationKeys,
  getLocalDateTime,
} from "@/modules/finanzas/offline/movimientos-offline"
import {
  BancoCreate,
  CategoriaCreate,
  CategoriaPatch,
  CategoriaResponse,
  CuentaCreate,
  CuentaPatch,
  DeudaCreate,
  DeudaPatch,
  DeudaResponse,
  MetasGastoUpdate,
  MovimientoCreate,
  MovimientoItemCreate,
  MovimientoItemPatch,
  MovimientoPatch,
  MovimientoResponse,
  MovimientosFiltros,
  ProductoFinancieroResponse,
  ReglaCategoriaCreate,
} from "@/modules/finanzas/types/finanzas"

const MOVIMIENTOS_LIMIT = 20
const ONE_MINUTE = 1000 * 60
const FIVE_MINUTES = ONE_MINUTE * 5
const ONE_DAY = ONE_MINUTE * 60 * 24
const ONE_WEEK = ONE_DAY * 7

type FinanzasContextValue = ReturnType<typeof useFinanzasState>
type ActionResult = Promise<
  { ok: true; queued?: boolean; idMovimiento?: number } | { ok: false; message: string }
>
type ActionFailure = { ok: false; message: string }

const FinanzasContext = createContext<FinanzasContextValue | null>(null)
const persistMeta = { persist: true }

export function useAnaliticaResumen(params?: { year?: number; month?: number }) {
  return useQuery({
    queryKey: queryKeys.finanzas.analiticaResumen(params),
    queryFn: () => FinanzasAPI.getAnaliticaResumen(params),
    staleTime: FIVE_MINUTES,
  })
}

export function useAnaliticaDiaria(year: number, month: number) {
  return useQuery({
    queryKey: queryKeys.finanzas.analiticaDiaria(year, month),
    queryFn: () => FinanzasAPI.getAnaliticaDiaria({ year, month }),
    staleTime: FIVE_MINUTES,
  })
}

const MOVIMIENTOS_FILTRADOS_LIMIT = 50

/**
 * Movimientos con filtros (mes, tipo, categoria, cuenta, texto). Sin filtros usar la lista
 * principal de useFinanzas: es la que lleva los pendientes offline.
 */
export function useMovimientosFiltrados(filtros: MovimientosFiltros, enabled = true) {
  return useInfiniteQuery({
    queryKey: queryKeys.finanzas.movimientosFiltrados(filtros),
    queryFn: ({ pageParam }) =>
      FinanzasAPI.getMovimientos({ ...filtros, offset: pageParam, limit: MOVIMIENTOS_FILTRADOS_LIMIT }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) =>
      lastPage.items.length === MOVIMIENTOS_FILTRADOS_LIMIT ? lastPage.offset + lastPage.items.length : undefined,
    staleTime: ONE_MINUTE,
    enabled,
  })
}

/** Categorias visibles incluidas las archivadas, para la pantalla que las administra. */
export function useCategoriasTodas() {
  return useQuery({
    queryKey: queryKeys.finanzas.categoriasTodas,
    queryFn: () => FinanzasAPI.getCategorias({ incluir_archivadas: true, incluir_ocultas: true }),
    staleTime: FIVE_MINUTES,
  })
}

/** Ocultar o mostrar una categoria: cambia la lista del formulario y la de metas. */
export function useOcultarCategoria() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ idCategoria, oculta }: { idCategoria: number; oculta: boolean }) =>
      FinanzasAPI.ocultarCategoria(idCategoria, oculta),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.categorias }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.metasGasto }),
      ]),
  })
}

/** Activa o apaga el aviso para detallar la boleta de los gastos del Atajo en una categoria. */
export function usePedirDetalleCategoria() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ idCategoria, pedirDetalle }: { idCategoria: number; pedirDetalle: boolean }) =>
      FinanzasAPI.pedirDetalleCategoria(idCategoria, pedirDetalle),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.categorias }),
  })
}

/** Reglas por comercio que asignan la categoria al registrar sin categoria o como «Otros». */
export function useReglasCategoria() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: queryKeys.finanzas.reglasCategoria,
    queryFn: FinanzasAPI.getReglasCategoria,
    staleTime: FIVE_MINUTES,
  })
  const invalidar = () => queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.reglasCategoria })
  const guardar = useMutation({
    mutationFn: (reglas: ReglaCategoriaCreate[]) => FinanzasAPI.guardarReglasCategoria(reglas),
    onSuccess: invalidar,
  })
  const eliminar = useMutation({
    mutationFn: (idRegla: number) => FinanzasAPI.deleteReglaCategoria(idRegla),
    onSuccess: invalidar,
  })
  return { ...query, guardar, eliminar }
}

/**
 * Productos detallados de un gasto. Cada respuesta trae el movimiento completo, que
 * reemplaza al del cache del detalle; la lista se invalida porque muestra el total.
 */
export function useMovimientoItems(idMovimiento: number) {
  const queryClient = useQueryClient()

  const alGuardar = async (movimiento: MovimientoResponse) => {
    queryClient.setQueryData(queryKeys.finanzas.movimiento(movimiento.id_transaccion), movimiento)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.movimientos }),
      queryClient.invalidateQueries({ queryKey: queryKeys.catalogo.productosFrecuentes }),
    ])
  }

  const agregar = useMutation({
    mutationFn: (payload: MovimientoItemCreate) => FinanzasAPI.addMovimientoItem(idMovimiento, payload),
    onSuccess: alGuardar,
  })
  const editar = useMutation({
    mutationFn: ({ idItem, payload }: { idItem: number; payload: MovimientoItemPatch }) =>
      FinanzasAPI.updateMovimientoItem(idMovimiento, idItem, payload),
    onSuccess: alGuardar,
  })
  const quitar = useMutation({
    mutationFn: (idItem: number) => FinanzasAPI.deleteMovimientoItem(idMovimiento, idItem),
    onSuccess: alGuardar,
  })

  return {
    agregarItem: (payload: MovimientoItemCreate) => runOnlineOnlyAction(() => agregar.mutateAsync(payload)),
    editarItem: (idItem: number, payload: MovimientoItemPatch) =>
      runOnlineOnlyAction(() => editar.mutateAsync({ idItem, payload })),
    quitarItem: (idItem: number) => runOnlineOnlyAction(() => quitar.mutateAsync(idItem)),
    guardandoItem: agregar.isPending || editar.isPending || quitar.isPending,
  }
}

export function useDeudas() {
  return useQuery({
    queryKey: queryKeys.finanzas.deudas,
    queryFn: FinanzasAPI.getDeudas,
    staleTime: ONE_MINUTE,
  })
}

export function useDeuda(idDeuda: number) {
  return useQuery({
    queryKey: queryKeys.finanzas.deuda(idDeuda),
    queryFn: () => FinanzasAPI.getDeuda(idDeuda),
    staleTime: ONE_MINUTE,
    enabled: Number.isFinite(idDeuda),
  })
}

/** Crear, editar y borrar deudas. Los abonos son movimientos: se registran con useFinanzas. */
export function useDeudasMutations() {
  const queryClient = useQueryClient()
  const alCambiar = () => queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.deudas })

  const crear = useMutation({ mutationFn: FinanzasAPI.createDeuda, onSuccess: alCambiar })
  const editar = useMutation({
    mutationFn: ({ idDeuda, payload }: { idDeuda: number; payload: DeudaPatch }) =>
      FinanzasAPI.updateDeuda(idDeuda, payload),
    onSuccess: alCambiar,
  })
  const eliminar = useMutation({
    mutationFn: FinanzasAPI.deleteDeuda,
    onSuccess: (_data, idDeuda) => {
      queryClient.removeQueries({ queryKey: queryKeys.finanzas.deuda(idDeuda) })
      // Sus abonos quedan sin deuda: cambia el detalle de esos movimientos.
      return Promise.all([
        alCambiar(),
        queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.movimientos }),
        queryClient.invalidateQueries({ queryKey: ["finanzas", "movimiento"] }),
      ])
    },
  })

  return {
    /** Devuelve la deuda creada para poder navegar a ella. */
    crearDeuda: async (payload: DeudaCreate): Promise<{ ok: true; deuda: DeudaResponse } | ActionFailure> => {
      let deuda: DeudaResponse | undefined
      const result = await runOnlineOnlyAction(async () => {
        deuda = await crear.mutateAsync(payload)
      })
      return result.ok && deuda ? { ok: true, deuda } : (result as ActionFailure)
    },
    editarDeuda: (idDeuda: number, payload: DeudaPatch) =>
      runOnlineOnlyAction(() => editar.mutateAsync({ idDeuda, payload })),
    eliminarDeuda: (idDeuda: number) => runOnlineOnlyAction(() => eliminar.mutateAsync(idDeuda)),
    guardandoDeuda: crear.isPending || editar.isPending,
    eliminandoDeuda: eliminar.isPending,
  }
}

export function useMovimiento(idMovimiento: number) {
  return useQuery({
    queryKey: queryKeys.finanzas.movimiento(idMovimiento),
    queryFn: () => FinanzasAPI.getMovimientoById(idMovimiento),
    staleTime: ONE_MINUTE,
    enabled: Number.isFinite(idMovimiento),
  })
}

export function useAnaliticaTendencia(months = 6) {
  return useQuery({
    queryKey: queryKeys.finanzas.analiticaTendencia(months),
    queryFn: () => FinanzasAPI.getAnaliticaTendenciaMensual({ months }),
    staleTime: FIVE_MINUTES,
  })
}

export function useAnaliticaDistribucionCategorias(params?: {
  year?: number
  month?: number
  tipo_movimiento?: "gasto" | "ingreso"
}) {
  return useQuery({
    queryKey: queryKeys.finanzas.analiticaDistribucionCategorias(params),
    queryFn: () => FinanzasAPI.getAnaliticaDistribucionCategorias(params),
    staleTime: FIVE_MINUTES,
  })
}

/** Gasto de la semana que contiene ``fecha`` (YYYY-MM-DD); sin ella, la actual. */
export function useResumenSemanal(fecha?: string) {
  return useQuery({
    queryKey: queryKeys.finanzas.analiticaSemanal(fecha),
    queryFn: () => FinanzasAPI.getResumenSemanal(fecha),
    staleTime: ONE_MINUTE,
  })
}

export function useTendenciaSemanal(semanas = 8) {
  return useQuery({
    queryKey: queryKeys.finanzas.analiticaSemanas(semanas),
    queryFn: () => FinanzasAPI.getTendenciaSemanal(semanas),
    staleTime: FIVE_MINUTES,
  })
}

/** Meta semanal y configuracion por categoria. Guardar recalcula toda la analitica semanal. */
export function useMetasGasto() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: queryKeys.finanzas.metasGasto,
    queryFn: FinanzasAPI.getMetasGasto,
    staleTime: FIVE_MINUTES,
  })
  const guardar = useMutation({
    mutationFn: (payload: MetasGastoUpdate) => FinanzasAPI.updateMetasGasto(payload),
    onSuccess: async (metas) => {
      queryClient.setQueryData(queryKeys.finanzas.metasGasto, metas)
      await queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.analitica })
    },
  })
  return { ...query, guardar }
}

const useFinanzasState = () => {
  const queryClient = useQueryClient()

  const bancosQuery = useQuery({
    queryKey: queryKeys.finanzas.bancos,
    queryFn: FinanzasAPI.getBancos,
    staleTime: ONE_DAY,
    gcTime: ONE_WEEK,
    meta: persistMeta,
  })
  const categoriasQuery = useQuery({
    queryKey: queryKeys.finanzas.categorias,
    queryFn: () => FinanzasAPI.getCategorias(),
    staleTime: ONE_DAY,
    gcTime: ONE_WEEK,
    meta: persistMeta,
  })
  const cuentasQuery = useQuery({
    queryKey: queryKeys.finanzas.cuentas,
    queryFn: FinanzasAPI.getCuentas,
    staleTime: FIVE_MINUTES,
    meta: persistMeta,
  })
  const movimientosQuery = useInfiniteQuery({
    queryKey: queryKeys.finanzas.movimientos,
    queryFn: ({ pageParam }) =>
      FinanzasAPI.getMovimientos({ offset: pageParam, limit: MOVIMIENTOS_LIMIT }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) =>
      lastPage.items.length === MOVIMIENTOS_LIMIT
        ? lastPage.offset + lastPage.items.length
        : undefined,
    staleTime: ONE_MINUTE,
    // Se persisten todas las paginas ya cargadas, no solo la primera: al volver sin red
    // el historico se ve igual que como quedo.
    meta: persistMeta,
  })

  const bancos = bancosQuery.data ?? []
  const categorias = categoriasQuery.data ?? []
  const cuentas = cuentasQuery.data ?? []
  const movimientos = useMemo(
    () => movimientosQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [movimientosQuery.data]
  )
  const totalGastoMensual = movimientosQuery.data?.pages.at(-1)?.total_gasto_mensual ?? 0

  const invalidateFinanzas = async (...keys: readonly (readonly unknown[])[]) => {
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  }

  const bancoCreateMutation = useMutation({
    mutationFn: FinanzasAPI.createBanco,
    onSuccess: () =>
      invalidateFinanzas(queryKeys.finanzas.bancos, queryKeys.finanzas.productosRoot),
  })
  const bancoUpdateMutation = useMutation({
    mutationFn: ({ idBanco, payload }: { idBanco: number; payload: BancoCreate }) =>
      FinanzasAPI.updateBanco(idBanco, payload),
    onSuccess: () =>
      invalidateFinanzas(queryKeys.finanzas.bancos, queryKeys.finanzas.productosRoot),
  })
  const bancoDeleteMutation = useMutation({
    mutationFn: FinanzasAPI.deleteBanco,
    onSuccess: () =>
      invalidateFinanzas(queryKeys.finanzas.bancos, queryKeys.finanzas.productosRoot),
  })

  const categoriaCreateMutation = useMutation({
    mutationFn: FinanzasAPI.createCategoria,
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.categorias),
  })
  const categoriaUpdateMutation = useMutation({
    mutationFn: ({ idCategoria, payload }: { idCategoria: number; payload: CategoriaPatch }) =>
      FinanzasAPI.updateCategoria(idCategoria, payload),
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.categorias),
  })
  const categoriaDeleteMutation = useMutation({
    mutationFn: FinanzasAPI.deleteCategoria,
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.categorias),
  })

  const cuentaCreateMutation = useMutation({
    mutationFn: FinanzasAPI.createCuenta,
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.cuentas),
  })
  const cuentaUpdateMutation = useMutation({
    mutationFn: ({ idCuenta, payload }: { idCuenta: number; payload: CuentaPatch }) =>
      FinanzasAPI.updateCuenta(idCuenta, payload),
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.cuentas),
  })
  const cuentaSaldoMutation = useMutation({
    mutationFn: ({ idCuenta, saldo }: { idCuenta: number; saldo: number }) =>
      FinanzasAPI.declararSaldoCuenta(idCuenta, saldo),
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.cuentas),
  })
  const cuentaDeleteMutation = useMutation({
    mutationFn: FinanzasAPI.deleteCuenta,
    onSuccess: () => invalidateFinanzas(queryKeys.finanzas.cuentas),
  })

  // La funcion y los callbacks viven en los defaults globales para que TanStack pueda
  // reconstruir esta mutacion despues de cerrar o recargar la PWA.
  const movimientoCreateMutation = useMutation<
    MovimientoResponse,
    Error,
    MovimientoCreate
  >({
    mutationKey: finanzasMutationKeys.movimientoCreate,
  })
  const movimientoUpdateMutation = useMutation({
    mutationFn: ({
      idMovimiento,
      payload,
    }: {
      idMovimiento: number
      payload: MovimientoPatch
    }) => FinanzasAPI.updateMovimiento(idMovimiento, payload),
    onSuccess: (movimiento) => {
      queryClient.setQueryData(queryKeys.finanzas.movimiento(movimiento.id_transaccion), movimiento)
      return invalidateFinanzas(
        queryKeys.finanzas.movimientos,
        queryKeys.finanzas.analitica,
        queryKeys.finanzas.deudas,
        queryKeys.finanzas.cuentas,
      )
    },
  })
  const movimientoDeleteMutation = useMutation({
    mutationFn: FinanzasAPI.deleteMovimiento,
    onSuccess: (_data, idMovimiento) => {
      queryClient.removeQueries({ queryKey: queryKeys.finanzas.movimiento(idMovimiento) })
      return invalidateFinanzas(
        queryKeys.finanzas.movimientos,
        queryKeys.finanzas.analitica,
        queryKeys.finanzas.deudas,
        queryKeys.finanzas.cuentas,
      )
    },
  })

  const fetchCatalogos = async () => {
    await invalidateFinanzas(
      queryKeys.finanzas.bancos,
      queryKeys.finanzas.categorias,
      queryKeys.finanzas.cuentas,
      queryKeys.finanzas.movimientos
    )
  }

  const loadMoreMovimientos = async () => {
    try {
      await movimientosQuery.fetchNextPage()
    } catch (err) {
      toast.error("No se pudieron cargar más movimientos", {
        description: getFriendlyErrorMessage(err),
      })
    }
  }

  const getProductosByBanco = async (idBanco: number): Promise<ProductoFinancieroResponse[]> => {
    try {
      return await queryClient.fetchQuery({
        queryKey: queryKeys.finanzas.productos(idBanco),
        queryFn: () => FinanzasAPI.getProductosFinancieros({ id_banco: idBanco }),
        staleTime: ONE_DAY,
        gcTime: ONE_WEEK,
      })
    } catch (err) {
      toast.error("No pudimos cargar los productos del banco", {
        description: getFriendlyErrorMessage(err),
      })
      return []
    }
  }

  const error =
    bancosQuery.error ??
    categoriasQuery.error ??
    cuentasQuery.error ??
    movimientosQuery.error ??
    null

  return {
    bancos,
    categorias,
    cuentas,
    movimientos,
    totalGastoMensual,
    hasMoreMovimientos: Boolean(movimientosQuery.hasNextPage),
    loadingMoreMovimientos: movimientosQuery.isFetchingNextPage,
    loadingCatalogos:
      bancosQuery.isLoading ||
      categoriasQuery.isLoading ||
      cuentasQuery.isLoading ||
      movimientosQuery.isLoading,
    submittingCuenta:
      cuentaCreateMutation.isPending ||
      cuentaUpdateMutation.isPending ||
      cuentaSaldoMutation.isPending ||
      cuentaDeleteMutation.isPending,
    submittingMovimiento:
      (movimientoCreateMutation.isPending && !movimientoCreateMutation.isPaused) ||
      movimientoUpdateMutation.isPending,
    error: error ? getFriendlyErrorMessage(error) : null,
    fetchCatalogos,
    loadMoreMovimientos,
    crearBanco: (payload: BancoCreate) => runOnlineOnlyAction(() => bancoCreateMutation.mutateAsync(payload)),
    editarBanco: (idBanco: number, payload: BancoCreate) =>
      runOnlineOnlyAction(() => bancoUpdateMutation.mutateAsync({ idBanco, payload })),
    eliminarBanco: (idBanco: number) => runOnlineOnlyAction(() => bancoDeleteMutation.mutateAsync(idBanco)),
    /** Devuelve la categoria creada para poder seleccionarla de inmediato. */
    crearCategoria: async (
      payload: CategoriaCreate,
    ): Promise<{ ok: true; categoria: CategoriaResponse } | ActionFailure> => {
      let categoria: CategoriaResponse | undefined
      const result = await runOnlineOnlyAction(async () => {
        categoria = await categoriaCreateMutation.mutateAsync(payload)
      })
      return result.ok && categoria ? { ok: true, categoria } : (result as ActionFailure)
    },
    editarCategoria: (idCategoria: number, payload: CategoriaPatch) =>
      runOnlineOnlyAction(() => categoriaUpdateMutation.mutateAsync({ idCategoria, payload })),
    eliminarCategoria: (idCategoria: number) =>
      runOnlineOnlyAction(() => categoriaDeleteMutation.mutateAsync(idCategoria)),
    crearCuenta: (payload: CuentaCreate) => runOnlineOnlyAction(() => cuentaCreateMutation.mutateAsync(payload)),
    editarCuenta: (idCuenta: number, payload: CuentaPatch) =>
      runOnlineOnlyAction(() => cuentaUpdateMutation.mutateAsync({ idCuenta, payload })),
    declararSaldo: (idCuenta: number, saldo: number) =>
      runOnlineOnlyAction(() => cuentaSaldoMutation.mutateAsync({ idCuenta, saldo })),
    eliminarCuenta: (idCuenta: number) => runOnlineOnlyAction(() => cuentaDeleteMutation.mutateAsync(idCuenta)),
    crearMovimiento: async (datos: MovimientoCreate): ActionResult => {
      // La cola puede salir horas despues: sin fecha explicita el backend registraria la hora
      // en que sincronizo y no la del gasto. Va siempre, porque con wifi sin internet real el
      // telefono se cree conectado.
      const payload = { ...datos, created_at: datos.created_at ?? getLocalDateTime() }

      if (!onlineManager.isOnline()) {
        movimientoCreateMutation.mutate(payload)
        return { ok: true, queued: true }
      }

      // El id del movimiento creado permite ofrecer "detallar productos" al confirmar.
      let creado: MovimientoResponse | undefined
      const result = await runOnlineOnlyAction(async () => {
        creado = await movimientoCreateMutation.mutateAsync(payload)
      })
      if (!result.ok) {
        // El formulario muestra el error y conserva los datos: no va ademas a la bandeja.
        quitarFallido(queryClient, payload.client_request_id)
        return result
      }
      return { ok: true, idMovimiento: creado?.id_transaccion }
    },
    // Desde la bandeja de no sincronizados: si vuelve a fallar tiene que quedarse ahi.
    reintentarMovimiento: async (payload: MovimientoCreate): ActionResult => {
      if (!onlineManager.isOnline()) {
        movimientoCreateMutation.mutate(payload)
        return { ok: true, queued: true }
      }
      return runOnlineOnlyAction(() => movimientoCreateMutation.mutateAsync(payload))
    },
    editarMovimiento: (idMovimiento: number, payload: MovimientoPatch) =>
      runOnlineOnlyAction(() => movimientoUpdateMutation.mutateAsync({ idMovimiento, payload })),
    eliminarMovimiento: (idMovimiento: number) =>
      runOnlineOnlyAction(() => movimientoDeleteMutation.mutateAsync(idMovimiento)),
    eliminandoMovimiento: movimientoDeleteMutation.isPending,
    getProductosByBanco,
  }
}

export function FinanzasProvider({ children }: { children: ReactNode }) {
  const value = useFinanzasState()
  return <FinanzasContext.Provider value={value}>{children}</FinanzasContext.Provider>
}

export const useFinanzas = () => {
  const context = useContext(FinanzasContext)
  if (!context) throw new Error("useFinanzas debe usarse dentro de un FinanzasProvider")
  return context
}
