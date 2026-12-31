import { PageHeader } from "@/components/shell/page-header"
import { ContextNav } from "@/components/shell/context-nav"
import { TablasAdminManager } from "@/modules/nutricion/components/tablas-admin-manager"

export default function TablasNutricionalesPage() {
  return (
    <div className="flex flex-col gap-6">
      <ContextNav
        crumbs={[
          { label: "Administración", href: "/administrador" },
          { label: "Tablas nutricionales" },
        ]}
      />
      <PageHeader
        eyebrow="Nutrición maestra"
        title="Tablas nutricionales"
        description="Perfil de calorías y macros por porción de cada producto."
      />
      <TablasAdminManager />
    </div>
  )
}
