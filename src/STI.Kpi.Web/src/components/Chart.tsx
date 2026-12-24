import { useApp } from '../lib/app.tsx';

export type Bar = { label: string; value: number | null; target: number | null; tone: string };
const niceStep = (x: number) => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };

/** Monthly bars coloured by status, with the target as a dashed line. */
export function Chart({ bars, label, legend }: { bars: Bar[]; label: string; legend: React.ReactNode }) {
  const { fmt } = useApp();
  const all = bars.flatMap(b => [b.value, b.target]).filter((v): v is number => v != null);
  if (!all.length) return null;
  const top = Math.max(...all), lo = Math.min(0, ...all), step = niceStep((top - lo) / 3 || 1), hi = Math.ceil((top * 1.08) / step) * step || step, base = Math.floor(lo / step) * step;
  const W = 480, H = 170, l = 52, r = 10, t = 12, ih = H - t - 26, bw = (W - l - r) / Math.max(bars.length, 1);
  const y = (v: number) => t + ih - ((v - base) / (hi - base)) * ih, x = (i: number) => l + i * bw;
  const ticks: number[] = []; for (let g = base; g <= hi + 1e-9; g += step) ticks.push(Math.round(g * 1e6) / 1e6);
  const line = bars.map((b, i) => (b.target == null ? '' : `${i && bars[i - 1].target != null ? 'L' : 'M'}${bars.length === 1 ? x(i) : x(i) + bw / 2} ${y(b.target)}${bars.length === 1 ? `h${bw}` : ''}`)).join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
        {ticks.map(g => <g key={g}><line x1={l} x2={W - r} y1={y(g)} y2={y(g)} style={{ stroke: 'var(--line)' }} /><text x={l - 6} y={y(g) + 4} textAnchor="end" fontSize="11" style={{ fill: 'var(--ink-3)' }}>{fmt(g)}</text></g>)}
        {bars.map((b, i) => <g key={i}>
          {b.value != null && <rect x={x(i) + bw * 0.22} width={bw * 0.56} y={Math.min(y(b.value), y(0))} height={Math.abs(y(b.value) - y(0)) || 1} rx="3" style={{ fill: `var(--${b.tone}-dot)` }}><title>{`${b.label}: ${fmt(b.value)}`}</title></rect>}
          <text x={x(i) + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" style={{ fill: 'var(--ink-3)' }}>{b.label}</text>
        </g>)}
        <path d={line} style={{ fill: 'none', stroke: 'var(--cyan)' }} strokeWidth="2" strokeDasharray="5 4" />
      </svg>
      <div className="legend">{legend}</div>
    </div>
  );
}
