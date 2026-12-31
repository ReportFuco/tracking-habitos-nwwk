import { EntrenamientoActivoSkeleton } from "@/modules/entrenamientos/components/skeletons/entrenamientos-skeletons"

export default function EntrenamientoActivoLoading() {
  return (
    <>
      {/* En telefono el registro es una sola pantalla: mismos bloques y mismo alto. */}
      <div
        aria-hidden
        className="flex h-[calc(100dvh-var(--app-header-h)-env(safe-area-inset-bottom)-7.25rem)] min-h-[34.25rem] animate-pulse flex-col gap-2.5 motion-reduce:animate-none lg:hidden"
      >
        <span className="h-11 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="min-h-0 flex-1 rounded-2xl bg-[color:var(--hero)]" />
        <span className="h-16 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="h-16 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="h-12 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
        <span className="h-14 shrink-0 rounded-xl bg-[color:var(--surface-low)]" />
      </div>
      <div className="hidden lg:block">
        <EntrenamientoActivoSkeleton />
      </div>
    </>
  )
}
