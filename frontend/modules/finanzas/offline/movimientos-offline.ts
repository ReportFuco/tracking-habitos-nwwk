"use client"

import type { InfiniteData, QueryClient } from "@tanstack/react-query"
import {
  comprobarVigente,
  encolar,
  quedaEnCola,
  sacarDeCola,
} from "@/lib/bandeja-salida"
import { formatCLP } from "@/lib/format"
import { queryKeys } from "@/lib/query-keys"
import { guardarFallido, quitarFallido, reintentoCola } from "@/lib/sync-fallidos"
import { FinanzasAPI } from "@/modules/finanzas/api/finanzas.api"
import type {
  CategoriaResponse,
  CuentaResponse,
  MovimientoCreate,
  MovimientoResponse,
  MovimientosPageResponse,
} from "@/modules/finanzas/types/finanzas"

/**
 * Solo las altas de movimientos se conservan en la cola offline. Editar un movimiento
 * sigue requiriendo conexión porque depende de un id real del backend.
 */
export const MOVIMIENTOS_OFFLINE_SCOPE_ID = "finanzas-movimientos-create"

export const finanzasMutationKeys = {
  movimientoCreate: ["finanzas", "movimiento", "create"] as const,
}

type MovimientosCache = InfiniteData<MovimientosPageResponse, number>

let optimisticSeq = 0
const nextOptimisticId = () => -(Date.now() + optimisticSeq++)

/** Fecha y hora local sin zona ("2026-10-15T18:30:00"), el formato que espera el backend. */
export const getLocalDateTime = () => {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60_000
  return new Date(now.getTime() - offset).toISOString().slice(0, 19)
}

const isCurrentLocalMonth = (value: string) => {
  const datePart = value.slice(0, 7)
  const now = new Date()
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  return datePart === current
}

const findCatalogLabel = <T,>(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  predicate: (item: T) => boolean,
  selectLabel: (item: T) => string,
) => {
  const items = queryClient.getQueryData<T[]>(queryKey)
  const match = items?.find(predicate)
  return match ? selectLabel(match) : null
}

const buildOptimisticMovimiento = (
  queryClient: QueryClient,
  payload: MovimientoCreate,
): MovimientoResponse => {
  const categoria = findCatalogLabel<CategoriaResponse>(
    queryClient,
    queryKeys.finanzas.categorias,
    (item) => item.id_categoria === payload.id_categoria,
    (item) => item.nombre,
  )
  const cuenta = findCatalogLabel<CuentaResponse>(
    queryClient,
    queryKeys.finanzas.cuentas,
    (item) => item.id_cuenta === payload.id_cuenta,
    (item) => item.nombre_cuenta,
  )

  return {
    id_transaccion: nextOptimisticId(),
    client_request_id: payload.client_request_id ?? null,
    tipo_movimiento: payload.tipo_movimiento,
    tipo_gasto: payload.tipo_gasto,
    id_categoria: payload.id_categoria,
    categoria,
    nombre_cuenta: cuenta,
    items: [],
    total_detallado: 0,
    monto: payload.monto,
    descripcion: payload.descripcion ?? null,
    en_lugar_compra: payload.en_lugar_compra ?? false,
    latitud: payload.latitud ?? null,
    longitud: payload.longitud ?? null,
    precision_ubicacion: payload.precision_ubicacion ?? null,
    id_deuda: payload.id_deuda ?? null,
    created_at: payload.created_at ?? getLocalDateTime(),
    pendiente_sincronizacion: true,
  }
}

const updateMonthlyTotal = (
  page: MovimientosPageResponse,
  movimiento: MovimientoResponse,
  direction: 1 | -1,
) => {
  if (
    movimiento.tipo_movimiento !== "gasto" ||
    !isCurrentLocalMonth(movimiento.created_at)
  ) {
    return page.total_gasto_mensual
  }

  return Math.max(0, page.total_gasto_mensual + movimiento.monto * direction)
}

export const isMovimientoPendiente = (
  movimiento: Pick<MovimientoResponse, "pendiente_sincronizacion" | "id_transaccion">,
) => movimiento.pendiente_sincronizacion === true || movimiento.id_transaccion < 0

