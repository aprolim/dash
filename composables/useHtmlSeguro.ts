// composables/useHtmlSeguro.ts
// ============================================================
// 🛡️ SANEADO DE HTML EN EL CMS
// ============================================================
// El editor Tiptap emite HTML que se guarda en MongoDB y se muestra en
// el portal público. Si ese HTML contiene <script>, onerror= o un enlace
// javascript:, se ejecuta en el navegador de quien lo vea (XSS).
//
// El backend ya aplica `app.use(xss())`, pero eso solo cubre las
// peticiones que pasan por la API. Si un documento se escribe directamente
// en MongoDB (importación, script, o el propio atacante), ese filtro no
// actúa. Este composable añade la segunda capa, en el cliente.
//
// USO
//   const { limpiarHtml, htmlSeguro } = useHtmlSeguro()
//
//   // Una sola vez
//   const limpio = limpiarHtml(htmlSospechoso)
//
//   // Reactivo en template:  <div v-html="htmlSeguro(contenido)" />
//   const htmlSeguro = (src: Ref<string>) => computed(() => limpiarHtml(src.value))
// ============================================================
import { computed } from 'vue'
import DOMPurify from 'dompurify'

/** Etiquetas que puede generar el editor Tiptap. El resto se elimina. */
const PERMITIDAS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'code', 'pre',
  'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'span', 'div'
]

/** Atributos permitidos. Nunca `on*` ni `style` con expressions. */
const ATRIBUTOS = ['href', 'title', 'target', 'rel', 'src', 'alt', 'width', 'height', 'class']

/**
 * Limpia un HTML dejando solo etiquetas y atributos seguros.
 *
 * - Elimina <script>, <iframe>, <object>, <embed>, <form>
 * - Elimina todos los atributos `on*` (onerror, onclick, onload…)
 * - Bloquea URIs `javascript:`, `data:` y `vbscript:`
 * - En SSR devuelve '' porque DOMPurify necesita `window`
 *
 * @param html HTML de entrada (puede ser null)
 * @returns HTML saneado, listo para `v-html`
 */
export const limpiarHtml = (html?: string | null): string => {
  if (!html) return ''

  // En SSR no hay DOM: devolver vacío en lugar de renderizar sin sanear.
  if (typeof window === 'undefined') return ''

  try {
    return DOMPurify.sanitize(String(html), {
      ALLOWED_TAGS: PERMITIDAS,
      ALLOWED_ATTR: ATRIBUTOS,
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
      ADD_ATTR: ['target', 'rel']
    })
  } catch {
    // Ante cualquier fallo se prefiere no mostrar contenido a mostrarlo sucio.
    return ''
  }
}

/**
 * Devuelve true si el HTML contiene construcciones peligrosas.
 * Útil para validar antes de guardar y avisar al usuario.
 */
export const htmlPeligroso = (html?: string | null): boolean => {
  if (!html) return false
  const s = String(html)

  // Etiquetas ejecutables o incrustables
  if (/<\s*script|<\s*iframe|<\s*object|<\s*embed|<\s*form/i.test(s)) return true

  // Manejadores de eventos en línea
  if (/\son[a-z]+\s*=/i.test(s)) return true

  // URIs ejecutables
  if (/(?:href|src)\s*=\s*["']?\s*(?:javascript|vbscript|data):/i.test(s)) return true

  return false
}

/**
 * Composable con versión reactiva.
 */
export const useHtmlSeguro = () => {
  /**
   * Envuelve un valor reactivo y devuelve un computed saneado.
   *
   * @example
   *   const html = ref('<p>Hola</p>')
   *   const seguro = htmlSeguro(html)
   */
  const htmlSeguro = (fuente: { value: string }) =>
    computed(() => limpiarHtml(fuente.value))

  return { limpiarHtml, htmlSeguro, htmlPeligroso }
}
