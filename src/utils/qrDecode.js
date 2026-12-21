import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill'

let prepared = false
function ensurePrepared() {
  if (prepared) return
  prepared = true
  try {
    prepareZXingModule({
      overrides: {
        locateFile: (filePath, prefix) => {
          if (filePath.endsWith('.wasm')) return '/wasm/zxing_reader.wasm'
          return `${prefix}${filePath}`
        }
      }
    })
  } catch {
    // non-fatal; library will fall back if already initialized
  }
}

export function createScanner(formats = ['qr_code']) {
  ensurePrepared()
  return new BarcodeDetector({ formats })
}

export async function decodeFromVideo(detector, videoEl) {
  if (!detector || !videoEl || videoEl.readyState < 2) return null
  if (!videoEl.videoWidth || !videoEl.videoHeight) return null
  try {
    const codes = await detector.detect(videoEl)
    if (codes && codes.length > 0 && codes[0].rawValue) {
      return String(codes[0].rawValue).trim()
    }
  } catch {
    // ignore transient frame decode errors
  }
  return null
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(url)
      reject(err)
    }
    img.src = url
  })
}

export async function decodeFromFile(detector, file) {
  if (!detector || !file) return null
  let bitmap = null
  try {
    const source = typeof createImageBitmap === 'function'
      ? (bitmap = await createImageBitmap(file))
      : await loadImageElement(file)
    const codes = await detector.detect(source)
    if (codes && codes.length > 0 && codes[0].rawValue) {
      return String(codes[0].rawValue).trim()
    }
  } catch {
    // fallback if createImageBitmap fails on a specific format
    try {
      const img = await loadImageElement(file)
      const codes = await detector.detect(img)
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return String(codes[0].rawValue).trim()
      }
    } catch {
      return null
    }
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close()
  }
  return null
}

export function hasTorchSupport(stream) {
  try {
    const track = stream?.getVideoTracks?.()[0]
    if (!track || typeof track.getCapabilities !== 'function') return false
    return track.getCapabilities()?.torch === true
  } catch {
    return false
  }
}

export async function setTorch(stream, enabled) {
  try {
    const track = stream?.getVideoTracks?.()[0]
    if (!track || typeof track.applyConstraints !== 'function') return false
    await track.applyConstraints({ advanced: [{ torch: Boolean(enabled) }] })
    return true
  } catch {
    return false
  }
}

export function getCameraErrorMessage(err, tObj) {
  const isLocal = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname)
  if (typeof window !== 'undefined' && !window.isSecureContext && !isLocal) {
    return tObj.cameraHttpsRequired || 'Live camera requires HTTPS — use "Snap QR Photo" below instead'
  }
  const name = err?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return tObj.cameraPermissionDenied || 'Camera permission denied — allow camera access or use "Snap QR Photo"'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return tObj.cameraNoDevice || 'No camera detected — use "Snap QR Photo" or enter code manually'
  }
  return tObj.cameraNoDevice || tObj.cameraNotSupported
}
