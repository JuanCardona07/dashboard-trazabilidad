import * as d3 from "d3";
import { useEffect, useRef } from "react";

/**
 * props:
 * data:
 *  - Opción A: [{ label: "PASSED", value: 12}, {label: "FAILED", value: 3}, ...]
 *  - Opción B: [{ status: "PASSED", value: 12}, {status: "FAILED", value: 3}, ...]
 * size: number (px)
 * innerRatio: number (0..1)
 * onSliceClick?: (status: string) => void
 * title?: string
 */
export default function CoverageDonutD3({
  data = [],
  size = 220,
  innerRatio = 0.6,
  onSliceClick,
  title,
}) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    d3.select(el).selectAll("*").remove();

    const total = data.reduce((a, b) => a + (b.value || 0), 0);
    const w = size;
    const h = size;
    const r = Math.min(w, h) / 2;
    const innerR = r * innerRatio;

    const svg = d3
      .select(el)
      .append("svg")
      .attr("width", w)
      .attr("height", h)
      .attr("role", "img")
      .attr("aria-label", "Cobertura por estado");

    const g = svg
      .append("g")
      .attr("transform", `translate(${w / 2}, ${h / 2})`);

    const pie = d3
      .pie()
      .sort(null)
      .value((d) => d.value || 0);

    const arc = d3.arc().innerRadius(innerR).outerRadius(r);

    const getLabel = (d) => d.label ?? d.status ?? "";

    const color = d3
      .scaleOrdinal()
      .domain(data.map((d) => getLabel(d)))
      .range(d3.schemeTableau10);

    const arcs = g
      .selectAll("path")
      .data(pie(data))
      .enter()
      .append("path")
      .attr("d", arc)
      .attr("fill", (d) => color(getLabel(d.data)))
      .attr("stroke", "white")
      .attr("stroke-width", 1)
      .style("cursor", onSliceClick ? "pointer" : "default")
      .attr("tabindex", onSliceClick ? 0 : null)
      .attr("role", onSliceClick ? "button" : null)
      .attr("aria-label", (d) => `${getLabel(d.data)}: ${d.data.value}`)
      .on("click", (_, d) => {
        const status = d.data.status ?? d.data.label;
        if (typeof onSliceClick === "function") onSliceClick(status);
      })
      .on("keydown", (event, d) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          const status = d.data.status ?? d.data.label;
          if (typeof onSliceClick === "function") onSliceClick(status);
        }
      });

    arcs
      .append("title")
      .text(
        (d) =>
          `${getLabel(d.data)}: ${d.data.value} (${
            total ? Math.round((d.data.value / total) * 100) : 0
          }%)`
      );

    const main = title ?? (total ? `${total} pruebas` : "Sin datos");

    g.append("text")
      .attr("text-anchor", "middle")
      .attr("dy", "-0.2em")
      .attr("font-size", 16)
      .attr("font-weight", 600)
      .text(main);

    if (total) {
      const passed =
        data.find((x) => getLabel(x) === "PASSED")?.value || 0;
      const pct = Math.round((passed / total) * 100);
      g.append("text")
        .attr("text-anchor", "middle")
        .attr("dy", "1.2em")
        .attr("font-size", 12)
        .attr("fill", "#555")
        .text(`${pct}% PASSED`);
    }
  }, [data, size, innerRatio, onSliceClick, title]);

  return <div ref={ref} className="inline-block" />;
}
