import { useState, useEffect } from "react"
import { AreaChart, Area, YAxis, Tooltip, ResponsiveContainer } from "recharts"

interface Reading {
  id: number
  timestamp: string
  well: string
  confluence: number
  temperature: number
  co2: number
  ph: number
  imageUrl: string | null
}

interface WellGrowth {
  well: string
  doublingFit: number | null
  doublingTwoPoint: number | null
  points: number
}

interface GrowthStats {
  wells: WellGrowth[]
  reproCvMean: number | null
  reproCvMax: number | null
  reproTimepoints: number
  windowStart: number
  windowEnd: number
}

const BACKEND = import.meta.env.VITE_BACKEND_URL ?? "http://localhost:3000"
const PASSAGE_THRESHOLD = 34

// Nominal operating ranges; readings outside these are flagged amber.
const NOMINAL = {
  temperature: [36.5, 37.5],
  co2: [4.7, 5.3],
  ph: [7.35, 7.45],
} as const

const outOfRange = (value: number, [lo, hi]: readonly [number, number]) =>
  value < lo || value > hi

function CellMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" opacity="0.9" />
      <circle cx="12" cy="12" r="3" fill="currentColor" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  )
}

// Loading / error / empty views for the data surface, so the dashboard never
// shows a blank screen (or crashes) before readings arrive or if the API is down.
function StateView({ variant }: { variant: "loading" | "error" | "empty" }) {
  const copy = {
    loading: {
      title: "Connecting to the device",
      sub: "Waiting for the first readings to arrive.",
    },
    error: {
      title: "Can't reach the backend",
      sub: `No response from ${BACKEND}. Start the API and the dashboard will reconnect on its own.`,
    },
    empty: {
      title: "No readings yet",
      sub: "The device hasn't streamed any wells. Start it and they'll show up here.",
    },
  }[variant]
  return (
    <div className={`state state--${variant}`} role="status">
      {variant === "loading" ? <span className="state-spinner" /> : <CellMark />}
      <div className="state-title">{copy.title}</div>
      <div className="state-sub">{copy.sub}</div>
    </div>
  )
}

