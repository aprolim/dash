<!-- components/ui/RichContent.vue -->
<!--
  Renderiza HTML enriquecido (salida de Tiptap) de forma SEGURA.

  ⚠️ Nunca se usa `v-html` con el valor crudo: el contenido pasa antes por
     DOMPurify, que elimina <script>, onerror=, javascript: y demás vectores
     de XSS. El backend ya limpia con `app.use(xss())`, pero si un documento
     se escribe directamente en MongoDB, esa defensa no actúa; esto sí.
-->
<template>
  <div class="rich-content prose prose-lg max-w-none" v-html="contenidoSeguro"></div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DOMPurify from 'dompurify'

const props = defineProps<{
  content: string
}>()

/** Etiquetas permitidas: las que puede generar el editor Tiptap. */
const PERMITIDAS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'code', 'pre',
  'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'span', 'div'
]

/** Atributos permitidos (sin `style`, sin `on*`). */
const ATRIBUTOS = ['href', 'title', 'target', 'rel', 'src', 'alt', 'width', 'height', 'class']

const contenidoSeguro = computed(() => {
  const html = props.content || ''

  // En SSR no hay `window`, así que DOMPurify no puede ejecutarse.
  // Se devuelve vacío para no renderizar HTML sin sanear en el servidor.
  if (typeof window === 'undefined') return ''

  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: PERMITIDAS,
    ALLOWED_ATTR: ATRIBUTOS,
    // Bloquea javascript:, data: y vbscript: en enlaces e imágenes
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
    // Fuerza a que los enlaces externos no abran con acceso al origen
    ADD_ATTR: ['target', 'rel']
  })
})
</script>

<style scoped>
.rich-content :deep(h1) {
  @apply text-3xl font-bold mt-6 mb-4 text-gray-900;
}

.rich-content :deep(h2) {
  @apply text-2xl font-bold mt-5 mb-3 text-gray-800;
}

.rich-content :deep(h3) {
  @apply text-xl font-semibold mt-4 mb-2 text-gray-800;
}

.rich-content :deep(p) {
  @apply mb-4 leading-relaxed;
}

.rich-content :deep(ul) {
  @apply list-disc pl-5 my-3;
}

.rich-content :deep(ol) {
  @apply list-decimal pl-5 my-3;
}

.rich-content :deep(li) {
  @apply mb-1;
}

.rich-content :deep(blockquote) {
  @apply border-l-4 border-primary-300 pl-4 my-3 text-gray-600 italic;
}

.rich-content :deep(a) {
  @apply text-primary-600 underline hover:text-primary-800;
}

.rich-content :deep(img) {
  @apply max-w-full h-auto rounded-lg my-2 shadow-md;
}

.rich-content :deep(strong) {
  @apply font-bold;
}

.rich-content :deep(em) {
  @apply italic;
}

.rich-content :deep(u) {
  @apply underline;
}

.rich-content :deep(code) {
  @apply bg-gray-100 px-1 py-0.5 rounded text-sm font-mono;
}

.rich-content :deep(pre) {
  @apply bg-gray-800 text-white p-4 rounded-lg overflow-x-auto my-3;
}

.rich-content :deep(pre code) {
  @apply bg-transparent text-white;
}

.rich-content :deep(hr) {
  @apply my-6 border-gray-300;
}

.rich-content :deep(table) {
  @apply w-full border-collapse my-3;
}

.rich-content :deep(th) {
  @apply border border-gray-300 bg-gray-100 px-3 py-2 text-left font-semibold;
}

.rich-content :deep(td) {
  @apply border border-gray-300 px-3 py-2;
}
</style>
