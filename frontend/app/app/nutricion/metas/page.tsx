import { NutricionHeader } from "@/modules/nutricion/components/nutricion-header"
import { MetasManager } from "@/modules/nutricion/components/metas-manager"

export default function MetasPage() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <NutricionHeader title="Metas nutricionales" description="Define metas por período con kcal y distribución de macros." />
      <MetasManager />
    </div>
  )
}
