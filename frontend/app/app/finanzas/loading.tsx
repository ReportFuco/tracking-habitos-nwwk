import { ModuleHomeSkeleton } from "@/components/feedback/loaders/route-skeletons"

export default function FinanzasLoading() {
  return (
    <>
      {/* En telefono la portada es una sola pantalla: mismos bloques y mismo alto. */}
      <div
        aria-hidden
        className="flex h-[calc(100dvh-var(--app-header-h)-env(safe-area-inset-bottom)-7.25rem)] min-h-[32rem] animate-pulse flex-col gap-2.5 motion-reduce:animate-none lg:hidden"
      >
        <span className="h-13 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="min-h-0 flex-1 rounded-2xl bg-[color:var(--hero)]" />
        <span className="h-16 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="h-13 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="h-14 shrink-0" />
      </div>
      <div className="hidden lg:block">
        <ModuleHomeSkeleton module="finanzas" />
      </div>
    </>
  )
}
