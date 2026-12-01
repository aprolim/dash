// composables/useCalendarioSesiones.ts
//
// CRUD del calendario de sesiones camarales con los 3 estados:
//   1. solo-pdf    → días antes: convocatoria (imagen del PDF)
//   2. en-vivo     → el día: transmisión por YouTube
//   3. video-pdf   → después: grabación + PDF final
//
// Endpoints: /api/sesiones/calendario/*

export interface SesionCalendario {
  id: string
  fecha: string
  numeroSesion: number | null
  titulo: string
  descripcion: string
  tipo: 'ordinaria' | 'extraordinaria' | 'especial'
  hora: string
  modalidad: string

  estado: 'solo-pdf' | 'en-vivo' | 'video-pdf' | 'solo-video' | 'vacio' | 'inactivo'
  estadoLabel: string

  pdfUrl: string | null
  pdfNombre: string | null
  imagenUrl: string | null

  youtubeUrl: string | null
  youtubeId: string | null
  isLive: boolean

  // Solo en el detalle admin
  esActivo?: boolean
  pdf?: any
  imagenPreview?: any
  createdAt?: string
  updatedAt?: string
}

export interface PayloadSesion {
  fecha: string
  numeroSesion?: number | null
  titulo?: string
  descripcion?: string
  tipo?: string
  hora?: string
  modalidad?: string
  youtubeUrl?: string | null
  esActivo?: boolean
}

export const useCalendarioSesionesAdmin = () => {
  const config = useRuntimeConfig()
  const baseUrl = (config.public.apiUrl || 'https://demoback.senado.gob.bo/api')
    .replace(/\/$/, '')

  const API_HOST = baseUrl.replace(/\/api\/?$/, '')

  const token = () =>
    typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null

  const headers = (json = true) => {
    const h: Record<string, string> = {}
    const t = token()
    if (t) h.Authorization = `Bearer ${t}`
    if (json) h['Content-Type'] = 'application/json'
    return h
  }

  /** Convierte rutas relativas de archivos a URL absoluta del backend. */
  const resolverArchivo = (url: string | null | undefined) => {
    if (!url) return ''
    if (/^https?:\/\//i.test(url)) return url
    return `${API_HOST}${url.startsWith('/') ? '' : '/'}${url}`
  }

  // ============================================
  // LISTADO
  // ============================================
  const getSesiones = async (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString()
    const url = `${baseUrl}/sesiones/calendario/admin/lista${qs ? '?' + qs : ''}`

    const res = await fetch(url, { headers: headers(false) })

    const text = await res.text()
    let json: any
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error(`Respuesta no válida (HTTP ${res.status})`)
    }

    if (!res.ok || !json.success) {
      throw new Error(json.message || `Error ${res.status}`)
    }

    return {
      sesiones: (json.sesiones || []) as SesionCalendario[],
      total: json.total || 0,
      paginas: json.paginas || 1
    }
  }

  // ============================================
  // DETALLE
  // ============================================
  const getSesion = async (id: string): Promise<SesionCalendario> => {
    const res = await fetch(`${baseUrl}/sesiones/calendario/admin/${id}`, {
      headers: headers(false)
    })

    const json = await res.json().catch(() => ({}))

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo cargar la sesión')
    }

    return json.sesion
  }

  // ============================================
  // CREAR
  // ============================================
  const crearSesion = async (payload: PayloadSesion): Promise<SesionCalendario> => {
    const res = await fetch(`${baseUrl}/sesiones/calendario`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(payload)
    })

    const json = await res.json().catch(() => ({}))

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo crear la sesión')
    }

    return json.sesion
  }

  // ============================================
  // ACTUALIZAR
  // ============================================
  const actualizarSesion = async (
    id: string,
    payload: Partial<PayloadSesion>
  ): Promise<SesionCalendario> => {
    const res = await fetch(`${baseUrl}/sesiones/calendario/${id}`, {
      method: 'PUT',
      headers: headers(),
      body: JSON.stringify(payload)
    })

    const json = await res.json().catch(() => ({}))

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo actualizar la sesión')
    }

    return json.sesion
  }

  // ============================================
  // PDF
  // ============================================
  /**
   * Sube o reemplaza el PDF. El backend genera la imagen de preview.
   * @returns true si la preview se generó correctamente
   */
  const subirPdf = async (
    id: string,
    file: File
  ): Promise<{ sesion: SesionCalendario; previewGenerada: boolean; motivo?: string }> => {
    const formData = new FormData()
    formData.append('archivo', file)

    const res = await fetch(`${baseUrl}/sesiones/calendario/${id}/pdf`, {
      method: 'POST',
      headers: token() ? { Authorization: `Bearer ${token()}` } : {},
      body: formData
    })

    const text = await res.text()
    let json: any
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error(`El servidor devolvió una respuesta no válida (HTTP ${res.status})`)
    }

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo subir el PDF')
    }

    return {
      sesion: json.sesion,
      previewGenerada: Boolean(json.previewGenerada),
      motivo: json.motivoSinPreview || undefined
    }
  }

  const eliminarPdf = async (id: string): Promise<SesionCalendario> => {
    const res = await fetch(`${baseUrl}/sesiones/calendario/${id}/pdf`, {
      method: 'DELETE',
      headers: headers(false)
    })

    const json = await res.json().catch(() => ({}))

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo quitar el PDF')
    }

    return json.sesion
  }

  // ============================================
  // EN VIVO
  // ============================================
  const cambiarEnVivo = async (
    id: string,
    activo: boolean
  ): Promise<{ sesion: SesionCalendario; desactivadas: number }> => {
    const res = await fetch(`${baseUrl}/sesiones/calendario/${id}/en-vivo`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({ activo })
    })

    const json = await res.json().catch(() => ({}))

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo cambiar el estado en vivo')
    }

    return {
      sesion: json.sesion,
      desactivadas: json.desactivadas || 0
    }
  }

  // ============================================
  // ELIMINAR
  // ============================================
  const eliminarSesion = async (id: string): Promise<void> => {
    const res = await fetch(`${baseUrl}/sesiones/calendario/${id}`, {
      method: 'DELETE',
      headers: headers(false)
    })

    const json = await res.json().catch(() => ({}))

    if (!res.ok || !json.success) {
      throw new Error(json.message || 'No se pudo eliminar la sesión')
    }
  }

  // ============================================
  // DIAGNÓSTICO
  // ============================================
  const getEstadoPreviews = async () => {
    const res = await fetch(`${baseUrl}/sesiones/calendario/admin/estado-previews`, {
      headers: headers(false)
    })
    return res.json()
  }

  return {
    getSesiones,
    getSesion,
    crearSesion,
    actualizarSesion,
    subirPdf,
    eliminarPdf,
    cambiarEnVivo,
    eliminarSesion,
    getEstadoPreviews,
    resolverArchivo
  }
}
