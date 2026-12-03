// composables/useArchivoSeguro.ts
// ============================================================
// 🛡️ VALIDACIÓN DE ARCHIVOS EN EL CMS
// ============================================================
// El atributo `accept="image/png"` de un <input type="file"> es SOLO una
// sugerencia para el diálogo del sistema. Cualquiera puede renombrar un
// .exe a .png, o modificar el DOM, y subirlo igualmente.
//
// El backend ya valida MIME con multer, pero esta capa permite avisar al
// usuario antes de subir 20 MB que van a ser rechazados, y comprobar la
// firma real del archivo (magic bytes) sin fiarse de la extensión.
//
// USO
//   const { validarImagen, validarPdf } = useArchivoSeguro()
//
//   const r = await validarImagen(file)
//   if (!r.ok) { alert(r.motivo); return }
// ============================================================

export interface ResultadoValidacion {
  ok: boolean
  motivo?: string
}

/** Tamaño máximo por defecto para imágenes (20 MB). */
export const MAX_IMAGEN_BYTES = 20 * 1024 * 1024

/** Tamaño máximo por defecto para PDFs (50 MB). */
export const MAX_PDF_BYTES = 50 * 1024 * 1024

/**
 * Lee los primeros bytes del archivo para comprobar su firma real.
 * Devuelve un Uint8Array or Uint8Array vacío si falla.
 */
const leerCabecera = (file: File, bytes = 12): Promise<Uint8Array> =>
  new Promise((resolve) => {
    try {
      const lector = new FileReader()
      lector.onload = (e) => {
        const buf = e.target?.result
        resolve(buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array())
      }
      lector.onerror = () => resolve(new Uint8Array())
      lector.readAsArrayBuffer(file.slice(0, bytes))
    } catch {
      resolve(new Uint8Array())
    }
  })

/** Compara los primeros bytes con una firma conocida. */
const coincide = (buf: Uint8Array, firma: number[], offset = 0): boolean => {
  if (buf.length < offset + firma.length) return false
  return firma.every((b, i) => buf[offset + i] === b)
}

/** Firmas de los formatos de imagen aceptados. */
const FIRMAS_IMAGEN: Array<{ nombre: string; probar: (b: Uint8Array) => boolean }> = [
  { nombre: 'PNG', probar: (b) => coincide(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { nombre: 'JPEG', probar: (b) => coincide(b, [0xff, 0xd8, 0xff]) },
  { nombre: 'GIF', probar: (b) => coincide(b, [0x47, 0x49, 0x46, 0x38]) },
  {
    nombre: 'WEBP',
    probar: (b) => coincide(b, [0x52, 0x49, 0x46, 0x46]) && coincide(b, [0x57, 0x45, 0x42, 0x50], 8)
  }
]

/**
 * Valida una imagen comprobando tamaño, tipo declarado y firma real.
 *
 * @param file   Archivo del input
 * @param maxMB  Límite en MB (20 por defecto)
 */
export const validarImagen = async (
  file: File,
  maxMB = MAX_IMAGEN_BYTES
): Promise<ResultadoValidacion> => {
  if (!file) return { ok: false, motivo: 'No se seleccionó ningún archivo.' }

  if (file.size === 0) {
    return { ok: false, motivo: 'El archivo está vacío.' }
  }

  if (file.size > maxMB) {
    const mb = (file.size / 1024 / 1024).toFixed(1)
    const limite = (maxMB / 1024 / 1024).toFixed(0)
    return { ok: false, motivo: `La imagen pesa ${mb} MB. El máximo permitido es ${limite} MB.` }
  }

  // Tipo declarado por el navegador
  if (file.type && !file.type.startsWith('image/')) {
    return { ok: false, motivo: `El archivo no es una imagen (tipo: ${file.type}).` }
  }

  // Firma real: no basta con la extensión ni con el MIME declarado
  const cabecera = await leerCabecera(file)
  const formato = FIRMAS_IMAGEN.find((f) => f.probar(cabecera))

  if (!formato) {
    return {
      ok: false,
      motivo:
        'El archivo no es una imagen válida (PNG, JPEG, GIF o WEBP). ' +
        'Si renombraste otro tipo de archivo, no se aceptará.'
    }
  }

  return { ok: true, motivo: formato.nombre }
}

/**
 * Valida un PDF comprobando tamaño, tipo y firma "%PDF-".
 */
export const validarPdf = async (
  file: File,
  maxMB = MAX_PDF_BYTES
): Promise<ResultadoValidacion> => {
  if (!file) return { ok: false, motivo: 'No se seleccionó ningún archivo.' }

  if (file.size === 0) {
    return { ok: false, motivo: 'El archivo está vacío.' }
  }

  if (file.size > maxMB) {
    const mb = (file.size / 1024 / 1024).toFixed(1)
    const limite = (maxMB / 1024 / 1024).toFixed(0)
    return { ok: false, motivo: `El PDF pesa ${mb} MB. El máximo permitido es ${limite} MB.` }
  }

  if (file.type && file.type !== 'application/pdf') {
    return { ok: false, motivo: `El archivo no es un PDF (tipo: ${file.type}).` }
  }

  const cabecera = await leerCabecera(file, 5)
  // %PDF-
  const esPdf = coincide(cabecera, [0x25, 0x50, 0x44, 0x46, 0x2d])

  if (!esPdf) {
    return {
      ok: false,
      motivo:
        'El archivo no es un PDF válido (no empieza con %PDF-). ' +
        'Si renombraste otro tipo de archivo, no se aceptará.'
    }
  }

  return { ok: true, motivo: 'PDF' }
}

export const useArchivoSeguro = () => ({
  validarImagen,
  validarPdf,
  MAX_IMAGEN_BYTES,
  MAX_PDF_BYTES
})
