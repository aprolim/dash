// composables/useHtmlSeguro.ts
// ============================================================
// 🛡️ SANEADO DE HTML EN EL CMS — SIN DEPENDENCIAS EXTERNAS
// ============================================================
// El editor Tiptap emite HTML que se guarda en MongoDB y se muestra en
// el portal público. Si ese HTML contiene <script>, onerror= o un enlace
// javascript:, se ejecuta en el navegador de quien lo vea (XSS).
//
// El backend ya aplica `app.use(xss())`, pero eso solo cubre las peticiones
// que pasan por la API. Si un documento se escribe directamente en MongoDB
// (importación, script, o el propio atacante), ese filtro no actúa.
//
// ESTRATEGIA (en dos pasos)
//   1. Se analiza el HTML con DOMParser (API nativa del navegador). Eso NO
//      ejecuta scripts ni carga imágenes: el documento resultante queda
//      inerte.
//   2. Se reconstruye el HTML recorriendo ese árbol y copiando solo las
//      etiquetas y atributos de la lista blanca. Nada de lo que no esté en
//      la lista llega a la salida, así que no hay nada que "escapar mal".
//
// Todo ocurre en el cliente. En SSR no hay DOMParser y se devuelve cadena
// vacía en lugar de renderizar HTML sin sanear.
// ============================================================

import { computed } from 'vue'

/** Etiquetas que puede generar el editor Tiptap. El resto se elimina. */
const PERMITIDAS = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'HR', 'CODE', 'PRE',
  'A', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
  'SPAN', 'DIV'
])

/** Atributos permitidos. Nunca `on*` (manejadores) ni `style`. */
const ATRIBUTOS = new Set(['href', 'title', 'target', 'rel', 'src', 'alt', 'width', 'height', 'class'])

/** Etiquetas cuyo contenido se descarta por completo, no solo la etiqueta. */
const DESCARTAR_COMPLETO = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'FORM'])

/** Esquemas de URI aceptados en href/src. */
const ESQUEMAS_PERMITIDOS = /^(?:https?|mailto|tel):/i

/**
 * ¿La URI es segura? Bloquea javascript:, vbscript:, data: y variantes
 * ofuscadas (espacios, tabuladores, mayúsculas…).
 */
const uriSegura = (valor: string): boolean => {
  // Trim + eliminación de caracteres de control y espacios que algunos
  // navegadores ignoran (java\nscript: se interpretaba como javascript:).
  const limpio = valor.replace(/[\u0000-\u0020]/g, '')

  // Relativa ("/senadores/foto.png", "#ancla", "foto.png") → permitida
  if (!/^[a-z][a-z0-9+.-]*:/i.test(limpio)) return !limpio.startsWith('//')
  if (limpio.startsWith('//')) return false

  return ESQUEMAS_PERMITIDOS.test(limpio)
}

/** Atributo seguro para una etiqueta dada. */
const atributoPermitido = (nombre: string): boolean => {
  const n = nombre.toLowerCase()
  if (n.startsWith('on')) return false // onclick, onerror, onload…
  if (n === 'srcdoc' || n === 'formaction' || n === 'style') return false
  return ATRIBUTOS.has(n)
}

/**
 * Copia un nodo del árbol inerte a la salida, filtrando etiquetas y atributos.
 */
const copiarNodo = (nodo: Node): string => {
  // Texto: se escapa para que < y > del contenido no rompan el HTML
  if (nodo.nodeType === Node.TEXT_NODE) {
    return (nodo.nodeValue || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  if (nodo.nodeType !== Node.ELEMENT_NODE) return ''

  const el = nodo as Element
  const etiqueta = el.tagName.toUpperCase()

  // Contenido eliminado por completo (no se conservan sus hijos)
  if (DESCARTAR_COMPLETO.has(etiqueta)) return ''

  const hijos = Array.from(el.childNodes).map(copiarNodo).join('')

  // Etiqueta no permitida: se conservan los hijos, se descarta la etiqueta.
  // Así "<font>hola</font>" se convierte en "hola" en vez de perderse.
  if (!PERMITIDAS.has(etiqueta)) return hijos

  // Atributos filtrados uno a uno
  const attrs: string[] = []
  for (const a of Array.from(el.attributes)) {
    const nombre = a.name.toLowerCase()
    if (!atributoPermitido(nombre)) continue

    // href/src deben pasar el filtro de esquema
    if ((nombre === 'href' || nombre === 'src') && !uriSegura(a.value)) continue

    const valor = a.value.replace(/"/g, '&quot;')
    attrs.push(`${nombre}="${valor}"`)
  }

  // Los enlaces externos se abren sin acceso al origen
  if (etiqueta === 'A') {
    const tieneTarget = attrs.some((x) => x.startsWith('target='))
    const usaBlank = /target="_blank"/.test(attrs.join(' '))
    if (usaBlank && !attrs.some((x) => x.startsWith('rel='))) {
      attrs.push('rel="noopener noreferrer"')
    }
    if (!tieneTarget) attrs.push('target="_self"')
  }

  const atributos = attrs.length ? ' ' + attrs.join(' ') : ''
  const minuscula = etiqueta.toLowerCase()

  // Etiquetas vacías que no deben llevar cierre
  if (['br', 'hr', 'img'].includes(minuscula)) {
    return `<${minuscula}${atributos}>`
  }

  return `<${minuscula}${atributos}>${hijos}</${minuscula}>`
}

/**
 * Limpia un HTML dejando solo etiquetas y atributos seguros.
 *
 * @param html HTML de entrada (puede ser null)
 * @returns HTML saneado, listo para `v-html`
 */
export const limpiarHtml = (html?: string | null): string => {
  if (!html) return ''

  // En SSR no hay DOM: devolver vacío en lugar de renderizar sin sanear.
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return ''

  try {
    // ⚠️ text/html se analiza como documento inerte: los <script> insertados
    //    por el parser NO se ejecutan y los <img> no cargan.
    const doc = new DOMParser().parseFromString(String(html), 'text/html')

    if (!doc.body) return ''

    return Array.from(doc.body.childNodes).map(copiarNodo).join('')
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
  if (/<\s*script|<\s*iframe|<\s*object|<\s*embed|<\s*form|<\s*base/i.test(s)) return true

  // Manejadores de eventos en línea (onclick, onerror, onload…)
  if (/<[^>]*\son[a-z]+\s*=/i.test(s)) return true

  // URIs ejecutables, tolerando espacios y tabuladores intercalados
  if (/(?:href|src|action|formaction)\s*=\s*["']?\s*(?:javascript|vbscript|data)\s*:/i.test(s)) {
    return true
  }

  // srcdoc puede inyectar HTML completo sin pasar por la lista blanca
  if (/\ssrcdoc\s*=/i.test(s)) return true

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