export default function App() {
  const [readings, setReadings] = useState<Reading[]>([])
  const [growth, setGrowth] = useState<GrowthStats | null>(null)
  // Growth-fit window the user can edit (the analyst specifies the time range to fit).
  const [winStart, setWinStart] = useState(0)
  const [winEnd, setWinEnd] = useState(8)
  // Which method to show: "fit" (fit the window) or "measure" (two-point gradient).
  const [method, setMethod] = useState<"fit" | "measure">("fit")
  const [theme, setTheme] = useState<"dark" | "light">("dark")
  // Connection state for the data surface (drives loading / error / empty views).
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  // Chart colors read from the CSS design tokens so the sparkline follows the
  // active theme instead of hardcoding hex (SVG attributes can't use var()).
  const [chart, setChart] = useState({
    accent: "#2dd4a7",
    surface: "#1a1f2b",
    border: "#2d3647",
    text: "#e9ebf2",
  })

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme)
    const s = getComputedStyle(document.documentElement)
    setChart({
      accent: s.getPropertyValue("--accent").trim(),
      surface: s.getPropertyValue("--surface-2").trim(),
      border: s.getPropertyValue("--border-2").trim(),
      text: s.getPropertyValue("--text").trim(),
    })
  }, [theme])

  useEffect(() => {
    let cancelled = false
    const fetchReadings = async () => {
      try {
        const res = await fetch(`${BACKEND}/graphql`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: `{
              readings(limit: 240) { id timestamp well confluence temperature co2 ph imageUrl }
              growthStats(windowStart: ${winStart}, windowEnd: ${winEnd}) {
                reproCvMean reproCvMax reproTimepoints windowStart windowEnd
                wells { well doublingFit doublingTwoPoint points }
              }
            }`,
          }),
        })
        if (!res.ok) throw new Error(`Backend responded ${res.status}`)
        const json = await res.json()
        if (json.errors?.length) throw new Error(json.errors[0].message)
        if (cancelled) return
        setReadings(json.data.readings as Reading[])
        setGrowth(json.data.growthStats as GrowthStats)
        setStatus("ready")
      } catch {
        // Keep the last good data on screen if we have it; only show the error
        // view when we've never loaded. The next poll retries automatically.
        if (!cancelled) setStatus((s) => (s === "ready" ? "ready" : "error"))
      }
    }
    fetchReadings()
    const interval = setInterval(fetchReadings, 2000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [winStart, winEnd])

  const wells = [...new Set(readings.map((r) => r.well))].sort()
  const doublingFor = (well: string) => {
    const w = growth?.wells.find((x) => x.well === well)
    return (method === "fit" ? w?.doublingFit : w?.doublingTwoPoint) ?? null
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <span className="meta num">{wells.length} wells monitored</span>
        </div>
        <div className="topbar-center">
          <div className="brand-mark">
            <CellMark />
          </div>
          <span className="brand-name">Cell Culture Monitor</span>
        </div>
        <div className="topbar-right">
          <button
            className="icon-btn"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label="Toggle theme"
            title={theme === "dark" ? "Switch to light" : "Switch to dark"}
          >
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </button>
          <span className="live">
            <span className="dot" />
            Live
          </span>
        </div>
      </header>

      <main className="content">
        {status === "loading" && <StateView variant="loading" />}
        {status === "error" && <StateView variant="error" />}
        {status === "ready" && wells.length === 0 && <StateView variant="empty" />}
        {status === "ready" && wells.length > 0 && (
          <>
        {growth && (
          <section className="panel">
            <div className="panel-head">
              <span className="eyebrow">Growth analysis</span>
            </div>
            <div className="panel-body">
              <div className="stat-block">
                <div className="stat-label">Reproducibility · inter-well CV</div>
                <div className="stat-value num">
                  {growth.reproCvMean != null ? growth.reproCvMean.toFixed(1) : "—"}
                  <span className="stat-unit">% mean</span>
                </div>
              </div>

              <div className="divider-v" />

              <div className="control-block">
                <div className="control-row">
                  <div className="segmented">
                    <button
                      className={method === "fit" ? "active" : ""}
                      onClick={() => setMethod("fit")}
                    >
                      Fit
                    </button>
                    <button
                      className={method === "measure" ? "active" : ""}
                      onClick={() => setMethod("measure")}
                    >
                      Measure (2-point)
                    </button>
                  </div>
                  <div className="field">
                    <span>Growth window</span>
                    <input
                      type="number"
                      value={winStart}
                      min={0}
                      onChange={(e) => setWinStart(Number(e.target.value))}
                    />
                    <span>–</span>
                    <input
                      type="number"
                      value={winEnd}
                      min={0}
                      onChange={(e) => setWinEnd(Number(e.target.value))}
                    />
                    <span>h</span>
                  </div>
                </div>

                <div className="chips">
                  {growth.wells.map((w) => {
                    const td = method === "fit" ? w.doublingFit : w.doublingTwoPoint
                    return (
                      <span key={w.well} className="chip">
                        <b>{w.well}</b>
                        <span>{td != null ? `${td.toFixed(1)} h` : "n/a"}</span>
                      </span>
                    )
                  })}
                </div>
              </div>
            </div>
          </section>
        )}

        <div className="grid">
          {wells.map((well) => {
            const series = readings
              .filter((r) => r.well === well)
              .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
            const latest = series[series.length - 1]
            if (!latest) return null
            // Chart only the most recent points so the curve stays readable.
            const chartData = series.slice(-40).map((r, i) => ({ i, confluence: r.confluence }))
            const passage = latest.confluence >= PASSAGE_THRESHOLD
            const td = doublingFor(well)

            return (
              <article key={well} className={`card${passage ? " card--alert" : ""}`}>
                <div className="media">
                  {latest.imageUrl && (
                    <img src={`${BACKEND}${latest.imageUrl}`} alt={`${well} cells`} />
                  )}
                  <span className="well-chip">{well}</span>
                  {passage && (
                    <span className="badge">
                      <span className="bdot" />
                      Passage due
                    </span>
                  )}
                </div>

                <div className="card-body">
                  <div className="metric">
                    <span className="metric-value">
                      {latest.confluence.toFixed(1)}
                      <span className="metric-pct">%</span>
                    </span>
                    <span className="metric-label">confluence</span>
                  </div>

                  <div className="spark">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                        <defs>
                          <linearGradient id="confFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chart.accent} stopOpacity={0.35} />
                            <stop offset="100%" stopColor={chart.accent} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <YAxis domain={[0, 100]} hide />
                        <Tooltip
                          contentStyle={{
                            background: chart.surface,
                            border: `1px solid ${chart.border}`,
                            borderRadius: 8,
                            fontSize: 12,
                            color: chart.text,
                          }}
                          labelFormatter={() => ""}
                          formatter={(v: number) => [`${v}%`, "confluence"]}
                        />
                        <Area
                          type="monotone"
                          dataKey="confluence"
                          stroke={chart.accent}
                          strokeWidth={2}
                          fill="url(#confFill)"
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="sensors">
                    <div className="sensor">
                      <span className={`sensor-val num${outOfRange(latest.temperature, NOMINAL.temperature) ? " warn" : ""}`}>
                        {latest.temperature.toFixed(1)}°
                      </span>
                      <span className="sensor-key">Temp</span>
                    </div>
                    <div className="sensor">
                      <span className={`sensor-val num${outOfRange(latest.co2, NOMINAL.co2) ? " warn" : ""}`}>
                        {latest.co2.toFixed(1)}%
                      </span>
                      <span className="sensor-key">CO₂</span>
                    </div>
                    <div className="sensor">
                      <span className={`sensor-val num${outOfRange(latest.ph, NOMINAL.ph) ? " warn" : ""}`}>
                        {latest.ph.toFixed(2)}
                      </span>
                      <span className="sensor-key">pH</span>
                    </div>
                    <div className="sensor">
                      <span className="sensor-val num">{td != null ? `${td.toFixed(1)}h` : "—"}</span>
                      <span className="sensor-key">Doubling</span>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
          </>
        )}
      </main>
    </>
  )
}
