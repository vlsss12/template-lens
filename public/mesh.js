// A projected wire surface with a cross-section through the selected point.
export function draw(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    scale = Math.min(2, devicePixelRatio || 1)
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d')
  ctx.scale((w * scale) / 660, (h * scale) / 220)
  function line(points, c, width = 1) {
    ctx.strokeStyle = c
    ctx.lineWidth = width
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.stroke()
  }
  for (let x = 0; x < 670; x += 22)
    for (let y = 6; y < 217; y += 22) {
      ctx.fillStyle = '#c8c8cb'
      ctx.fillRect(x, y, 1.25, 1.25)
    }
  const f = (u, v) => {
    const x = u * 678 + v * 80 - 36
    const peak = (center, width) => Math.exp(-(((u - center) / width) ** 2))
    const z =
      peak(0.55 + 0.16 * v, 0.158) * 106 * (1 - 0.23 * v) +
      peak(0.21 - 0.05 * v, 0.12) * 39 +
      peak(0.95, 0.15) * 65
    return [x, 142 + v * 67 - z + 12 * Math.sin(u * 16 - 4 * v)]
  }
  ctx.setLineDash([3, 5])
  for (const x of [132, 352, 572])
    line(
      [
        [x, 12],
        [x, 212],
      ],
      '#d8d6d5',
    )
  line(
    [
      [5, 94],
      [645, 94],
    ],
    '#d8d6d5',
  )
  ctx.setLineDash([])
  const grid = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n))
  for (let i = 0; i <= 46; i++) {
    const v = i / 46
    const pts = grid(155, (u) => f(u, v))
    const area = [...pts, ...grid(155, (u) => f(1 - u, v + 0.022))]
    ctx.fillStyle = 'rgba(255,112,25,' + (0.09 + 0.1 * (1 - v)) + ')'
    ctx.beginPath()
    area.forEach((p) => ctx.lineTo(...p))
    ctx.fill()
    line(pts, 'rgba(253,85,9,' + (0.92 - v * 0.45) + ')', 0.87)
  }
  for (let i = 0; i <= 112; i++)
    line(
      grid(50, (v) => f(i / 112, v)),
      '#fe741b76',
      0.65,
    )
  const cross = (x, y) => {
    line(
      [
        [x - 4, y],
        [x + 4, y],
      ],
      '#81786f',
      0.8,
    )
    line(
      [
        [x, y - 4],
        [x, y + 4],
      ],
      '#81786f',
      0.8,
    )
  }
  cross(132, 28)
  cross(572, 28)
  cross(132, 204)
  cross(572, 204)
  const dot = (u, v, r) => {
    const [x, y] = f(u, v)
    ctx.setLineDash([3, 3])
    line(
      [
        [x, y],
        [x, 210],
      ],
      '#f06114a8',
      1,
    )
    ctx.setLineDash([])
    for (const [size, fill] of [
      [r + 6, '#ff611732'],
      [r + 2, '#ffffff'],
      [r, '#f74e00'],
    ]) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.arc(x, y, size, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  dot(0.24, 0.61, 3.5)
  dot(0.571, 0.13, 5)
  dot(0.77, 0.46, 3.5)
}
