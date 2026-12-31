import { PageHeader } from "@/components/shell/page-header"
import { MenuGroup } from "@/components/shell/menu-group"
import { FinanzasHomeMenu } from "@/modules/finanzas/components/finanzas-home-menu"
import { FinanzasResumen } from "@/modules/finanzas/components/finanzas-resumen"
import { FinanzasMovil } from "@/modules/finanzas/components/portada/finanzas-movil"
import { SemanaPortada } from "@/modules/finanzas/components/gasto-semanal"
import { SaldoCuentas } from "@/modules/finanzas/components/saldo-cuentas"

export default function FinanzasHomePage() {
  return (
    <>
      <FinanzasMovil />
      <div className="hidden flex-col gap-6 lg:flex">
        <PageHeader title="Finanzas" className="pb-0" />
        <FinanzasHomeMenu />
        <MenuGroup title="Esta semana">
          <SemanaPortada />
        </MenuGroup>
        <MenuGroup title="Saldo">
          <SaldoCuentas />
        </MenuGroup>
        <MenuGroup title="Resumen del mes">
          <FinanzasResumen />
        </MenuGroup>
      </div>
    </>
  )
}
