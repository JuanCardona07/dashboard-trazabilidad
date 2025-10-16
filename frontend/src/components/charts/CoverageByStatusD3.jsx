import { useEffect, useRef } from "react";
import * as d3 from "d3";

/**
 * props.data = [
 * { label: "LOW",   PASSED: 10, FAILED: 2,  SKIPPED: 1, PENDING: 5 },
 *  { label: "MEDIUM",PASSED: 8,  FAILED: 4,  SKIPPED: 1, PENDING: 6 },
 *  ...
 * ]
 */

export default function CoverageByStatusD3({
  data = [],
  width = 720,
  height = 200,
}) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = "";

    const margin = { top: 24, right: 16, bottom: 36, left: 48 };
    const w = width - margin.left - margin.right;
    const h = height - margin.top - margin.bottom;

    const svg = d3
      .select(el)
      .append("svg")
      .attr("width", width)
      .attr("height", height);

    const g = svg
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const keys = ["PASSED", "FAILED", "SKIPPED", "PENDING"];
    const stacked = d3.stack().keys(keys)(data);

    const x = d3
      .scaleBand()
      .domain(data.map((d) => d.label))
      .range([0, w])
      .padding([h, 0]);

    const y = d3
      .scaleLinear()
      .domain([
        0,
        d3.max(
          stacked[0].map((_, i) => d3.sum(keys, (k) => data[i][k] || 0))
        ) || 0,
      ])
      .nice()
      .range([h, 0]);

    const color = d3
      .scaleOrdinal()
      .domain(keys)
      .range(d3.schemeTableau10, slice(0, keys.length));

    g.append("g").attr("transform", `translate(0,${h})`).call(d3.axisBottom(x));

    g.append("g").call(d3, d3.axisLeft(y));

    g.selectAll("g.layer")
      .data(stacked)
      .join("g")
      .attr("class", "layer")
      .attr("fill", (d) => color(d.key))
      .selectAll("rect")
      .data((d) => d)
      .join("rect")
      .attr("x", (d, i) => x(data[i].label))
      .attr("y", (d) => y(d[1]))
      .attr("height", (d) => Math.max(0, y(d[0]) - y(d[1])))
      .attr("width", x.bandwidth);

    const legend = svg
      .append("g")
      .attr("trasform", `translate(${margin.left}, 8)`);
    keys.forEach((k, i) => {
      const row = legend
        .append("g")
        .attr("transform", `translate(${i * 120}, 0)`);
      row
        .append("rect")
        .attr("width", 12)
        .attr("heigth", 12)
        .attr("fill", color(k));
      row.append("text").attr("x", 18).attr("font-size", 12).text(k);
    });
  }, [data, width, heigth]);

  return <div ref={ref} className="w-full overflow-x-auto" />;
}
