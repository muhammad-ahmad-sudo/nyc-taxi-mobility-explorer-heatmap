// =========================
// Temporal Demand Heatmap
// Dataset: preagg.csv
// Columns: Hour, DayOfWeek, Month, PULocationID, TotalTrips, AvgDistance, AvgFareTip
// =========================

// Put preagg.csv in the SAME folder as this file:
const DATA_PATH = "preagg.csv";
const ZONE_LOOKUP_PATH = "taxi_zone_lookup.csv";

// The screenshot uses Mon..Sun
// Your DayOfWeek is numeric (0..6). We map 0->Mon ... 6->Sun.
const DAYS_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NUM_TO_LABEL = new Map([
  [0, "Mon"],
  [1, "Tue"],
  [2, "Wed"],
  [3, "Thu"],
  [4, "Fri"],
  [5, "Sat"],
  [6, "Sun"],
]);

const fmtInt = d3.format(",");
const fmt1 = d3.format(".1f");
const fmt2 = d3.format(".2f");

// =========================
// SVG SETUP
// =========================
const container = d3.select("#chart");
const width = 960;
const height = 560;

const margin = { top: 10, right: 30, bottom: 160, left: 90 };
const innerW = width - margin.left - margin.right;
const innerH = height - margin.top - margin.bottom;

const svg = container.append("svg")
  .attr("viewBox", `0 0 ${width} ${height}`)
  .attr("role", "img")
  .attr("aria-label", "Temporal demand heatmap");

const defs = svg.append("defs");

// Glow for hover
const glow = defs.append("filter").attr("id", "glow");
glow.append("feGaussianBlur").attr("stdDeviation", "2.0").attr("result", "coloredBlur");
const feMerge = glow.append("feMerge");
feMerge.append("feMergeNode").attr("in", "coloredBlur");
feMerge.append("feMergeNode").attr("in", "SourceGraphic");

const g = svg.append("g")
  .attr("transform", `translate(${margin.left},${margin.top})`);

const tooltip = d3.select("#tooltip");