export const registerFinanzasMutationDefaults = (queryClient: QueryClient) => {
  const movimientosKey = queryKeys.finanzas.movimientos

  // Idempotente: al reabrir la app el movimiento puede venir ya en la lista restaurada.
  const mostrarPendiente = (payload: MovimientoCreate) => {
    const optimistic = buildOptimisticMovimiento(queryClient, payload)

    queryClient.setQueryData<MovimientosCache>(movimientosKey, (current) => {
      const yaEsta = current?.pages.some((page) =>
        page.items.some(
          (item) =>
            payload.client_request_id != null &&
            item.client_request_id === payload.client_request_id,
        ),
      )

      if (!current?.pages.length || yaEsta) {
        return current
      }

      return {
        ...current,
        pages: current.pages.map((page, index) => ({
          ...page,
          items: index === 0 ? [optimistic, ...page.items] : page.items,
          total_gasto_mensual: updateMonthlyTotal(page, optimistic, 1),
        })),
      }
    })
  }

  queryClient.setMutationDefaults(finanzasMutationKeys.movimientoCreate, {
    mutationFn: async (payload: MovimientoCreate) => {
      comprobarVigente(queryClient, payload.client_request_id)
      return FinanzasAPI.createMovimiento(payload)
    },
    meta: { alRestaurar: mostrarPendiente },
    scope: { id: MOVIMIENTOS_OFFLINE_SCOPE_ID },
    ...reintentoCola,
    onMutate: async (payload: MovimientoCreate) => {
      // Lo primero, y sincrono: a partir de aca cerrar o recargar la app no lo pierde.
      if (payload.client_request_id) {
        encolar(queryClient, {
          id: payload.client_request_id,
          mutationKey: finanzasMutationKeys.movimientoCreate,
          variables: payload,
        })
      }

      await queryClient.cancelQueries({ queryKey: movimientosKey })
      mostrarPendiente(payload)
    },
    onSuccess: (created, payload) => {
      if (payload.client_request_id) {
        sacarDeCola(payload.client_request_id)
      }
      quitarFallido(queryClient, payload.client_request_id)
      queryClient.setQueryData<MovimientosCache>(movimientosKey, (current) => {
        if (!current) {
          return current
        }

        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.client_request_id === payload.client_request_id ? created : item,
            ),
          })),
        }
      })
    },
    onError: (error, payload) => {
      // Sesion vencida: sigue guardado y se envia al volver a entrar.
      if (quedaEnCola(error)) {
        return
      }

      if (payload.client_request_id) {
        sacarDeCola(payload.client_request_id)
      }

      // El movimiento sale de la lista pero no se pierde: queda en la bandeja de no
      // sincronizados, desde donde se reintenta con el mismo client_request_id.
      if (payload.client_request_id) {
        const categoria = findCatalogLabel<CategoriaResponse>(
          queryClient,
          queryKeys.finanzas.categorias,
          (item) => item.id_categoria === payload.id_categoria,
          (item) => item.nombre,
        )
        guardarFallido(queryClient, {
          id: payload.client_request_id,
          tipo: "movimiento",
          payload,
          descripcion: [
            payload.tipo_movimiento === "ingreso" ? "Ingreso" : "Gasto",
            formatCLP(payload.monto),
            categoria ?? payload.descripcion,
          ]
            .filter(Boolean)
            .join(" · "),
          error,
        })
      }

      queryClient.setQueryData<MovimientosCache>(movimientosKey, (current) => {
        if (!current) {
          return current
        }

        const optimistic = current.pages
          .flatMap((page) => page.items)
          .find((item) => item.client_request_id === payload.client_request_id)

        if (!optimistic) {
          return current
        }

        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items.filter(
              (item) => item.client_request_id !== payload.client_request_id,
            ),
            total_gasto_mensual: updateMonthlyTotal(page, optimistic, -1),
          })),
        }
      })
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: movimientosKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.analitica }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.deudas }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finanzas.cuentas }),
      ])
    },
  })
}
