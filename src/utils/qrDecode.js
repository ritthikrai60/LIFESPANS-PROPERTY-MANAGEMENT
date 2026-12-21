import jsQR from 'jsqr'

export function decodeQrFromVideo(videoEl, canvas) {
  if (!videoEl || !canvas || videoEl.readyState < 2) return null
  const vw = videoEl.videoWidth
  const vh = videoEl.videoHeight
  if (!vw || !vh) return null

  const scale = Math.min(1, 640 / vw)
  const w = Math.max(1, Math.round(vw * scale))
  const h = Math.max(1, Math.round(vh * scale))
  canvas.width = w
  canvas.height = h

  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(videoEl, 0, 0, w, h)
  const imgData = ctx.getImageData(0, 0, w, h)
  const result = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' })
  return result?.data ? String(result.data).trim() : null
}

export function decodeQrFromFile(file) {
  return new Promise((resolve) => {
    if (!file) return resolve(null)
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        try {
          const maxDim = 1200
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1))
          const w = Math.max(1, Math.round(img.width * scale))
          const h = Math.max(1, Math.round(img.height * scale))
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (!ctx) return resolve(null)
          ctx.drawImage(img, 0, 0, w, h)
          const imgData = ctx.getImageData(0, 0, w, h)
          const result = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' })
          resolve(result?.data ? String(result.data).trim() : null)
        } catch {
          resolve(null)
        }
      }
      img.onerror = () => resolve(null)
      img.src = String(reader.result || '')
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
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
