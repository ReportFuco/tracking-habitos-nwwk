/**
 * Numeros escritos a mano.
 *
 * El teclado decimal del iPhone en español trae "," y no ".". Un `<input type="number">`
 * entrega "" cuando no entiende la coma, asi que "61,25" se perdia sin aviso. Por eso los
 * campos son de texto: se acepta cualquiera de las dos, el estado guarda siempre "61.25"
 * (que `Number` entiende) y en pantalla se ve "61,25".
 */
export const normalizarDecimal = (texto: string): string => {
  const [entero, ...resto] = texto.replace(/[^\d.,]/g, "").split(/[.,]/)
  if (resto.length === 0) return entero
  return `${entero || "0"}.${resto.join("")}`
}

/** Solo la parte entera: para repeticiones y otros conteos. */
export const normalizarEntero = (texto: string): string =>
  texto.replace(/[^\d.,]/g, "").split(/[.,]/)[0]

export const conComa = (valor: string): string => valor.replace(".", ",")

/** 61.25 -> "61,25", 62.5 -> "62,5", 60 -> "60". Hasta dos decimales, sin ceros de sobra. */
export const formatearDecimal = (valor: number): string =>
  conComa(String(Math.round(valor * 100) / 100))

/** Props de un campo decimal: `<Input {...campoDecimal(valor, setValor)} />`. */
export const campoDecimal = (valor: string, onChange: (valor: string) => void) => ({
  type: "text" as const,
  inputMode: "decimal" as const,
  autoComplete: "off",
  value: conComa(valor),
  onChange: (evento: { target: { value: string } }) =>
    onChange(normalizarDecimal(evento.target.value)),
})