// =========================
// LOAD + AGGREGATE
// =========================
Promise.all([
  d3.csv(DATA_PATH, d => ({
    hour: +d.Hour,
    dayNum: +d.DayOfWeek,
    day: DAY_NUM_TO_LABEL.get(+d.DayOfWeek) ?? String(d.DayOfWeek),
    month: +d.Month,
    locationId: +d.PULocationID,
    totalTrips: +d.TotalTrips,
    avgDistance: +d.AvgDistance,
    avgFareTip: +d.AvgFareTip, // dataset combines Fare + Tip
  })),
  d3.csv(ZONE_LOOKUP_PATH, d => ({
    LocationID: +d.LocationID,
    display_name: d.display_name,  // "Zone (Borough)"
    zone: d.zone,
    borough: d.borough
  }))
]).then(([raw, lookupRows]) => {

  // Build map: LocationID -> "Zone (Borough)"
  const zoneMap = new Map(lookupRows.map(d => [d.LocationID, d.display_name]));
  const ZONE_LOOKUP_PATH = "taxi_zone_lookup.csv";

  // Keep only valid day/hour
  const data = raw.filter(d =>
    DAYS_ORDER.includes(d.day) &&
    Number.isFinite(d.hour) &&
    d.hour >= 0 && d.hour <= 23
  );

  const hours = d3.range(0, 24);

  // We want ONE cell per (day, hour), similar to screenshot.
  // We aggregate across ALL locations + months.
  //
  // - totalTrips: sum
  // - avgDistance: weighted by trips
  // - avgFareTip: weighted by trips
  // - location (for tooltip): pick top PULocationID by trips for that cell
  const byDayHour = d3.rollups(
    data,
    rows => {
      const trips = d3.sum(rows, r => r.totalTrips);

      const wAvg = (field) => {
        const num = d3.sum(rows, r => r.totalTrips * (r[field] || 0));
        return trips > 0 ? num / trips : 0;
      };

      // Find top location by trips in this cell
      const topLoc = d3.rollups(
        rows,
        rr => d3.sum(rr, r => r.totalTrips),
        r => r.locationId
      ).sort((a,b) => d3.descending(a[1], b[1]))[0];

      const topLocationId = topLoc ? topLoc[0] : null;

      return {
        day: rows[0].day,
        hour: rows[0].hour,
        value: trips,               // heat intensity
        totalTrips: trips,
        avgDistance: wAvg("avgDistance"),
        avgFare: wAvg("avgFareTip"), // dataset has Fare+Tip combined
        avgTip: null,                // not available in dataset
        location: topLocationId != null
  ? (zoneMap.get(topLocationId) ?? `PULocationID ${topLocationId}`)
  : "All Locations"
      };
    },
    d => d.day,
    d => d.hour
  );

  // Flatten to array
  const flat = [];
  for (const [day, hoursArr] of byDayHour) {
    for (const [hour, metrics] of hoursArr) flat.push(metrics);
  }

  // Ensure every day/hour exists (fill missing with zeros)
  const key = (day, hour) => `${day}__${hour}`;
  const map = new Map(flat.map(d => [key(d.day, d.hour), d]));
  const complete = [];
  for (const day of DAYS_ORDER) {
    for (const hour of hours) {
      complete.push(map.get(key(day, hour)) ?? ({
        day, hour,
        value: 0,
        totalTrips: 0,
        avgDistance: 0,
        avgFare: 0,
        avgTip: null,
        location: "All Locations"
      }));
    }
  }

  // =========================
  // SCALES
  // =========================
  const x = d3.scaleBand()
    .domain(hours)
    .range([0, innerW])
    .paddingInner(0.06)
    .paddingOuter(0.02);

  const y = d3.scaleBand()
    .domain(DAYS_ORDER)
    .range([0, innerH])
    .paddingInner(0.10)
    .paddingOuter(0.02);

  const vExtent = d3.extent(complete, d => d.value);
  const vMin = vExtent[0] ?? 0;
  const vMax = vExtent[1] ?? 1;

  // Similar blue gradient to screenshot
  const color = d3.scaleSequential()
    .domain([vMin, vMax])
    .interpolator(d3.interpolateBlues);

  // =========================
  // AXES
  // =========================
  const xAxis = d3.axisBottom(x)
    .tickValues(hours.filter(h => [0,1,2,4,6,8,10,12,14,16,18,19,20,21,23].includes(h)))
    .tickFormat(d => d);

  const yAxis = d3.axisLeft(y);

  g.append("g")
    .attr("class", "axis y-axis")
    .call(yAxis);

  g.append("g")
    .attr("class", "axis x-axis")
    .attr("transform", `translate(0,${innerH})`)
    .call(xAxis);

  // =========================
  // HEATMAP
  // =========================
  const grid = g.append("g");

  const cellW = x.bandwidth();
  const cellH = y.bandwidth();

  const cells = grid.selectAll("rect.cell")
    .data(complete, d => `${d.day}-${d.hour}`)
    .join("rect")
      .attr("class", "cell")
      .attr("x", d => x(d.hour))
      .attr("y", d => y(d.day))
      .attr("width", cellW)
      .attr("height", cellH)
      .attr("rx", 2).attr("ry", 2)
      .attr("fill", () => color(vMin))
      .attr("opacity", 0)
      .attr("transform", d => {
        const cx = (x(d.hour) ?? 0) + cellW/2;
        const cy = (y(d.day) ?? 0) + cellH/2;
        return `translate(${cx},${cy}) scale(0.92) translate(${-cx},${-cy})`;
      });

  // Load-in animation
  cells.transition()
    .duration(900)
    .delay((_, i) => i * 6)
    .ease(d3.easeCubicOut)
    .attr("opacity", 1)
    .attr("fill", d => color(d.value))
    .attr("transform", "translate(0,0)");

  // White grid overlay like screenshot
  grid.selectAll("rect.gridline")
    .data(complete, d => `${d.day}-${d.hour}-grid`)
    .join("rect")
      .attr("class", "gridline")
      .attr("x", d => x(d.hour))
      .attr("y", d => y(d.day))
      .attr("width", cellW)
      .attr("height", cellH)
      .attr("fill", "none")
      .attr("stroke", "rgba(255,255,255,0.7)")
      .attr("stroke-width", 1);

  // X label
  g.append("text")
    .attr("class", "x-label")
    .attr("x", innerW / 2)
    .attr("y", innerH + 60)
    .attr("text-anchor", "middle")
    .text("Hour");

  // =========================
  // LEGEND (low -> high)
  // =========================
  const legendW = 420;
  const legendH = 18;

  const legendG = g.append("g")
    .attr("transform", `translate(${(innerW - legendW)/2}, ${innerH + 95})`);

  const gradId = "legendGradient";
  const grad = defs.append("linearGradient")
    .attr("id", gradId)
    .attr("x1", "0%").attr("x2", "100%")
    .attr("y1", "0%").attr("y2", "0%");

  const stops = d3.range(0, 1.00001, 0.1);
  grad.selectAll("stop")
    .data(stops)
    .join("stop")
      .attr("offset", d => `${d * 100}%`)
      .attr("stop-color", d => d3.interpolateBlues(d * 0.95 + 0.05));

  legendG.append("rect")
    .attr("class", "legend-bar")
    .attr("x", 0).attr("y", 0)
    .attr("width", legendW).attr("height", legendH)
    .attr("fill", `url(#${gradId})`)
    .attr("opacity", 0.95);

  legendG.append("text")
    .attr("class", "legend-text")
    .attr("x", 0)
    .attr("y", legendH + 28)
    .attr("text-anchor", "start")
    .text("low demand");

  legendG.append("text")
    .attr("class", "legend-text")
    .attr("x", legendW)
    .attr("y", legendH + 28)
    .attr("text-anchor", "end")
    .text("high demand");

  // =========================
  // TOOLTIP + HOVER
  // =========================
  function escapeHtml(str){
    return String(str)
      .replaceAll("&","&amp;")
      .replaceAll("<","&lt;")
      .replaceAll(">","&gt;")
      .replaceAll('"',"&quot;")
      .replaceAll("'","&#039;");
  }

  function tooltipHTML(d){
    const dayHour = `${d.day} • ${String(d.hour).padStart(2,"0")}:00`;
    const avgTipText = (d.avgTip == null) ? "N/A" : fmt2(d.avgTip);

    return `
      <div class="tt-title">
        <div>${escapeHtml(d.location)}</div>
        <div class="pill">${escapeHtml(dayHour)}</div>
      </div>
      <div class="row"><span>Total Trips</span><span><b>${fmtInt(d.totalTrips || 0)}</b></span></div>
      <div class="row"><span>Avg Distance</span><span><b>${fmt2(d.avgDistance || 0)}</b></span></div>
      <div class="row"><span>Avg Fare</span><span><b>${fmt2(d.avgFare || 0)}</b></span></div>
      <div class="row"><span>Avg Tip</span><span><b>${avgTipText}</b></span></div>
    `;
  }

  function moveTooltip(event){
    const pad = 14;
    const tt = tooltip.node();
    const w = tt.offsetWidth;
    const h = tt.offsetHeight;

    let xPos = event.pageX + pad;
    let yPos = event.pageY + pad;

    if (xPos + w > window.innerWidth - 10) xPos = event.pageX - w - pad;
    if (yPos + h > window.innerHeight - 10) yPos = event.pageY - h - pad;

    tooltip.style("left", xPos + "px").style("top", yPos + "px");
  }

  cells
    .on("mouseenter", function(event, d){
      d3.select(this).classed("hovered", true).raise();

      // Hover pulse
      d3.select(this)
        .transition()
        .duration(140)
        .ease(d3.easeCubicOut)
        .attr("transform", () => {
          const cx = (x(d.hour) ?? 0) + cellW/2;
          const cy = (y(d.day) ?? 0) + cellH/2;
          return `translate(${cx},${cy}) scale(1.06) translate(${-cx},${-cy})`;
        });

      tooltip
        .html(tooltipHTML(d))
        .style("opacity", 1)
        .style("transform", "translateY(0px)");

      moveTooltip(event);
    })
    .on("mousemove", (event) => moveTooltip(event))
    .on("mouseleave", function(){
      d3.select(this).classed("hovered", false);

      d3.select(this)
        .transition()
        .duration(180)
        .ease(d3.easeCubicOut)
        .attr("transform", "translate(0,0)");

      tooltip
        .style("opacity", 0)
        .style("transform", "translateY(6px)");
    });

}).catch(err => {
  console.error("Failed to load dataset(s):", err);
  container.append("div")
    .style("color", "crimson")
    .style("text-align", "center")
    .style("margin-top", "12px")
    .text("Error: Could not load dataset. Check DATA_PATH and file location.");
});
