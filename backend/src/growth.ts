// Growth-rate and reproducibility analysis, computed in the backend so the
// dashboard can show doubling time and reproducibility live. This mirrors the
// device-side ADA-style analysis (device/validate.py): pick the exponential
// growth window, fit in log space, and measure how tightly replicate wells agree.

export interface ReadingRow {
  well: string
  confluence: number
  imageUrl: string | null
}

// Only the first hours after seeding are a clean exponential phase; after that
// confluence plateaus. We fit the rate on this window (the ADA "pick the time
// range" step). Confluence rises ~16% -> ~28% over the first 8h.
export const GROWTH_WINDOW_HOURS: [number, number] = [0, 8]

// The capture time is encoded in the image filename, e.g.
// "/images/A6-1_181024_1315.png" -> 2018-10-24 13:15. The stored DB timestamp
// is insertion time (the device replays the series in a loop), so we recover
// the real experiment clock from the filename instead. Returns hours-since-epoch.
export function captureHours(imageUrl: string): number | null {
  const m = imageUrl.match(/_(\d{2})(\d{2})(\d{2})_(\d{2})(\d{2})\.png$/)
  if (!m) return null
  const [, yy, mm, dd, hh, mi] = m
  return Date.UTC(2000 + +yy, +mm - 1, +dd, +hh, +mi) / 3_600_000
}

// Least-squares slope of y vs x.
function slope(xs: number[], ys: number[]): number {
  const n = xs.length
  const sx = xs.reduce((a, b) => a + b, 0)
  const sy = ys.reduce((a, b) => a + b, 0)
  const sxx = xs.reduce((a, b) => a + b * b, 0)
  const sxy = xs.reduce((a, x, i) => a + x * ys[i], 0)
  return (n * sxy - sx * sy) / (n * sxx - sx * sx)
}

// Confluence is deterministic per image, so collapse repeated cycles down to
// one value per image and return each well's series as {hours-from-start, %}.
function wellSeries(rows: ReadingRow[]) {
  const byImage = new Map<string, { hours: number; confluence: number }>()
  for (const r of rows) {
    if (!r.imageUrl) continue
    const h = captureHours(r.imageUrl)
    if (h === null) continue
    byImage.set(r.imageUrl, { hours: h, confluence: r.confluence })
  }
  const pts = [...byImage.values()].sort((a, b) => a.hours - b.hours)
  if (pts.length === 0) return null
  const t0 = pts[0].hours
  return pts.map((p) => ({ hours: p.hours - t0, confluence: p.confluence }))
}

export interface WellGrowth {
  well: string
  doublingFit: number | null      // fit through all points in the window
  doublingTwoPoint: number | null // gradient between the two window endpoints
  points: number
}

export function wellGrowth(
  well: string,
  rows: ReadingRow[],
  window: [number, number] = GROWTH_WINDOW_HOURS,
): WellGrowth {
  const out: WellGrowth = { well, doublingFit: null, doublingTwoPoint: null, points: 0 }
  const series = wellSeries(rows)
  if (!series) return out

  const [lo, hi] = window
  const phase = series.filter((p) => p.hours >= lo && p.hours <= hi && p.confluence > 0)
  out.points = phase.length
  if (phase.length >= 2) {
    // C(t) = C0 * exp(mu*t) => slope of ln(C) vs t is the growth rate mu,
    // and doubling time = ln(2) / mu.
    const k = slope(phase.map((p) => p.hours), phase.map((p) => Math.log(p.confluence)))
    out.doublingFit = k > 0 ? Math.LN2 / k : null

    const a = phase[0], b = phase[phase.length - 1]
    const k2 = (Math.log(b.confluence) - Math.log(a.confluence)) / (b.hours - a.hours)
    out.doublingTwoPoint = k2 > 0 ? Math.LN2 / k2 : null
  }
  return out
}

export interface Reproducibility {
  cvMean: number | null
  cvMax: number | null
  timepoints: number
}

// How tightly the replicate wells agree: at each matched capture time, take the
// coefficient of variation (SD/mean) of confluence across wells, then average.
export function reproducibility(rows: ReadingRow[]): Reproducibility {
  // Dedupe per image first (one value per well per timepoint), then group by time.
  const unique = new Map<string, { hours: number; confluence: number }>()
  for (const r of rows) {
    if (!r.imageUrl) continue
    const h = captureHours(r.imageUrl)
    if (h === null) continue
    unique.set(r.imageUrl, { hours: h, confluence: r.confluence })
  }
  const byTime = new Map<number, number[]>()
  for (const { hours, confluence } of unique.values()) {
    const arr = byTime.get(hours) ?? []
    arr.push(confluence)
    byTime.set(hours, arr)
  }
  const cvs: number[] = []
  for (const vals of byTime.values()) {
    if (vals.length < 2) continue
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1)
    if (mean > 0) cvs.push((100 * Math.sqrt(variance)) / mean)
  }
  if (cvs.length === 0) return { cvMean: null, cvMax: null, timepoints: 0 }
  return {
    cvMean: cvs.reduce((a, b) => a + b, 0) / cvs.length,
    cvMax: Math.max(...cvs),
    timepoints: cvs.length,
  }
}
