import { EntrenamientosHeader } from "@/modules/entrenamientos/components/entrenamientos-header"
import { SeguimientoView } from "@/modules/entrenamientos/components/seguimiento/seguimiento-view"

export default function SeguimientoEntrenamientosPage() {
  return (
    // En telefono la pantalla mide justo lo que queda entre el encabezado y la barra de
    // abajo: el cuerpo se ajusta y todo se ve sin desplazar.
    <div className="flex h-[calc(100dvh-var(--app-header-h)-env(safe-area-inset-bottom)-7.25rem)] min-h-[29rem] flex-col gap-3 lg:h-auto lg:gap-6">
      <EntrenamientosHeader title="Seguimiento" description="La carga de cada músculo en tu cuerpo y lo que te sugiere tu asistente." />
      <SeguimientoView />
    </div>
  )
}
