<!-- components/admin/SesionesFechasEditor.vue -->
<!--
  Gestiona el calendario de sesiones con sus 3 estados:

    1. Solo PDF    → días antes: convocatoria/orden del día
    2. Video + PDF → después: grabación + PDF final

  La transmisión EN VIVO se gestiona en la pestaña "Videos de Sesiones"
  (el video de posición 4), no aquí.

  API: /api/sesiones/calendario/*
-->
<template>
  <div class="bg-white rounded-lg shadow p-6">
    <!-- ============================================ -->
    <!-- CABECERA                                      -->
    <!-- ============================================ -->
    <div class="flex flex-wrap justify-between items-start gap-3 mb-6">
      <div>
        <h2 class="text-xl font-semibold text-gray-900">📅 Calendario de Sesiones</h2>
        <p class="text-sm text-gray-500 mt-1">
          Documentos que aparecen en el calendario público
        </p>
      </div>

      <div class="flex gap-2">
        <button
          @click="cargar"
          :disabled="loading"
          class="px-3 py-2 text-sm bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50"
        >
          🔄 Actualizar
        </button>
        <button
          @click="abrirModalCrear"
          class="px-4 py-2 bg-[#E03636] text-white rounded-lg hover:bg-[#C12F2F] transition flex items-center gap-2 text-sm font-medium"
        >
          <span class="text-lg leading-none">+</span>
          Agregar sesión
        </button>
      </div>
    </div>

    <!-- Aviso si falta ghostscript -->
    <div
      v-if="previewsEstado && !previewsEstado.ghostscriptDisponible"
      class="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900"
    >
      ⚠️ <strong>Ghostscript no está instalado en el servidor.</strong>
      Los PDFs se guardarán, pero sin imagen de vista previa.
      <code class="bg-amber-100 px-1.5 py-0.5 rounded text-xs">sudo apt install ghostscript</code>
    </div>

    <!-- Error -->
    <div v-if="error" class="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
      {{ error }}
    </div>

    <!-- ============================================ -->
    <!-- CARGANDO                                      -->
    <!-- ============================================ -->
    <div v-if="loading && sesiones.length === 0" class="flex justify-center py-12">
      <div class="inline-block w-8 h-8 border-4 border-[#E03636] border-t-transparent rounded-full animate-spin"></div>
      <p class="ml-3 text-gray-500">Cargando sesiones...</p>
    </div>

    <!-- ============================================ -->
    <!-- VACÍO                                         -->
    <!-- ============================================ -->
    <div v-else-if="sesiones.length === 0" class="text-center py-12 text-gray-500">
      <div class="text-4xl mb-3">📅</div>
      <p>No hay sesiones en el calendario</p>
      <p class="text-sm text-gray-400 mt-1">Haz clic en "Agregar sesión" para comenzar</p>
    </div>

    <!-- ============================================ -->
    <!-- LISTADO                                       -->
    <!-- ============================================ -->
    <div v-else class="overflow-x-auto">
      <table class="w-full divide-y divide-gray-200">
        <thead class="bg-gray-50">
          <tr>
            <th class="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase">Vista</th>
            <th class="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
            <th class="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase">Título</th>
            <th class="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase">Estado</th>
            <th class="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase">Contenido</th>
            <th class="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">Acciones</th>
          </tr>
        </thead>
        <tbody class="bg-white divide-y divide-gray-200">
          <tr v-for="s in sesiones" :key="s.id" class="hover:bg-gray-50">
            <!-- Miniatura -->
            <td class="px-3 py-2">
              <div class="w-16 h-20 bg-gray-100 rounded overflow-hidden flex items-center justify-center">
                <img
                  v-if="s.imagenUrl"
                  :src="api.resolverArchivo(s.imagenUrl)"
                  :alt="s.titulo"
                  class="w-full h-full object-cover"
                  loading="lazy"
                />
                <span v-else class="text-gray-400 text-xs text-center px-1">
                  {{ s.pdfUrl ? 'Sin imagen' : '—' }}
                </span>
              </div>
            </td>

            <!-- Fecha -->
            <td class="px-3 py-3 text-sm whitespace-nowrap">
              <div class="font-medium text-gray-900">{{ formatearFecha(s.fecha) }}</div>
              <div v-if="s.hora" class="text-xs text-gray-500">{{ s.hora }}</div>
            </td>

            <!-- Título -->
            <td class="px-3 py-3 text-sm">
              <div class="text-gray-900">{{ s.titulo }}</div>
              <div class="text-xs text-gray-500">
                {{ s.tipo }}
                <span v-if="s.numeroSesion"> · N° {{ s.numeroSesion }}</span>
              </div>
            </td>

            <!-- Estado -->
            <td class="px-3 py-3 text-sm">
              <span
                class="inline-block text-xs font-semibold px-2 py-0.5 rounded-full"
                :class="claseEstado(s.estado)"
              >
                {{ s.estadoLabel }}
              </span>
            </td>

            <!-- Contenido -->
            <td class="px-3 py-3 text-xs text-gray-600">
              <div v-if="s.pdfUrl" class="text-gray-700">📄 PDF</div>
              <div v-if="s.youtubeUrl" class="text-gray-700">🎥 Video</div>
              <div v-if="!s.pdfUrl && !s.youtubeUrl" class="text-amber-600">⚠️ Sin contenido</div>
            </td>

            <!-- Acciones -->
            <td class="px-3 py-3 text-right">
              <div class="flex gap-1 justify-end flex-wrap">
                <label
                  class="px-2 py-1 text-xs font-medium rounded border border-[#E03636] text-[#E03636] hover:bg-red-50 cursor-pointer"
                  :class="{ 'opacity-50 pointer-events-none': subiendo === s.id }"
                  :title="s.pdfUrl ? 'Reemplazar PDF' : 'Subir PDF'"
                >
                  {{ subiendo === s.id ? '...' : '📄' }}
                  <input
                    type="file"
                    accept="application/pdf"
                    class="hidden"
                    @change="(e) => onSelectPdf(e, s)"
                  />
                </label>

                <button
                  v-if="s.pdfUrl"
                  @click="quitarPdf(s)"
                  class="px-2 py-1 text-xs rounded border border-red-200 text-red-600 hover:bg-red-50"
                  title="Quitar PDF"
                >
                  ✕
                </button>

                <button
                  @click="abrirModalEditar(s)"
                  class="px-2 py-1 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
                  title="Editar"
                >
                  ✏️
                </button>

                <button
                  @click="confirmarEliminar(s)"
                  class="px-2 py-1 text-xs rounded border border-red-200 text-red-600 hover:bg-red-50"
                  title="Eliminar"
                >
                  🗑
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- ============================================ -->
    <!-- MODAL CREAR / EDITAR                          -->
    <!-- ============================================ -->
    <Teleport to="body">
      <div
        v-if="modalAbierto"
        class="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto"
        @click.self="cerrarModal"
      >
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl my-8">
          <div class="flex items-center justify-between px-6 py-4 border-b sticky top-0 bg-white rounded-t-xl z-10">
            <h2 class="text-lg font-bold text-gray-900">
              {{ editando ? 'Editar sesión' : 'Nueva sesión' }}
            </h2>
            <button @click="cerrarModal" class="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
          </div>

          <form @submit.prevent="guardar" class="p-6 space-y-5">
            <div v-if="errorForm" class="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {{ errorForm }}
            </div>

            <!-- Fecha y número -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">
                  Fecha <span class="text-red-500">*</span>
                </label>
                <input
                  v-model="form.fecha"
                  type="date"
                  required
                  class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
                  :class="{ 'border-red-400': errores.fecha }"
                />
                <p v-if="errores.fecha" class="text-xs text-red-600 mt-1">{{ errores.fecha }}</p>
                <p class="text-xs text-gray-500 mt-1">Solo puede haber una sesión por día.</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">N° de sesión</label>
                <input
                  v-model.number="form.numeroSesion"
                  type="number"
                  min="1"
                  placeholder="Ej: 195"
                  class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
                />
              </div>
            </div>

            <!-- Título -->
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">Título</label>
              <input
                v-model="form.titulo"
                type="text"
                placeholder="Sesión Camaral 195ª"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
              />
            </div>

            <!-- Hora, tipo, modalidad -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Hora</label>
                <input
                  v-model="form.hora"
                  type="time"
                  class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
                />
              </div>

              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Tipo</label>
                <select
                  v-model="form.tipo"
                  class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
                >
                  <option value="ordinaria">Ordinaria</option>
                  <option value="extraordinaria">Extraordinaria</option>
                  <option value="especial">Especial</option>
                </select>
              </div>

              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">Modalidad</label>
                <input
                  v-model="form.modalidad"
                  type="text"
                  placeholder="Salón de Sesiones"
                  class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
                />
              </div>
            </div>

            <!-- Descripción -->
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
              <textarea
                v-model="form.descripcion"
                rows="2"
                class="w-full px-3 py-2 border rounded-lg text-sm resize-y focus:ring-2 focus:ring-[#E03636]"
                placeholder="Opcional"
              ></textarea>
            </div>

            <!-- ============================================ -->
            <!-- PDF DE LA SESIÓN — OBLIGATORIO                -->
            <!--                                               -->
            <!-- Al crear: se elige el archivo y se sube       -->
            <!-- automáticamente después de crear el registro. -->
            <!-- Al editar: se sube al instante.               -->
            <!-- ============================================ -->
            <div class="border-t pt-4">
              <label class="block text-sm font-medium text-gray-700 mb-2">
                Documento PDF <span class="text-red-500">*</span>
              </label>

              <!-- Ya tiene PDF (modo edición) -->
              <div
                v-if="editando && editando.pdfUrl"
                class="flex items-center gap-3 p-3 bg-gray-50 rounded-lg"
              >
                <img
                  v-if="editando.imagenUrl"
                  :src="api.resolverArchivo(editando.imagenUrl)"
                  alt="Vista previa"
                  class="w-14 h-20 object-cover rounded border bg-white flex-shrink-0"
                />
                <div class="flex-1 min-w-0">
                  <p class="text-sm text-gray-700 truncate">
                    📄 {{ editando.pdfNombre || 'Documento.pdf' }}
                  </p>
                  <a
                    :href="api.resolverArchivo(editando.pdfUrl)"
                    target="_blank"
                    rel="noopener"
                    class="text-xs text-[#E03636] hover:underline"
                  >
                    Ver PDF →
                  </a>
                </div>
              </div>

              <!-- Archivo recién seleccionado al crear -->
              <div
                v-else-if="archivoPdfNuevo"
                class="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg"
              >
                <span class="text-2xl flex-shrink-0">📄</span>
                <div class="flex-1 min-w-0">
                  <p class="text-sm text-gray-800 truncate">{{ archivoPdfNuevo.name }}</p>
                  <p class="text-xs text-gray-500">
                    {{ (archivoPdfNuevo.size / 1024 / 1024).toFixed(2) }} MB · se subirá al crear
                  </p>
                </div>
                <button
                  type="button"
                  @click="quitarArchivoNuevo"
                  class="px-2 py-1 text-xs rounded border border-red-200 text-red-600 hover:bg-red-50"
                >
                  ✕
                </button>
              </div>

              <!-- Sin PDF -->
              <div v-else class="p-3 bg-gray-50 rounded-lg text-sm text-gray-500">
                {{ editando ? 'No hay documento PDF cargado' : 'Selecciona el PDF de la sesión' }}
              </div>

              <!-- Acciones -->
              <div class="flex items-center gap-2 mt-3 flex-wrap">
                <!-- Modo edición: sube al instante -->
                <label
                  v-if="editando"
                  class="px-4 py-2 text-sm font-medium rounded-lg border border-[#E03636] text-[#E03636] hover:bg-red-50 cursor-pointer transition-colors"
                  :class="{ 'opacity-50 pointer-events-none': subiendo === editando.id }"
                >
                  {{ subiendo === editando.id
                    ? 'Subiendo...'
                    : (editando.pdfUrl ? '📄 Reemplazar PDF' : '📄 Subir PDF') }}
                  <input
                    type="file"
                    accept="application/pdf"
                    class="hidden"
                    @change="(e) => onSelectPdf(e, editando!)"
                  />
                </label>

                <!-- Modo crear: solo selecciona el archivo -->
                <label
                  v-else
                  class="px-4 py-2 text-sm font-medium rounded-lg border border-[#E03636] text-[#E03636] hover:bg-red-50 cursor-pointer transition-colors"
                >
                  {{ archivoPdfNuevo ? '📄 Cambiar archivo' : '📄 Seleccionar PDF' }}
                  <input
                    type="file"
                    accept="application/pdf"
                    class="hidden"
                    @change="onSeleccionarPdfNuevo"
                  />
                </label>

                <button
                  v-if="editando && editando.pdfUrl"
                  type="button"
                  @click="quitarPdf(editando)"
                  class="px-4 py-2 text-sm font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                >
                  Quitar PDF
                </button>
              </div>

              <p v-if="errores.pdf" class="text-xs text-red-600 mt-2 font-medium">
                {{ errores.pdf }}
              </p>
              <p class="text-xs text-gray-500 mt-2">
                <template v-if="editando">
                  El PDF se sube al instante y se genera la imagen de vista previa.
                  No hace falta pulsar "Guardar cambios".
                </template>
                <template v-else>
                  Al crear la sesión se subirá el PDF y se generará la imagen de vista previa.
                </template>
              </p>
            </div>

            <!-- YouTube -->
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">
                URL de YouTube
                <span class="text-xs font-normal text-gray-500">(opcional)</span>
              </label>
              <input
                v-model="form.youtubeUrl"
                type="text"
                placeholder="https://www.youtube.com/watch?v=..."
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-[#E03636]"
              />
              <p class="text-xs text-gray-500 mt-1">
                Al agregarla, la sesión pasa al estado <strong>Video + PDF</strong>
                y muestra la grabación junto al documento.
                La transmisión EN VIVO se activa desde la pestaña "Videos".
              </p>
            </div>

            <!-- Estado calculado -->
            <div class="p-3 bg-gray-50 rounded-lg">
              <p class="text-xs text-gray-600">
                <strong>Estado resultante:</strong>
                <span class="ml-1 px-2 py-0.5 rounded-full text-xs font-bold" :class="claseEstado(estadoCalculado)">
                  {{ etiquetaEstado(estadoCalculado) }}
                </span>
              </p>
            </div>

            <div class="flex justify-end gap-3 pt-2">
              <button
                type="button"
                @click="cerrarModal"
                class="px-5 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="guardando"
                class="px-5 py-2.5 bg-[#E03636] text-white rounded-lg text-sm font-medium hover:bg-[#C12F2F] disabled:opacity-50"
              >
                {{ guardando ? 'Guardando...' : (editando ? 'Guardar cambios' : 'Crear sesión') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Toast -->
    <div
      v-if="toast.show"
      class="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg shadow-lg text-white max-w-sm"
      :class="toast.tipo === 'success' ? 'bg-green-600' : 'bg-red-600'"
    >
      {{ toast.mensaje }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useCalendarioSesionesAdmin } from '~/composables/useCalendarioSesiones'
import type { SesionCalendario, PayloadSesion } from '~/composables/useCalendarioSesiones'

const api = useCalendarioSesionesAdmin()

// ============================================
// ESTADO
// ============================================
const sesiones = ref<SesionCalendario[]>([])
const loading = ref(true)
const error = ref('')
const subiendo = ref<string | null>(null)
const previewsEstado = ref<any>(null)

const modalAbierto = ref(false)
const editando = ref<SesionCalendario | null>(null)
const guardando = ref(false)
const errorForm = ref('')

/** Archivo PDF elegido al CREAR (aún no subido: el registro no existe). */
const archivoPdfNuevo = ref<File | null>(null)

