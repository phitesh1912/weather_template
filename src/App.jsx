import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getMeasuredElementZoom } from './utils/pageZoom'

// Fixed design canvas size
const BASE_W = 1920
const BASE_H = 1080

// Default weather shown before live data loads
const defaultWeather = {
  city: 'Santorini',
  temperature: 24,
  feelsLike: 26,
  condition: 'Breezy & Sunny',
  humidity: 58,
  chanceOfRain: 18,
  aqi: 42,
  aqiLabel: 'Good',
  aqiTone: 'good',
  wind: '12 km/h',
  windSpeed: 6,
  windComfort: 'Gentle breeze',
  outdoorComfort: 'Excellent',
  icon: '🌤️',
  main: 'Clear',
  phase: 'afternoon',
  clouds: 30,
  sunrise: null,
  sunset: null,
  timezone: 0,
}

// Auto refresh every 10 minutes
const refreshIntervalMs = 10 * 60 * 1000

// Convert "scattered clouds" to "Scattered Clouds"
const formatCondition = (description = '') =>
  description
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

// Pick a weather emoji from main weather type
const getIconForMain = (main = '') => {
  switch (main.toLowerCase()) {
    case 'rain':
    case 'drizzle':
      return '🌧️'
    case 'thunderstorm':
      return '⛈️'
    case 'snow':
      return '❄️'
    case 'mist':
    case 'fog':
    case 'haze':
    case 'smoke':
      return '🌫️'
    case 'clouds':
      return '☁️'
    default:
      return '🌤️'
  }
}

const isRainCondition = (main = '') =>
  ['rain', 'drizzle', 'thunderstorm'].includes(main.toLowerCase())

const isSnowCondition = (main = '') =>
  ['snow'].includes(main.toLowerCase())

// Simple fake insight values used when some live values are unavailable
const computeInsights = (city = '', main = '') => {
  const text = `${city}`.trim().toLowerCase()
  let hash = 0

  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 10000
  }

  const baseRain = 5 + (hash % 70)
  const rainBoost = isRainCondition(main) ? 15 : 0
  const chanceOfRain = Math.min(95, baseRain + rainBoost)

  const aqiSeed = (hash * 7 + 19) % 10000
  const aqi = 20 + (aqiSeed % 130)

  return { chanceOfRain, aqi }
}

// Convert OWM AQI index into readable label and value
const mapAqiScale = (aqiIndex) => {
  switch (aqiIndex) {
    case 1:
      return { value: 40, label: 'Good', tone: 'good' }
    case 2:
      return { value: 80, label: 'Fair', tone: 'fair' }
    case 3:
      return { value: 130, label: 'Moderate', tone: 'moderate' }
    case 4:
      return { value: 180, label: 'Poor', tone: 'poor' }
    case 5:
      return { value: 250, label: 'Very Poor', tone: 'very-poor' }
    default:
      return {
        value: defaultWeather.aqi,
        label: defaultWeather.aqiLabel,
        tone: defaultWeather.aqiTone,
      }
  }
}

// Wind comfort text from speed
const getWindComfort = (windSpeed = 0) => {
  if (windSpeed < 3) return 'Calm air'
  if (windSpeed < 6) return 'Gentle breeze'
  if (windSpeed < 10) return 'Breezy'
  if (windSpeed < 14) return 'Windy'
  return 'Strong wind'
}

// Simple comfort score for outdoor feel
const getOutdoorComfort = ({ temp, humidity, chanceOfRain, main }) => {
  let score = 100

  if (temp < 10) score -= 20
  if (temp > 30) score -= 25
  if (humidity > 70) score -= 15
  if (chanceOfRain > 50 || isRainCondition(main)) score -= 20
  if (chanceOfRain > 75) score -= 15

  if (score >= 80) return 'Excellent'
  if (score >= 60) return 'Comfortable'
  if (score >= 40) return 'Caution'
  return 'Stay indoors'
}

// Decide visual phase from local hour
const getLocalPhase = (timestampSeconds = Date.now() / 1000, timezoneOffsetSeconds = 0) => {
  const localTimestamp = (timestampSeconds + timezoneOffsetSeconds) * 1000
  const hour = new Date(localTimestamp).getUTCHours()

  if (hour >= 6 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 20) return 'evening'
  return 'night'
}

