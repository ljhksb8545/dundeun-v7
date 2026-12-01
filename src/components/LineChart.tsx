// 선 그래프(uPlot). 원금 지킴이 추이·ETF 가격에 쓴다. 테마 색을 읽어 그린다.
import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#0F5C4D";
}

export interface LineChartProps {
  xs: number[];               // 초 단위 시각(유닉스)
  ys: number[];
  height?: number;
  color?: "brand" | "warn";
  label: string;              // 읽어 주기용 설명
  format?: (v: number) => string;
}

export default function LineChart({ xs, ys, height = 160, color = "brand", label, format }: LineChartProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || xs.length < 2) return;
    const stroke = cssVar(color === "warn" ? "--warn" : "--brand");
    const sub = cssVar("--sub");
    const grid = cssVar("--line");
    const opts: uPlot.Options = {
      width: el.clientWidth || 300,
      height,
      legend: { show: false },
      cursor: { drag: { x: false, y: false } },
      scales: { x: { time: true } },
      axes: [
        { stroke: sub, grid: { stroke: grid, width: 1 }, ticks: { show: false }, font: "12px sans-serif" },
        { stroke: sub, grid: { stroke: grid, width: 1 }, ticks: { show: false }, size: 56, font: "12px sans-serif", values: (_u, vals) => vals.map((v) => (format ? format(v) : String(v))) },
      ],
      series: [{}, { stroke, width: 2, fill: `${stroke}22`, points: { show: false } }],
    };
    const plot = new uPlot(opts, [xs, ys], el);
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height }));
    ro.observe(el);
    return () => { ro.disconnect(); plot.destroy(); };
  }, [xs, ys, height, color, format]);
  if (xs.length < 2) return <p className="small muted">그래프를 그릴 자료가 아직 부족해요.</p>;
  return <div ref={box} role="img" aria-label={label} style={{ width: "100%" }} />;
}
