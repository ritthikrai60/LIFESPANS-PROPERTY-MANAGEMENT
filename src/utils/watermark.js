export async function processPhotoWithWatermark(file, { roomName = '', staffName = '' } = {}) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

  const img = await new Promise((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = reject
    el.src = dataUrl
  })

  const maxDim = 1280
  let w = img.width
  let h = img.height
  if (w > maxDim || h > maxDim) {
    if (w >= h) {
      h = Math.round((h * maxDim) / w)
      w = maxDim
    } else {
      w = Math.round((w * maxDim) / h)
      h = maxDim
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)

  // Sample average luminance to detect overly dark photos
  let isDarkWarning = false
  try {
    const sample = ctx.getImageData(0, 0, w, h).data
    let lumSum = 0
    let count = 0
    const step = 16 * 4
    for (let i = 0; i < sample.length; i += step) {
      lumSum += 0.299 * sample[i] + 0.587 * sample[i + 1] + 0.114 * sample[i + 2]
      count++
    }
    const avgLum = count > 0 ? lumSum / count : 128
    isDarkWarning = avgLum < 45
  } catch {
    isDarkWarning = false
  }

  // Stamp clean watermark footer bar
  const barH = Math.max(36, Math.round(h * 0.055))
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'
  ctx.fillRect(0, h - barH, w, barH)

  const now = new Date()
  const stampTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const label = `Veda Siam · ${roomName || 'Area'} · ${staffName || 'Staff'} · ${stampTime}`

  ctx.fillStyle = '#ffffff'
  ctx.font = `600 ${Math.max(13, Math.round(barH * 0.44))}px sans-serif`
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 14, h - barH / 2, w - 28)

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.84),
    isDarkWarning
  }
}
