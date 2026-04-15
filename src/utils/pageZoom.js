const DEFAULT_PROBE_SIZE = 100

const normalizeZoomValue = (zoomValue) => {
  if (zoomValue === null || zoomValue === undefined) return ''

  const value = String(zoomValue).trim()
  if (!value) return ''

  if (value.endsWith('%')) return value

  const numeric = Number.parseFloat(value)
  if (!Number.isFinite(numeric)) return value

  if (numeric >= 10) return `${numeric}%`

  return value
}

const parseZoomToFactor = (zoomValue) => {
  const normalized = normalizeZoomValue(zoomValue)
  if (!normalized) return 1

  if (normalized.endsWith('%')) {
    const parsed = Number.parseFloat(normalized)
    return Number.isFinite(parsed) && parsed > 0 ? parsed / 100 : 1
  }

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

const getStyleZoomFactor = (doc = document) => {
  if (!doc) return 1
  const bodyZoom = doc.body?.style?.zoom ?? ''
  const htmlZoom = doc.documentElement?.style?.zoom ?? ''
  return parseZoomToFactor(bodyZoom || htmlZoom)
}

const getMeasuredElementZoom = (element) => {
  if (typeof document === 'undefined') return 1

  const doc = element?.ownerDocument ?? document
  const body = doc.body

  if (!body) return getStyleZoomFactor(doc)

  const probe = doc.createElement('div')
  probe.setAttribute('data-zoom-probe', 'true')
  probe.style.position = 'fixed'
  probe.style.left = '-10000px'
  probe.style.top = '-10000px'
  probe.style.width = `${DEFAULT_PROBE_SIZE}px`
  probe.style.height = `${DEFAULT_PROBE_SIZE}px`
  probe.style.pointerEvents = 'none'
  probe.style.visibility = 'hidden'

  body.appendChild(probe)

  const rect = probe.getBoundingClientRect()
  body.removeChild(probe)

  const measured = rect.width / DEFAULT_PROBE_SIZE
  if (Number.isFinite(measured) && measured > 0) return measured

  return getStyleZoomFactor(doc)
}

export { getMeasuredElementZoom, getStyleZoomFactor, normalizeZoomValue, parseZoomToFactor }
