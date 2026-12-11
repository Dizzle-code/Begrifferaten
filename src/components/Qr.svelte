<script lang="ts">
  import qrcode from 'qrcode-generator'
  let { text, size = 180 }: { text: string; size?: number } = $props()
  const qr = $derived.by(() => {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    const n = q.getModuleCount()
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { n, d }
  })
</script>

<svg viewBox="-2 -2 {qr.n + 4} {qr.n + 4}" width={size} height={size} role="img" aria-label="QR-Code mit Einladungslink" shape-rendering="crispEdges">
  <rect x="-2" y="-2" width={qr.n + 4} height={qr.n + 4} fill="#fff" rx="2" />
  <path d={qr.d} fill="#0d0f1f" />
</svg>