function App() {
  const hostRef = useRef(null)
  const [layout, setLayout] = useState({ scaleX: 1, scaleY: 1, left: 0, top: 0 })
  const [weather, setWeather] = useState(defaultWeather)
  const [status, setStatus] = useState({ loading: false, error: '' })
  const [localTime, setLocalTime] = useState('')
  const [lastUpdated, setLastUpdated] = useState(null)

  // Store the last successful query so refresh can use it again
  const lastQueryRef = useRef({ type: 'city', value: defaultWeather.city })

  // Prevent repeated permission prompt alerts
  const hasPromptedRef = useRef(false)

  const apiKey = import.meta.env.VITE_OPENWEATHER_API_KEY

  // Theme class changes background mood
  const themeClass = useMemo(() => {
    const resolved = isRainCondition(weather.main)
      ? 'rain'
      : isSnowCondition(weather.main)
        ? 'snow'
        : 'clear'

    return `theme-${resolved}`
  }, [weather.main])

  // Day phase class changes tint slightly
  const phaseClass = `phase-${weather.phase || 'afternoon'}`

  // Wind value stored in CSS variable if needed
  const windValue = Math.max(1, Math.min(18, weather.windSpeed || 6))

  const recomputeLayout = useCallback(() => {
    const host = hostRef.current
    if (!host) return

    const hostRect = host.getBoundingClientRect()
    if (!hostRect.width || !hostRect.height) return

    const measuredZoom = getMeasuredElementZoom(host)
    const effectiveWidth = hostRect.width / measuredZoom
    const effectiveHeight = hostRect.height / measuredZoom

    const scaleX = effectiveWidth / BASE_W
    const scaleY = effectiveHeight / BASE_H

    setLayout((prev) => {
      const next = { scaleX, scaleY, left: 0, top: 0 }
      const isSame =
        Math.abs(prev.scaleX - next.scaleX) < 0.0001 &&
        Math.abs(prev.scaleY - next.scaleY) < 0.0001 &&
        prev.left === next.left &&
        prev.top === next.top

      return isSame ? prev : next
    })
  }, [])

  // Create 6 simple hourly forecast boxes from current weather
  const hourlyForecast = useMemo(() => {
    const base = weather.temperature
    const now = new Date()

    return Array.from({ length: 6 }).map((_, index) => {
      const hour = new Date(now.getTime() + index * 60 * 60 * 1000)
      const delta = Math.sin((index / 6) * Math.PI) * 3
      const temperature = Math.round(base + delta)
      const rain = Math.max(1, Math.min(90, weather.chanceOfRain - 15 + index * 4))

      return {
        label: hour.toLocaleTimeString('en-US', { hour: 'numeric' }),
        temperature,
        rain,
      }
    })
  }, [weather.temperature, weather.chanceOfRain])

  // Get AQI from OpenWeather air pollution API
  const fetchAirQuality = async (lat, lon) => {
    if (!apiKey) return null

    try {
      const response = await fetch(
        `https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${apiKey}`,
      )

      if (!response.ok) return null

      const data = await response.json()
      return data.list?.[0]?.main?.aqi ?? null
    } catch {
      return null
    }
  }

  // Get rain probability from OpenWeather forecast API
  const fetchForecast = async (lat, lon) => {
    if (!apiKey) return null

    try {
      const response = await fetch(
        `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&units=metric&appid=${apiKey}`,
      )

      if (!response.ok) return null

      const data = await response.json()
      const pops = data.list?.slice(0, 3).map((item) => item.pop ?? 0) ?? []

      if (!pops.length) return null

      const avg = pops.reduce((sum, value) => sum + value, 0) / pops.length
      return Math.min(100, Math.max(0, avg * 100))
    } catch {
      return null
    }
  }

  // Fetch by city name
  const fetchWeatherByCity = async (city) => {
    if (!apiKey) {
      setStatus({ loading: false, error: 'Missing API key. Add VITE_OPENWEATHER_API_KEY in .env.' })
      return
    }

    if (!city.trim()) {
      setStatus({ loading: false, error: 'Enter a city name (e.g., Delhi, Mumbai).' })
      return
    }

    setStatus({ loading: true, error: '' })

    try {
      const response = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&units=metric&appid=${apiKey}`,
      )

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('City not found. Try a city like Delhi or Mumbai.')
        }

        throw new Error('Unable to fetch weather. Check the city name and API key.')
      }

      const data = await response.json()
      const main = data.weather?.[0]?.main ?? 'Clear'
      const description = data.weather?.[0]?.description ?? ''
      const windSpeed = data.wind?.speed ?? defaultWeather.windSpeed
      const clouds = data.clouds?.all ?? defaultWeather.clouds
      const phase = getLocalPhase(data.dt, data.timezone)
      const insights = computeInsights(data.name ?? city, main)
      const coords = data.coord ?? {}

      const [aqiIndex, forecastPop] = await Promise.all([
        coords.lat && coords.lon ? fetchAirQuality(coords.lat, coords.lon) : null,
        coords.lat && coords.lon ? fetchForecast(coords.lat, coords.lon) : null,
      ])

      const mappedAqi = mapAqiScale(aqiIndex ?? null)
      const chanceOfRain =
        typeof forecastPop === 'number' ? Math.round(forecastPop) : insights.chanceOfRain

      const updated = {
        city: data.name ?? city,
        temperature: Math.round(data.main?.temp ?? defaultWeather.temperature),
        feelsLike: Math.round(data.main?.feels_like ?? defaultWeather.feelsLike),
        condition: formatCondition(description) || main,
        humidity: Math.round(data.main?.humidity ?? defaultWeather.humidity),
        chanceOfRain,
        aqi: mappedAqi.value,
        aqiLabel: mappedAqi.label,
        aqiTone: mappedAqi.tone,
        wind: `${Math.round(windSpeed * 3.6)} km/h`,
        windSpeed,
        windComfort: getWindComfort(windSpeed),
        outdoorComfort: getOutdoorComfort({
          temp: Math.round(data.main?.temp ?? defaultWeather.temperature),
          humidity: Math.round(data.main?.humidity ?? defaultWeather.humidity),
          chanceOfRain,
          main,
        }),
        icon: getIconForMain(main),
        main,
        phase,
        clouds,
        timezone: data.timezone ?? 0,
        sunrise: data.sys?.sunrise ?? null,
        sunset: data.sys?.sunset ?? null,
      }

      setWeather(updated)
      setStatus({ loading: false, error: '' })
      setLastUpdated(new Date())
      lastQueryRef.current = { type: 'city', value: city }
    } catch (error) {
      setStatus({ loading: false, error: error.message })
    }
  }

  // Fetch by latitude and longitude
  const fetchWeatherByCoords = async ({ lat, lon }) => {
    if (!apiKey) {
      setStatus({ loading: false, error: 'Missing API key. Add VITE_OPENWEATHER_API_KEY in .env.' })
      return
    }

    setStatus({ loading: true, error: '' })

    try {
      const response = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&appid=${apiKey}`,
      )

      if (!response.ok) {
        throw new Error('Unable to fetch weather for this location.')
      }

      const data = await response.json()
      const main = data.weather?.[0]?.main ?? 'Clear'
      const description = data.weather?.[0]?.description ?? ''
      const windSpeed = data.wind?.speed ?? defaultWeather.windSpeed
      const clouds = data.clouds?.all ?? defaultWeather.clouds
      const phase = getLocalPhase(data.dt, data.timezone)
      const insights = computeInsights(data.name ?? defaultWeather.city, main)

      const [aqiIndex, forecastPop] = await Promise.all([
        fetchAirQuality(lat, lon),
        fetchForecast(lat, lon),
      ])

      const mappedAqi = mapAqiScale(aqiIndex ?? null)
      const chanceOfRain =
        typeof forecastPop === 'number' ? Math.round(forecastPop) : insights.chanceOfRain

      const updated = {
        city: data.name ?? defaultWeather.city,
        temperature: Math.round(data.main?.temp ?? defaultWeather.temperature),
        feelsLike: Math.round(data.main?.feels_like ?? defaultWeather.feelsLike),
        condition: formatCondition(description) || main,
        humidity: Math.round(data.main?.humidity ?? defaultWeather.humidity),
        chanceOfRain,
        aqi: mappedAqi.value,
        aqiLabel: mappedAqi.label,
        aqiTone: mappedAqi.tone,
        wind: `${Math.round(windSpeed * 3.6)} km/h`,
        windSpeed,
        windComfort: getWindComfort(windSpeed),
        outdoorComfort: getOutdoorComfort({
          temp: Math.round(data.main?.temp ?? defaultWeather.temperature),
          humidity: Math.round(data.main?.humidity ?? defaultWeather.humidity),
          chanceOfRain,
          main,
        }),
        icon: getIconForMain(main),
        main,
        phase,
        clouds,
        timezone: data.timezone ?? 0,
        sunrise: data.sys?.sunrise ?? null,
        sunset: data.sys?.sunset ?? null,
      }

      setWeather(updated)
      setStatus({ loading: false, error: '' })
      setLastUpdated(new Date())
      lastQueryRef.current = { type: 'coords', value: { lat, lon } }
    } catch (error) {
      setStatus({ loading: false, error: error.message })
    }
  }

  // If browser location fails, try IP-based location
  const fetchLocationByIP = async () => {
    try {
      const response = await fetch('https://ipapi.co/json/')
      if (!response.ok) throw new Error('Unable to resolve IP location.')

      const data = await response.json()

      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        fetchWeatherByCoords({ lat: data.latitude, lon: data.longitude })
        return true
      }

      if (data.city) {
        fetchWeatherByCity(data.city)
        return true
      }

      return false
    } catch {
      return false
    }
  }

  // Get browser location on first load
  const requestBrowserLocationOnLoad = async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const resolved = await fetchLocationByIP()
      if (!resolved) fetchWeatherByCity(defaultWeather.city)
      return
    }

    const getLocation = () => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          fetchWeatherByCoords({
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          })
        },
        async () => {
          const resolved = await fetchLocationByIP()
          if (!resolved) fetchWeatherByCity(defaultWeather.city)
        },
        { enableHighAccuracy: true, timeout: 8000 },
      )
    }

    if (navigator.permissions?.query) {
      try {
        const permissionStatus = await navigator.permissions.query({ name: 'geolocation' })

        if (permissionStatus.state === 'denied') {
          const resolved = await fetchLocationByIP()
          if (!resolved) fetchWeatherByCity(defaultWeather.city)
          return
        }

        if (permissionStatus.state === 'prompt' && !hasPromptedRef.current) {
          hasPromptedRef.current = true
          window.alert('Allow location access to show local weather.')
        }

        getLocation()
        return
      } catch {
        getLocation()
        return
      }
    }

    getLocation()
  }

  // First load
  useEffect(() => {
    requestBrowserLocationOnLoad()
  }, [])

  // Auto refresh using last successful query
  useEffect(() => {
    const interval = setInterval(() => {
      const lastQuery = lastQueryRef.current

      if (lastQuery.type === 'coords') {
        fetchWeatherByCoords(lastQuery.value)
        return
      }

      fetchWeatherByCity(lastQuery.value)
    }, refreshIntervalMs)

    return () => clearInterval(interval)
  }, [])

  // Label for updated time
  const updatedLabel = useMemo(() => {
    if (!lastUpdated) return 'Updated just now'

    const diffMinutes = Math.max(1, Math.round((Date.now() - lastUpdated.getTime()) / 60000))
    return `Updated ${diffMinutes} min ago`
  }, [lastUpdated])

  // Update local city time every minute
  useEffect(() => {
    if (typeof weather.timezone !== 'number') return

    const updateTime = () => {
      const nowUtc = Date.now() / 1000
      const localTimestamp = (nowUtc + weather.timezone) * 1000

      const timeString = new Date(localTimestamp).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'UTC',
      })

      setLocalTime(timeString)
    }

    updateTime()
    const interval = setInterval(updateTime, 60000)
    return () => clearInterval(interval)
  }, [weather.timezone])

  useEffect(() => {
    recomputeLayout()

    const host = hostRef.current
    if (!host) return () => {}

    const resizeObserver = new ResizeObserver(() => {
      recomputeLayout()
    })

    resizeObserver.observe(host)

    const mutationObserver = new MutationObserver(() => {
      recomputeLayout()
    })

    if (document.body) {
      mutationObserver.observe(document.body, { attributes: true, attributeFilter: ['style'] })
    }

    if (document.documentElement) {
      mutationObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style'],
      })
    }

    const handleViewportResize = () => {
      recomputeLayout()
    }

    const viewport = window.visualViewport
    if (viewport) {
      viewport.addEventListener('resize', handleViewportResize)
    }

    window.addEventListener('resize', handleViewportResize)

    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      if (viewport) {
        viewport.removeEventListener('resize', handleViewportResize)
      }
      window.removeEventListener('resize', handleViewportResize)
    }
  }, [recomputeLayout])

  return (
    <div className="template-root">
      <div ref={hostRef} className="template-host">
        <div
          className="template-canvas"
          style={{
            width: `${BASE_W}px`,
            height: `${BASE_H}px`,
            left: layout.left,
            top: layout.top,
            transform: `scale(${layout.scaleX}, ${layout.scaleY})`,
            transformOrigin: 'top left',
          }}
        >
          <div
            className={`dashboard-shell text-slate-900 ${themeClass} ${phaseClass}`}
            style={{
              '--wind-speed': windValue,
              '--aqi-level': weather.aqi,
            }}
          >
            {/* Full screen background video */}
            <video
              className="bg-video"
              autoPlay
              muted
              loop
              playsInline
              poster="/assets/clouds 2.mp4"
            >
              <source src="/assets/clouds 2.mp4" type="video/mp4" />
            </video>

            {/* Main fixed billboard frame */}
            <main className="billboard-main">
              <section className="hero-panel">
                {/* Top header */}
                <header className="hero-header">
                  <div>
                    <p className="hero-kicker">Smart City Weather</p>
                    <p className="hero-location">
                      {weather.city} · {localTime || 'Local time'}
                    </p>
                    <p className="hero-updated">{updatedLabel}</p>
                  </div>
                </header>

                {/* Main temperature + icon row */}
                <div className="hero-main">
                  <div className="hero-copy">
                    <div className="hero-temp">
                      {weather.temperature}°
                      <span className="hero-unit">C</span>
                    </div>

                    <p className="hero-condition">{weather.condition}</p>

                    <p className="hero-sub">
                      Feels like {Math.round(weather.feelsLike)}° · Outdoor comfort{' '}
                      {weather.outdoorComfort}
                    </p>
                  </div>

                  <div className="hero-icon" aria-hidden="true">
                    <span>{weather.icon}</span>
                  </div>
                </div>

                {/* 4 summary metric cards */}
                <div className="hero-badges">
                  <div className="hero-badge hero-badge-wind">
                    <span className="hero-badge-label">Wind</span>
                    <strong className="hero-badge-value">{weather.windComfort}</strong>
                  </div>

                  <div className="hero-badge hero-badge-rain">
                    <span className="hero-badge-label">Rain risk</span>
                    <strong className="hero-badge-value">{weather.chanceOfRain}%</strong>
                  </div>

                  <div className="hero-badge hero-badge-aqi">
                    <span className="hero-badge-label">AQI</span>
                    <strong className="hero-badge-value">{weather.aqiLabel}</strong>
                  </div>

                  <div className="hero-badge hero-badge-humidity">
                    <span className="hero-badge-label">Humidity</span>
                    <strong className="hero-badge-value">{weather.humidity}%</strong>
                  </div>
                </div>

                {/* 6 hour mini forecast row */}
                <div className="hero-ribbon">
                  {hourlyForecast.map((point) => (
                    <div key={point.label} className="ribbon-item">
                      <p className="ribbon-time">{point.label}</p>
                      <p className="ribbon-temp">{point.temperature}°</p>
                      <p className="ribbon-rain">
                        <span className="ribbon-rain-icon" aria-hidden="true">
                          💧
                        </span>
                        <span className="ribbon-rain-text">{point.rain}%</span>
                      </p>
                    </div>
                  ))}
                </div>

                {/* Error box if API fails */}
                {status.error ? <div className="status-error">{status.error}</div> : null}
              </section>
            </main>
          </div>
        </div>
      </div>
    </div>
  )
}

export default App