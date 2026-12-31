// La version llega en la URL con la que se registra el SW (/sw.js?v=<build>): cambia en
// cada deploy, asi que los chunks de builds viejos se van limpiando en vez de acumularse.
const VERSION = new URL(self.location.href).searchParams.get("v") || "sin-version"
const SHELL_PREFIX = "tcl-shell-"
const SHELL_CACHE = `${SHELL_PREFIX}${VERSION}`
// Imagenes de ejercicios e iconos no dependen del build: sobreviven a los deploys para no
// volver a bajar lo que ya se miro.
const MEDIA_CACHE = "tcl-media-v1"
const OFFLINE_URL = "/offline"
const APP_ICON = "/icons/app-icon-192.png"
const SHELL_PRECACHE = [OFFLINE_URL, "/app/dashboard"]
// Pantallas donde se registra algo: tienen que abrir sin red aunque nunca se hayan visitado
// en este build. Antes, empezar un entreno offline justo despues de un deploy terminaba en
// una recarga hacia una pantalla que no estaba guardada.
const RUTAS_DE_REGISTRO = [
  "/app/entrenamientos",
  "/app/entrenamientos/registrar",
  "/app/entrenamientos/activo",
  "/app/finanzas/registrar-movimiento",
]
// Con senal mala la red puede tardar decenas de segundos en fallar: pasado este tiempo se
// muestra la copia guardada y la respuesta de la red, si llega, queda para la proxima.
const NAVEGACION_TIMEOUT_MS = 3000

const isAppDocument = (pathname) =>
  pathname.startsWith("/app/") || pathname.startsWith("/administrador")

const isRscRequest = (request, url) =>
  request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")

// Next pide por la misma URL la pagina completa y sus prefetch parciales; se distinguen solo
// por estos headers. Con una clave comun, un prefetch pisaba la pagina y offline el router
// recibia un fragmento que no le servia y recargaba.
const rscCacheKey = (url, headers) => {
  const variante =
    headers?.get("Next-Router-Segment-Prefetch") || headers?.get("Next-Router-Prefetch") || ""

  return `${url.origin}/__tcl_cache__/rsc${url.pathname}?variante=${encodeURIComponent(variante)}`
}

const guardarSiFalta = async (cache, ruta) => {
  if (!(await cache.match(ruta))) {
    await cache.add(ruta)
  }
}

/** Guarda una pantalla completa: documento, datos de navegacion y los chunks que carga. */
const precachearPantalla = async (cache, ruta) => {
  const [documento, rsc] = await Promise.all([
    fetch(ruta),
    // Sin el _rsc Next responde una redireccion hacia la misma ruta con el puesto.
    fetch(`${ruta}?_rsc`, { headers: { RSC: "1" } }),
  ])

  if (rsc.ok && rsc.headers.get("content-type")?.includes("text/x-component")) {
    await cache.put(rscCacheKey(new URL(ruta, self.location.origin)), rsc)
  }

  if (documento.ok && !documento.redirected) {
    const html = await documento.clone().text()
    await cache.put(ruta, documento)
    const recursos = new Set(html.match(/\/_next\/static\/[^"'\\\s?]+\.(?:js|css|woff2)/g))
    await Promise.allSettled([...recursos].map((recurso) => guardarSiFalta(cache, recurso)))
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then(async (cache) => {
        await cache.addAll(SHELL_PRECACHE)
        // Si una falla no se frena la instalacion: se guardara al visitarla.
        await Promise.allSettled(
          RUTAS_DE_REGISTRO.map((ruta) => precachearPantalla(cache, ruta)),
        )
      }),
      caches.open(MEDIA_CACHE).then((cache) => cache.add(APP_ICON)),
    ]).then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // Se conserva el shell del build anterior: una pestana abierta antes del deploy
        // todavia puede pedir sus chunks, que en el servidor ya no existen. caches.keys()
        // devuelve los caches en orden de creacion, asi que el ultimo es el mas reciente.
        const anteriores = keys.filter(
          (key) => key.startsWith(SHELL_PREFIX) && key !== SHELL_CACHE,
        )
        const conservar = new Set([SHELL_CACHE, MEDIA_CACHE, anteriores.at(-1)])

        return Promise.all(
          keys.filter((key) => !conservar.has(key)).map((key) => caches.delete(key)),
        )
      })
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/")
  ) {
    return
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE)
        const red = fetch(request).then(async (response) => {
          if (response.ok && isAppDocument(url.pathname)) {
            await cache.put(request, response.clone()).catch(() => undefined)
          }
          return response
        })
        const guardado = await caches.match(request, { ignoreSearch: true })

        // Sin copia guardada no hay alternativa: se espera a la red lo que tarde.
        if (!guardado) {
          try {
            return await red
          } catch {
            return (await caches.match(OFFLINE_URL)) || Response.error()
          }
        }

        // La peticion sigue aunque gane la copia: asi actualiza el cache para la proxima.
        event.waitUntil(red.catch(() => undefined))
        const limite = new Promise((resolve) =>
          setTimeout(() => resolve(null), NAVEGACION_TIMEOUT_MS),
        )

        try {
          return (await Promise.race([red, limite])) || guardado
        } catch {
          return guardado
        }
      })(),
    )
    return
  }

  if (isAppDocument(url.pathname) && isRscRequest(request, url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE)
        const cacheKey = rscCacheKey(url, request.headers)

        try {
          const response = await fetch(request)
          if (response.ok) {
            await cache.put(cacheKey, response.clone()).catch(() => undefined)
          }
          return response
        } catch {
          return (await cache.match(cacheKey)) || Response.error()
        }
      })(),
    )
    return
  }

  // Las imagenes del catalogo se guardan a medida que se ven, no en el install: son 43 MB
  // en total y precargarlas seria una descarga enorme por material que quiza no se
  // consulte. Asi, el ejercicio que ya se miro sigue disponible en el gimnasio sin senal.
  const destino = url.pathname.startsWith("/_next/static/")
    ? SHELL_CACHE
    : url.pathname.startsWith("/ejercicios/") || url.pathname.startsWith("/icons/")
      ? MEDIA_CACHE
      : null

  if (destino) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              void caches.open(destino).then((cache) => cache.put(request, copy))
            }
            return response
          }),
      ),
    )
  }
})

self.addEventListener("push", (event) => {
  let payload = {}
  try {
    payload = event.data?.json() ?? {}
  } catch {
    payload = { notification: { body: event.data?.text() } }
  }

  const notification = payload.notification ?? payload
  const title = notification.title || "Ritmo"
  const navigate = notification.navigate || "/app/dashboard"

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: notification.body || "",
        lang: notification.lang || "es-CL",
        dir: notification.dir || "ltr",
        icon: APP_ICON,
        badge: APP_ICON,
        tag: notification.tag || "ritmo",
        renotify: true,
        data: { navigate },
      }),
      self.navigator.setAppBadge?.(1),
    ]),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = new URL(
    event.notification.data?.navigate || "/app/dashboard",
    self.location.origin,
  ).href

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if ("navigate" in client) {
            await client.navigate(target)
          }
          if ("focus" in client) {
            return client.focus()
          }
        }
        return self.clients.openWindow(target)
      }),
  )
})