const toast = reactive({
  show: false,
  mensaje: '',
  tipo: 'success' as 'success' | 'error'
})

const form = reactive({
  fecha: '',
  numeroSesion: null as number | null,
  titulo: '',
  descripcion: '',
  tipo: 'ordinaria',
  hora: '',
  modalidad: 'Salón de Sesiones',
  youtubeUrl: ''
})

const errores = reactive<Record<string, string>>({})

// ============================================
// HELPERS
// ============================================
const mostrarToast = (mensaje: string, tipo: 'success' | 'error' = 'success') => {
  toast.mensaje = mensaje
  toast.tipo = tipo
  toast.show = true
  setTimeout(() => { toast.show = false }, 4000)
}

const formatearFecha = (iso: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

const aInputDate = (iso: string) => String(iso || '').slice(0, 10)

const claseEstado = (estado: string) => {
  const mapa: Record<string, string> = {
    'en-vivo': 'bg-red-100 text-red-700',
    'video-pdf': 'bg-blue-100 text-blue-700',
    'solo-pdf': 'bg-amber-100 text-amber-700',
    'solo-video': 'bg-purple-100 text-purple-700',
    vacio: 'bg-gray-100 text-gray-600',
    inactivo: 'bg-gray-100 text-gray-500'
  }
  return mapa[estado] || 'bg-gray-100 text-gray-600'
}

const etiquetaEstado = (estado: string) => {
  const mapa: Record<string, string> = {
    'en-vivo': 'EN VIVO',
    'video-pdf': 'Video + PDF',
    'solo-pdf': 'Solo PDF',
    'solo-video': 'Solo video',
    vacio: 'Sin contenido'
  }
  return mapa[estado] || 'Sin contenido'
}

/** Estado que tendría el formulario actual. */
const estadoCalculado = computed(() => {
  const tienePdf = Boolean(editando.value?.pdfUrl)
  const tieneYt = Boolean(form.youtubeUrl)

  if (tieneYt && tienePdf) return 'video-pdf'
  if (tienePdf) return 'solo-pdf'
  if (tieneYt) return 'solo-video'
  return 'vacio'
})

// ============================================
// CARGA
// ============================================
const cargar = async () => {
  loading.value = true
  error.value = ''

  try {
    const resultado = await api.getSesiones({ limite: '100' })
    sesiones.value = resultado.sesiones
  } catch (e: any) {
    error.value = e.message || 'No se pudieron cargar las sesiones'
  } finally {
    loading.value = false
  }
}

const cargarEstadoPreviews = async () => {
  try {
    previewsEstado.value = await api.getEstadoPreviews()
  } catch {
    previewsEstado.value = null
  }
}

// ============================================
// MODAL
// ============================================
const limpiarForm = () => {
  form.fecha = ''
  form.numeroSesion = null
  form.titulo = ''
  form.descripcion = ''
  form.tipo = 'ordinaria'
  form.hora = ''
  form.modalidad = 'Salón de Sesiones'
  form.youtubeUrl = ''
  archivoPdfNuevo.value = null
  Object.keys(errores).forEach((k) => delete errores[k])
  errorForm.value = ''
}

const abrirModalCrear = () => {
  limpiarForm()
  editando.value = null
  modalAbierto.value = true
}

const abrirModalEditar = (s: SesionCalendario) => {
  limpiarForm()
  editando.value = s

  form.fecha = aInputDate(s.fecha)
  form.numeroSesion = s.numeroSesion
  form.titulo = s.titulo
  form.descripcion = s.descripcion || ''
  form.tipo = s.tipo
  form.hora = s.hora || ''
  form.modalidad = s.modalidad || 'Salón de Sesiones'
  form.youtubeUrl = s.youtubeUrl || ''

  modalAbierto.value = true
}

const cerrarModal = () => {
  modalAbierto.value = false
  editando.value = null
  archivoPdfNuevo.value = null
  errorForm.value = ''
}

// ============================================
// PDF AL CREAR (selección previa, aún sin subir)
// ============================================
const onSeleccionarPdfNuevo = (evento: Event) => {
  const input = evento.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  if (!file.name.toLowerCase().endsWith('.pdf')) {
    errores.pdf = 'Solo se permiten archivos PDF'
    input.value = ''
    return
  }

  if (file.size > 100 * 1024 * 1024) {
    errores.pdf = 'El PDF supera el límite de 100 MB'
    input.value = ''
    return
  }

  archivoPdfNuevo.value = file
  delete errores.pdf
  input.value = ''
}

const quitarArchivoNuevo = () => {
  archivoPdfNuevo.value = null
  delete errores.pdf
}

// ============================================
// GUARDAR
// ============================================
const guardar = async () => {
  Object.keys(errores).forEach((k) => delete errores[k])
  errorForm.value = ''

  let valido = true

  if (!form.fecha) {
    errores.fecha = 'La fecha es obligatoria'
    valido = false
  }

  // El PDF es obligatorio al crear la sesión.
  // Al editar no se exige: la sesión puede existir ya sin documento.
  if (!editando.value && !archivoPdfNuevo.value) {
    errores.pdf = 'El PDF es obligatorio para crear la sesión'
    valido = false
  }

  if (!valido) return

  guardando.value = true

  try {
    const payload: PayloadSesion = {
      fecha: form.fecha,
      numeroSesion: form.numeroSesion || null,
      titulo: form.titulo || 'Sesión Camaral',
      descripcion: form.descripcion || '',
      tipo: form.tipo || 'ordinaria',
      hora: form.hora || '',
      modalidad: form.modalidad || 'Salón de Sesiones',
      youtubeUrl: form.youtubeUrl || null
    }

    if (editando.value) {
      // ---------- EDITAR ----------
      await api.actualizarSesion(editando.value.id, payload)
      mostrarToast('Sesión actualizada')

      cerrarModal()
      await cargar()
    } else {
      // ---------- CREAR ----------
      const creada = await api.crearSesion(payload)

      // Subir el PDF a la sesión recién creada.
      // Si falla, la sesión queda creada pero se avisa: el usuario
      // puede reintentar desde el botón 📄 de la tabla.
      try {
        const resultado = await api.subirPdf(creada.id, archivoPdfNuevo.value!)

        if (resultado.previewGenerada) {
          mostrarToast('Sesión creada con PDF y vista previa')
        } else {
          mostrarToast(
            `Sesión creada. PDF subido sin vista previa: ${resultado.motivo || 'ghostscript no disponible'}`,
            'error'
          )
        }

        cerrarModal()
      } catch (errPdf: any) {
        // La sesión existe: se cierra el modal y se avisa del fallo del PDF
        cerrarModal()
        mostrarToast(
          `Sesión creada, pero el PDF no se pudo subir: ${errPdf.message}. ` +
          'Súbelo con el botón 📄 de la tabla.',
          'error'
        )
      }

      await cargar()
    }
  } catch (e: any) {
    errorForm.value = e.message || 'No se pudo guardar'
  } finally {
    guardando.value = false
  }
}

// ============================================
// PDF
// ============================================
const onSelectPdf = async (evento: Event, s: SesionCalendario) => {
  const input = evento.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  if (!file.name.toLowerCase().endsWith('.pdf')) {
    mostrarToast('Solo se permiten archivos PDF', 'error')
    input.value = ''
    return
  }

  subiendo.value = s.id

  try {
    const resultado = await api.subirPdf(s.id, file)

    if (resultado.previewGenerada) {
      mostrarToast('PDF subido y vista previa generada')
    } else {
      mostrarToast(
        `PDF subido, pero sin vista previa: ${resultado.motivo || 'ghostscript no disponible'}`,
        'error'
      )
    }

    await cargar()

    // Si el modal está abierto para esta sesión, refrescar su contenido
    // para que la nueva imagen y el nombre del PDF aparezcan al instante.
    if (editando.value && editando.value.id === s.id) {
      const fresco = sesiones.value.find((x) => x.id === s.id)
      if (fresco) editando.value = fresco
    }
  } catch (e: any) {
    mostrarToast(e.message || 'No se pudo subir el PDF', 'error')
  } finally {
    subiendo.value = null
    input.value = ''
  }
}

const quitarPdf = async (s: SesionCalendario) => {
  const ok = window.confirm(
    `¿Quitar el PDF de "${s.titulo}"?\n\nSe borran el PDF y su imagen de vista previa.`
  )
  if (!ok) return

  try {
    await api.eliminarPdf(s.id)
    mostrarToast('PDF eliminado')
    await cargar()

    // Refrescar el modal si estaba abierto en esta sesión
    if (editando.value && editando.value.id === s.id) {
      const fresco = sesiones.value.find((x) => x.id === s.id)
      if (fresco) editando.value = fresco
    }
  } catch (e: any) {
    mostrarToast(e.message || 'No se pudo quitar el PDF', 'error')
  }
}

// ============================================
// ELIMINAR
// ============================================
const confirmarEliminar = async (s: SesionCalendario) => {
  const ok = window.confirm(
    `¿Eliminar la sesión "${s.titulo}" del ${formatearFecha(s.fecha)}?\n\n` +
    'Los archivos permanecen en el servidor.'
  )
  if (!ok) return

  try {
    await api.eliminarSesion(s.id)
    mostrarToast('Sesión eliminada')
    await cargar()
  } catch (e: any) {
    mostrarToast(e.message || 'No se pudo eliminar', 'error')
  }
}

// ============================================
// MONTAJE
// ============================================
onMounted(() => {
  cargar()
  cargarEstadoPreviews()
})
</script>
