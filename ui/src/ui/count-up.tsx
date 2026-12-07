import { useEffect, useState } from 'react'

function formatPoint(value: number) {
  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0)

  useEffect(() => {
    const from = 0
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 700)
      const eased = 1 - (1 - t) ** 3
      setShown(from + (value - from) * eased)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])

  return <span className="tabular-nums">{formatPoint(shown)}</span>
}
