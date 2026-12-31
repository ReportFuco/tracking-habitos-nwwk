import { describe, expect, it } from "vitest"
import { campoDecimal, formatearDecimal, normalizarDecimal, normalizarEntero } from "@/lib/decimal"

describe("decimales con coma", () => {
  it("acepta coma y punto por igual", () => {
    expect(Number(normalizarDecimal("61,25"))).toBe(61.25)
    expect(Number(normalizarDecimal("61.25"))).toBe(61.25)
  })

  it("no pierde lo escrito tecla a tecla", () => {
    let valor = ""
    for (const tecla of "61,25") {
      const campo = campoDecimal(valor, (nuevo) => (valor = nuevo))
      campo.onChange({ target: { value: campo.value + tecla } })
    }
    expect(valor).toBe("61.25")
    expect(campoDecimal(valor, () => {}).value).toBe("61,25")
  })

  it("nunca deja un texto que no sea numero", () => {
    expect(normalizarDecimal(",5")).toBe("0.5")
    expect(normalizarDecimal("61,,2,5")).toBe("61.25")
    expect(Number(normalizarDecimal("61,"))).toBe(61)
    expect(normalizarDecimal("abc")).toBe("")
    expect(normalizarEntero("8,5")).toBe("8")
  })

  it("muestra los decimales reales, sin redondear 61,25 a 61,3", () => {
    expect(formatearDecimal(61.25)).toBe("61,25")
    expect(formatearDecimal(62.5)).toBe("62,5")
    expect(formatearDecimal(60)).toBe("60")
  })
})
