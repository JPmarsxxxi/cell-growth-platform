import { useState, useEffect } from "react"
import { LineChart, Line, YAxis, Tooltip, ResponsiveContainer } from "recharts"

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

const BACKEND = "http://localhost:3000"
const PASSAGE_THRESHOLD = 34

export default function App() {
  const [readings, setReadings] = useState<Reading[]>([])

  useEffect(() => {
    const fetchReadings = async () => {
      const res = await fetch(`${BACKEND}/graphql`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `{
            readings { id timestamp well confluence temperature co2 ph imageUrl }
          }`,
        }),
      })
      const json = await res.json()
      setReadings(json.data.readings as Reading[])
    }
    fetchReadings()
    const interval = setInterval(fetchReadings, 2000)
    return () => clearInterval(interval)
  }, [])

  const wells = [...new Set(readings.map((r) => r.well))].sort()

  return (
    <div style={{ padding: 24 }}>
      <header style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
        <h1 style={{ margin: 0 }}>Cell Culture Monitor</h1>
        <span style={{ color: "#8a90a2" }}>
          {wells.length} wells · {readings.length} readings
        </span>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: 16,
          marginTop: 20,
        }}
      >
        {wells.map((well) => {
          const series = readings
            .filter((r) => r.well === well)
            .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
          const latest = series[series.length - 1]
          const chartData = series.map((r, i) => ({ i, confluence: r.confluence }))
          const passage = latest.confluence >= PASSAGE_THRESHOLD

          return (
            <div
              key={well}
              style={{
                background: "#1a1d27",
                border: `1px solid ${passage ? "#f0883e" : "#262a36"}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 18 }}>{well}</strong>
                {passage && (
                  <span
                    style={{
                      background: "#f0883e",
                      color: "#1a1d27",
                      fontWeight: 700,
                      fontSize: 12,
                      padding: "3px 8px",
                      borderRadius: 6,
                    }}
                  >
                    PASSAGE DUE
                  </span>
                )}
              </div>

              {latest.imageUrl && (
                <img
                  src={`${BACKEND}${latest.imageUrl}`}
                  alt={`${well} cells`}
                  style={{ width: "100%", borderRadius: 8, marginTop: 12, display: "block" }}
                />
              )}

              <div style={{ fontSize: 32, fontWeight: 700, marginTop: 12 }}>
                {latest.confluence}%
                <span style={{ fontSize: 13, fontWeight: 400, color: "#8a90a2", marginLeft: 6 }}>
                  confluence
                </span>
              </div>

              <div style={{ height: 80, marginTop: 8 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <YAxis domain={[0, 100]} hide />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="confluence"
                      stroke="#4f9dff"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div style={{ display: "flex", gap: 14, marginTop: 8, fontSize: 13, color: "#b9bed0" }}>
                <span>Temp {latest.temperature}&deg;C</span>
                <span>CO2 {latest.co2}%</span>
                <span>pH {latest.ph}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
