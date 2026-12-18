// Row Crop Intelligence Dashboard page script.
//
// Draws every view of the intelligence page from the JSON bundle the build
// writes into <script id="data">. Nothing here invents data: the canopy series,
// the monthly weather and the growing degree days all come from the bundle, so
// the page looks the same every time it is opened. The upper banner comments
// name the parts: data, state, views, series, detail, method, interpretation.

(function () {
  "use strict";

  // ─────────────────────────────────────────────────────────── data

  var BUNDLE = JSON.parse(document.getElementById("data").textContent);
  var META = BUNDLE.meta;
  var BANDS = BUNDLE.bands;
  var IND = BUNDLE.indicators;
  var CONS = BUNDLE.conservation;
  var CROPS = BUNDLE.crops;
  var SERIES = BUNDLE.series || {};
  var WX = BUNDLE.weather || { years: [], fields: {} };
  var GJ = BUNDLE.geojson || { features: [] };
  var SUST = BUNDLE.sustainability || [];
  var QUERIES = BUNDLE.queries || [];
  var STATES = BUNDLE.stateOutlines || {};

  var BAND_COLORS = {};
  BANDS.forEach(function (b) { BAND_COLORS[b.name] = b.color; });
  var BAND_ORDER = BANDS.map(function (b) { return b.name; }).slice().reverse();
  var CROP_COLORS = {};
  CROPS.forEach(function (c) { CROP_COLORS[c.name] = c.color; });
  var IND_COLOR = {
    aws: "#2196F3", om: "#4CAF50", ph: "#8BC34A", drain: "#03A9F4",
    heat: "#FF9800", precip: "#0D47A1", rot: "#7B1FA2", slope: "#607D8B",
  };

  function hexA(hex, a) {
    var h = String(hex || "#94a3b8").replace("#", "");
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }
  function mean(arr) {
    var vals = arr.filter(function (v) { return v !== null && v !== undefined && v === v; });
    if (!vals.length) { return null; }
    return vals.reduce(function (s, v) { return s + v; }, 0) / vals.length;
  }
  function round(v, d) { return v === null || v === undefined ? "—" : Number(v).toFixed(d); }
  function signedPct(v, d) {
    if (v === null || v === undefined) { return "no peer data"; }
    var near = Math.abs(v) < Math.pow(10, -d) / 2;
    return (v >= 0 ? "+" : "") + (near ? (0).toFixed(d) : v.toFixed(d)) + "%";
  }
  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Normalised fields, keyed by "grower/field".
  var FIELDS = BUNDLE.fields.map(function (r) {
    return {
      key: r.key, id: r.id, label: r.label, gr: r.grower, st: r.state, co: r.county,
      ac: r.acres, cr: r.crop || "—", lat: r.lat, lon: r.lon,
      sc: r.base, bd: r.baseBand, pts: r.pts, cons: r.cons, ndvi: r.ndvi,
      rot: r.rot, soil: r.soil, alerts: r.alerts,
      aws: r.raw.aws, om: r.raw.om, ph: r.raw.ph, dr: r.raw.drain,
      ht: r.raw.heat, pr: r.raw.precip, rt: r.raw.run, sl: r.raw.slope,
      nd: r.ndvi.peak, ndR: r.ndvi.rel, ndV: r.ndvi.cv, cp: r.cons.total,
    };
  });
  var BY_KEY = {};
  FIELDS.forEach(function (f) { BY_KEY[f.key] = f; });

  // Field outlines by key.
  var GEO = {};
  function ringsOf(geom) {
    if (!geom) { return []; }
    if (geom.type === "Polygon") { return [geom.coordinates]; }
    if (geom.type === "MultiPolygon") { return geom.coordinates; }
    return [];
  }
  GJ.features.forEach(function (ft) {
    var polys = ringsOf(ft.geometry);
    var outer = polys.length && polys[0].length ? polys[0][0] : [];
    GEO[ft.properties.key] = { outer: outer };
  });

  var YEARS = META.rotationYears || [];
  var ROT_YEARS = YEARS.map(function (y) { return y.year; });
  var ROT_KINDS = YEARS.map(function (y) { return y.kind; });

  // ─────────────────────────────────────────────────────────── state

  var state = { grower: "all", band: "all", crop: "all", query: null, selected: null, focus: null };

  function getFiltered() {
    var qkeys = null;
    if (state.query) {
      var q = QUERIES.filter(function (x) { return x.id === state.query; })[0];
      qkeys = q ? q.keys : null;
    }
    return FIELDS.filter(function (f) {
      if (state.grower !== "all" && f.gr !== state.grower) { return false; }
      if (state.band !== "all" && f.bd !== state.band) { return false; }
      if (state.crop !== "all" && f.cr !== state.crop) { return false; }
      if (qkeys && qkeys.indexOf(f.key) === -1) { return false; }
      return true;
    });
  }

  function defaultSelected() {
    var s = FIELDS.slice().sort(function (a, b) { return a.sc - b.sc; });
    return s.length ? s[0].key : null;
  }

  // ─────────────────────────────────────────────────────────── controls

  function chipRow(el, label, items, isActive, onPick) {
    var html = '<span class="grp">' + esc(label) + "</span>";
    items.forEach(function (it, i) {
      html += '<span class="tag' + (isActive(it) ? " active" : "") + '" data-i="' + i + '">' + it.html + "</span>";
    });
    el.innerHTML = html;
    Array.prototype.forEach.call(el.querySelectorAll(".tag"), function (tag) {
      tag.onclick = function () { onPick(items[Number(tag.dataset.i)]); };
    });
  }

  function drawControls() {
    var growers = BUNDLE.growers.slice();
    chipRow(document.getElementById("farmTags"), "Grower:",
      [{ id: "all", html: "All growers" }].concat(growers.map(function (g) {
        return { id: g.id, html: "🌽 " + esc(g.label) + " (" + g.fields + ")" };
      })),
      function (it) { return state.grower === it.id; },
      function (it) { state.grower = it.id; refresh(); });

    var bandItems = [{ id: "all", html: "All bands" }].concat(BAND_ORDER.map(function (b) {
      return { id: b, html: '<span class="dot" style="background:' + BAND_COLORS[b] + '"></span>' + esc(b) };
    }));
    var cropItems = [{ id: "all", html: "All crops" }].concat(CROPS.map(function (c) {
      return { id: c.name, html: '<span class="dot" style="background:' + c.color + '"></span>' + esc(c.name) };
    }));

    var row2 = document.getElementById("bandTags");
    row2.innerHTML = "";
    var bandSpan = document.createElement("div");
    bandSpan.className = "filter-row";
    bandSpan.style.marginTop = "0";
    var cropSpan = document.createElement("div");
    cropSpan.className = "filter-row";
    bandSpan.style.display = "inline-flex";
    cropSpan.style.display = "inline-flex";
    cropSpan.style.marginLeft = "1rem";
    row2.appendChild(bandSpan);
    row2.appendChild(cropSpan);
    row2.style.display = "flex";

    chipRow(bandSpan, "Band:", bandItems,
      function (it) { return state.band === it.id; },
      function (it) { state.band = it.id; refresh(); });
    chipRow(cropSpan, "Crop:", cropItems,
      function (it) { return state.crop === it.id; },
      function (it) { state.crop = it.id; refresh(); });

    // Quick filters.
    var chips = document.getElementById("queryChips");
    var html = '<span class="grp">Quick filters:</span>';
    QUERIES.forEach(function (q) {
      html += '<span class="tag' + (state.query === q.id ? " active" : "") + '" data-q="' + q.id + '">' +
        esc(q.label) + " (" + q.keys.length + ")</span>";
    });
    html += '<button class="btn" id="resetBtn" style="margin-left:0.5rem">Reset</button>';
    chips.innerHTML = html;
    Array.prototype.forEach.call(chips.querySelectorAll("[data-q]"), function (tag) {
      tag.onclick = function () {
        state.query = state.query === tag.dataset.q ? null : tag.dataset.q;
        refresh();
      };
    });
    document.getElementById("resetBtn").onclick = function () {
      state.grower = "all"; state.band = "all"; state.crop = "all"; state.query = null;
      refresh();
    };
  }

  // ─────────────────────────────────────────────────────────── header + KPI

  function drawKPI(fields) {
    var n = fields.length;
    document.getElementById("kpiBadge").textContent = n + " field" + (n === 1 ? "" : "s");
    if (!n) {
      ["Score", "Acres", "Ndvi", "Rain", "Hot", "Cons"].forEach(function (k) {
        document.getElementById("kpi" + k).textContent = "—";
        document.getElementById("kpi" + k + "Sub").textContent = "";
      });
      return;
    }
    var score = Math.round(mean(fields.map(function (f) { return f.sc; })));
    var acres = fields.reduce(function (s, f) { return s + f.ac; }, 0);
    var ndvi = mean(fields.map(function (f) { return f.nd; }));
    var rain = Math.round(mean(fields.map(function (f) { return f.pr; })));
    var hot = Math.round(mean(fields.map(function (f) { return f.ht; })));
    var cons = Math.round(mean(fields.map(function (f) { return f.cp; })));

    var good = fields.filter(function (f) { return f.bd === "Excellent" || f.bd === "Good"; }).length;
    var watch = fields.filter(function (f) { return f.bd === "Watch"; }).length;
    var act = fields.filter(function (f) { return f.bd === "Act Now"; }).length;
    var worst = fields.slice().sort(function (a, b) { return b.cp - a.cp; })[0];

    document.getElementById("kpiScore").textContent = score;
    document.getElementById("kpiScoreSub").textContent =
      good + " Good+ · " + watch + " Watch" + (act ? " · " + act + " Act Now" : "");
    document.getElementById("kpiAcres").textContent = Math.round(acres).toLocaleString();
    document.getElementById("kpiAcresSub").textContent = n + " field" + (n === 1 ? "" : "s") +
      " · avg " + Math.round(acres / n).toLocaleString() + " ac";
    document.getElementById("kpiNdvi").textContent = ndvi === null ? "—" : round(ndvi, 2);
    document.getElementById("kpiNdviSub").textContent = "mean seasonal peak";
    document.getElementById("kpiRain").textContent = rain;
    document.getElementById("kpiRainSub").textContent = (rain >= 350 && rain <= 550) ? "inside the ideal range" : "outside the ideal range";
    document.getElementById("kpiHot").textContent = hot;
    document.getElementById("kpiHotSub").textContent = hot > 25 ? "heat stress is high" : "heat stress is moderate";
    document.getElementById("kpiCons").textContent = cons;
    document.getElementById("kpiConsSub").textContent = "highest: " + worst.id + " (" + worst.cp + ")";
  }

  function drawStatus(fields) {
    var n = fields.length;
    var acres = Math.round(fields.reduce(function (s, f) { return s + f.ac; }, 0));
    var score = n ? Math.round(mean(fields.map(function (f) { return f.sc; }))) : "—";
    var active = [];
    if (state.grower !== "all") { active.push(state.grower); }
    if (state.band !== "all") { active.push(state.band); }
    if (state.crop !== "all") { active.push(state.crop); }
    if (state.query) {
      var q = QUERIES.filter(function (x) { return x.id === state.query; })[0];
      if (q) { active.push(q.label); }
    }
    document.getElementById("statusLine").innerHTML =
      "<strong>" + n + "</strong> field" + (n === 1 ? "" : "s") + " in focus · <strong>" +
      acres.toLocaleString() + "</strong> acres · average score <strong>" + score + "</strong>" +
      (active.length ? " · filters: " + esc(active.join(", ")) : "");
  }

  // ─────────────────────────────────────────────────────────── map

  function drawMap(fields) {
    var el = document.getElementById("mapChart");
    var traces = [];
    var withLoc = fields.filter(function (f) { return f.lat && f.lon; });
    var minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    var minSX = Infinity, maxSX = -Infinity, minSY = Infinity, maxSY = -Infinity;

    // State outlines give the fields a place. Only the states that hold fields
    // are in the bundle, so the background is honest about where the data is.
    Object.keys(STATES).forEach(function (code) {
      var lon = [], lat = [];
      STATES[code].forEach(function (ring) {
        if (lon.length) { lon.push(null); lat.push(null); }
        ring.forEach(function (c) {
          lon.push(c[0]); lat.push(c[1]);
          if (c[0] < minSX) { minSX = c[0]; }
          if (c[0] > maxSX) { maxSX = c[0]; }
          if (c[1] < minSY) { minSY = c[1]; }
          if (c[1] > maxSY) { maxSY = c[1]; }
        });
      });
      if (lon.length) {
        traces.push({
          type: "scattergeo", mode: "lines", lon: lon, lat: lat,
          line: { width: 1.2, color: "#94a3b8" }, hoverinfo: "skip", showlegend: false,
        });
      }
    });

    // One filled outline per health band, so the legend groups the fields.
    // Fields here are scattered across a whole state, so each outline is small
    // in a statewide view; a dot at the centre carries the reading, and the
    // outline shows its true shape.
    BAND_ORDER.forEach(function (b) {
      var grp = withLoc.filter(function (f) { return f.bd === b; });
      if (!grp.length) { return; }
      var lon = [], lat = [];
      grp.forEach(function (f) {
        var g = GEO[f.key];
        if (!g || !g.outer.length) { return; }
        if (lon.length) { lon.push(null); lat.push(null); }
        g.outer.forEach(function (c) {
          lon.push(c[0]); lat.push(c[1]);
          if (c[0] < minLon) { minLon = c[0]; }
          if (c[0] > maxLon) { maxLon = c[0]; }
          if (c[1] < minLat) { minLat = c[1]; }
          if (c[1] > maxLat) { maxLat = c[1]; }
        });
        lon.push(g.outer[0][0]); lat.push(g.outer[0][1]);
      });
      if (!lon.length) { return; }
      traces.push({
        type: "scattergeo", mode: "lines", lon: lon, lat: lat, fill: "toself",
        fillcolor: hexA(BAND_COLORS[b], 0.4), line: { width: 2, color: BAND_COLORS[b] },
        name: b, legendgroup: b, showlegend: false, hoverinfo: "skip",
      });
    });

    // The selected field's outline, drawn on top. At statewide scale each field
    // is only a few pixels wide, so this marks the boundary the map zooms to.
    if (state.focus && GEO[state.focus] && GEO[state.focus].outer.length) {
      var fo = GEO[state.focus];
      var fLon = fo.outer.map(function (c) { return c[0]; });
      var fLat = fo.outer.map(function (c) { return c[1]; });
      fLon.push(fo.outer[0][0]); fLat.push(fo.outer[0][1]);
      traces.push({
        type: "scattergeo", mode: "lines", lon: fLon, lat: fLat, fill: "toself",
        fillcolor: hexA("#0f172a", 0.05), line: { width: 3, color: "#0f172a" },
        showlegend: false, hoverinfo: "skip",
      });
    }

    if (withLoc.length) {
      // A coloured dot per field, grouped by band for the legend.
      BAND_ORDER.forEach(function (b) {
        var grp = withLoc.filter(function (f) { return f.bd === b; });
        if (!grp.length) { return; }
        traces.push({
          type: "scattergeo", mode: "markers",
          lon: grp.map(function (f) { return f.lon; }), lat: grp.map(function (f) { return f.lat; }),
          marker: { size: grp.map(function (f) { return Math.max(11, Math.min(22, 6 + f.ac / 130)); }),
                    color: BAND_COLORS[b], line: { width: 1.5, color: "#fff" } },
          name: b, legendgroup: b, showlegend: true,
          customdata: grp.map(function (f) { return [f.key, f.id, f.sc, f.bd, f.cr, Math.round(f.ac)]; }),
          hovertemplate: "<b>%{customdata[1]}</b><br>Score %{customdata[2]} · %{customdata[3]}<br>%{customdata[4]} · %{customdata[5]} ac<extra></extra>",
        });
      });
      traces.push({
        type: "scattergeo", mode: "text",
        lon: withLoc.map(function (f) { return f.lon; }), lat: withLoc.map(function (f) { return f.lat; }),
        text: withLoc.map(function (f) { return f.id; }), textposition: "bottom center",
        textfont: { size: 9, color: "#1e293b" }, showlegend: false, hoverinfo: "skip",
      });
    }

    // Fit the view to the fields and their state, then widen the lon/lat
    // ranges so the mercator map fills the panel instead of leaving bars at
    // the sides. Filling the panel also shows neighbouring ground, which
    // places the fields.
    var lonRange = [-98, -87], latRange = [39.5, 44];
    var lo = isFinite(minLon) ? minLon : minSX, hi = isFinite(maxLon) ? maxLon : maxSX;
    var la = isFinite(minLat) ? minLat : minSY, ha = isFinite(maxLat) ? maxLat : maxSY;
    if (isFinite(minSX)) { lo = Math.min(lo, minSX); hi = Math.max(hi, maxSX); la = Math.min(la, minSY); ha = Math.max(ha, maxSY); }
    // When a field is selected, fit the view to that field's own boundary so
    // its true shape is readable instead of a dot at statewide scale.
    var focused = state.focus && GEO[state.focus] && GEO[state.focus].outer.length ? state.focus : null;
    if (focused) {
      var fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
      GEO[focused].outer.forEach(function (c) {
        if (c[0] < fx0) { fx0 = c[0]; }
        if (c[0] > fx1) { fx1 = c[0]; }
        if (c[1] < fy0) { fy0 = c[1]; }
        if (c[1] > fy1) { fy1 = c[1]; }
      });
      if (isFinite(fx0)) { lo = fx0; hi = fx1; la = fy0; ha = fy1; }
    }
    if (isFinite(lo)) {
      var padX = Math.max((hi - lo) * 0.05, 0.05), padY = Math.max((ha - la) * 0.05, 0.05);
      var x0 = lo - padX, x1 = hi + padX, y0 = la - padY, y1 = ha + padY;
      var panelW = el.clientWidth || 1000, panelH = (el.clientHeight || 460) - 22;
      var k = Math.cos(((y0 + y1) / 2) * Math.PI / 180), target = panelW / panelH;
      var projW = (x1 - x0) * k, projH = y1 - y0;
      if (projW / projH < target) {
        var needX = (projH * target) / k, cx = (x0 + x1) / 2;
        x0 = cx - needX / 2; x1 = cx + needX / 2;
      } else {
        var needY = projW / target, cy = (y0 + y1) / 2;
        y0 = cy - needY / 2; y1 = cy + needY / 2;
      }
      lonRange = [x0, x1]; latRange = [y0, y1];
    }
    var layout = {
      geo: {
        projection: { type: "mercator" }, showland: false, bgcolor: "#f8fafc",
        showlakes: false, subunitcolor: "#cbd5e1",
        lonaxis: { range: lonRange }, lataxis: { range: latRange },
      },
      margin: { l: 0, r: 0, t: 0, b: 22 }, hovermode: "closest", dragmode: "pan",
      paper_bgcolor: "#f8fafc",
      legend: { orientation: "h", y: -0.02, x: 0.5, xanchor: "center", font: { size: 9 } },
    };
    Plotly.react(el, traces, layout, { responsive: true, displayModeBar: false, scrollZoom: true });
    if (!el._fhClickBound) {
      el._fhClickBound = true;
      el.on("plotly_click", function (d) {
        if (d.points && d.points[0] && d.points[0].customdata) {
          selectField(d.points[0].customdata[0]);
        }
      });
    }
    var note;
    if (focused && BY_KEY[focused]) {
      note = "Zoomed to " + BY_KEY[focused].id + "'s field boundary. " +
        withLoc.length + " of " + fields.length + " fields in view · click ⤢ Whole state to zoom out.";
    } else {
      note = (withLoc.length === fields.length
        ? "Field outlines coloured by health band."
        : "Field outlines coloured by health band; " + (fields.length - withLoc.length) + " field(s) without a location are not shown.") +
        " " + withLoc.length + " of " + fields.length + " fields shown · click a field to zoom to its boundary.";
    }
    document.getElementById("mapNote").textContent = note;
    var resetBtn = document.getElementById("mapReset");
    if (resetBtn) { resetBtn.style.display = focused ? "" : "none"; }
  }

  // ─────────────────────────────────────────────────────────── pillars + insight

  function indicatorAverages(fields) {
    var n = fields.length;
    return IND.map(function (ind) {
      var v = 0;
      fields.forEach(function (f) { v += (f.pts[ind.key] || 0); });
      return n ? v / n : 0;
    });
  }

  function drawPillar(fields) {
    var el = document.getElementById("pillarChart");
    if (!fields.length) { Plotly.purge(el); return; }
    var vals = indicatorAverages(fields);
    var pct = vals.map(function (v, i) { return v / IND[i].max * 100; });
    var trace = {
      type: "bar", orientation: "h", y: IND.map(function (i) { return i.short; }), x: pct,
      marker: { color: IND.map(function (i) { return IND_COLOR[i.key] || "#94a3b8"; }), line: { width: 1, color: "#fff" } },
      text: vals.map(function (v, i) { return v.toFixed(1) + " / " + IND[i].max; }),
      textposition: "outside", textfont: { size: 9 },
      hovertemplate: "%{y}: %{text} (%{x:.0f}%)<extra></extra>",
    };
    Plotly.react(el, [trace], {
      xaxis: { range: [0, 115], showgrid: false, zeroline: false, showticklabels: false },
      yaxis: { autorange: "reversed", tickfont: { size: 10 }, gridcolor: "#f1f5f9" },
      margin: { l: 104, r: 54, t: 6, b: 6 }, bargap: 0.3,
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });
  }

  function drawInsight(fields) {
    var el = document.getElementById("insightBox");
    if (!fields.length) { el.innerHTML = "No fields in focus."; return; }
    var vals = indicatorAverages(fields);
    var pcts = vals.map(function (v, i) { return v / IND[i].max; });
    var worstI = 0, bestI = 0;
    pcts.forEach(function (p, i) { if (p < pcts[worstI]) { worstI = i; } if (p > pcts[bestI]) { bestI = i; } });
    var heat = Math.round(mean(fields.map(function (f) { return f.ht; })));
    var rain = Math.round(mean(fields.map(function (f) { return f.pr; })));
    el.innerHTML =
      "💡 <strong>Insight (" + fields.length + " field" + (fields.length === 1 ? "" : "s") + " in focus):</strong> " +
      "<strong>" + IND[worstI].short + "</strong> is the weakest pillar (avg " + pcts[worstI].toFixed(0) + "% of its points); " +
      "<strong>" + IND[bestI].short + "</strong> is strongest (" + pcts[bestI].toFixed(0) + "%). " +
      "Fields average " + heat + " hot days a season and " + rain + " mm of growing-season rain.";
  }

  // ─────────────────────────────────────────────────────────── comparison

  function drawCompare(fields) {
    var el = document.getElementById("compareCards");
    var groups = [{ id: "all", name: "All in focus", color: "#166534", list: fields }];
    CROPS.forEach(function (c) {
      var list = fields.filter(function (f) { return f.cr === c.name; });
      if (list.length) { groups.push({ id: c.name, name: c.name, color: c.color, list: list }); }
    });
    var html = groups.map(function (g) {
      var acres = Math.round(g.list.reduce(function (s, f) { return s + f.ac; }, 0));
      var sc = g.list.length ? Math.round(mean(g.list.map(function (f) { return f.sc; }))) : "—";
      var aws = mean(g.list.map(function (f) { return f.aws; }));
      var om = mean(g.list.map(function (f) { return f.om; }));
      var hot = mean(g.list.map(function (f) { return f.ht; }));
      var rel = mean(g.list.map(function (f) { return f.ndR; }));
      var relTxt = rel === null ? "no peer data" : signedPct(rel, 1) + " vs same-crop peers";
      var counts = { Excellent: 0, Good: 0, Watch: 0, "Act Now": 0 };
      g.list.forEach(function (f) { counts[f.bd] = (counts[f.bd] || 0) + 1; });
      var active = (g.id === "all" && state.crop === "all") || state.crop === g.id;
      return '<div class="farm-card' + (active ? " active" : "") + '" data-crop="' + esc(g.id) + '">' +
        '<div class="name"><span class="dot" style="background:' + g.color + '"></span>' + esc(g.name) + "</div>" +
        '<div class="stat"><strong>' + g.list.length + "</strong> fields · <strong>" + acres.toLocaleString() + "</strong> acres</div>" +
        '<div class="stat">Avg score <strong>' + sc + "</strong> · " + counts.Excellent + " Exc · " + counts.Good + " Gd · " + counts.Watch + " Wt · " + counts["Act Now"] + " AN</div>" +
        '<div class="stat">AWS <strong>' + (aws === null ? "—" : aws.toFixed(1)) + "</strong> in · OM <strong>" + (om === null ? "—" : om.toFixed(1)) + "</strong>% · <strong>" + (hot === null ? "—" : Math.round(hot)) + "</strong> hot days</div>" +
        '<div class="stat">Canopy peak <strong>' + relTxt + "</strong></div>" +
        "</div>";
    }).join("");
    el.innerHTML = html;
    document.getElementById("compareHint").textContent = "Click a card to filter by crop";
    Array.prototype.forEach.call(el.querySelectorAll("[data-crop]"), function (card) {
      card.onclick = function () { state.crop = card.dataset.crop; refresh(); };
    });
  }

  // ─────────────────────────────────────────────────────────── exploratory

  function drawScoreRank(fields) {
    var el = document.getElementById("scoreRankChart");
    if (!fields.length) { Plotly.purge(el); return; }
    var sorted = fields.slice().sort(function (a, b) { return a.sc - b.sc; });
    var trace = {
      type: "bar", orientation: "h", x: sorted.map(function (f) { return f.sc; }), y: sorted.map(function (f) { return f.id; }),
      marker: { color: sorted.map(function (f) { return BAND_COLORS[f.bd]; }), line: { width: 0.5, color: "#fff" } },
      text: sorted.map(function (f) { return f.sc; }), textposition: "outside", textfont: { size: 9 },
      customdata: sorted.map(function (f) { return [f.key, f.bd, f.cr]; }),
      hovertemplate: "%{y}: %{x} pts · %{customdata[1]} · %{customdata[2]}<extra></extra>",
    };
    Plotly.react(el, [trace], {
      title: { text: "Field Health Score (lowest first)", font: { size: 13 } },
      xaxis: { range: [40, 95], gridcolor: "#f1f5f9", title: "Score" },
      yaxis: { autorange: "reversed", tickfont: { size: 9 } },
      margin: { l: 55, r: 40, t: 40, b: 32 },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc", bargap: 0.25,
    }, { responsive: true, displayModeBar: false });
    el.on("plotly_click", function (d) { if (d.points && d.points[0]) { selectField(d.points[0].customdata[0]); } });
  }

  function drawAwsVsOm(fields) {
    var el = document.getElementById("awsVsOmChart");
    if (!fields.length) { Plotly.purge(el); return; }
    var trace = {
      type: "scatter", mode: "markers+text",
      x: fields.map(function (f) { return f.aws; }), y: fields.map(function (f) { return f.om; }),
      text: fields.map(function (f) { return f.id; }), textposition: "top center", textfont: { size: 8 },
      marker: {
        size: fields.map(function (f) { return Math.max(8, f.ac / 140); }),
        color: fields.map(function (f) { return f.sc; }),
        colorscale: [[0, "#d73027"], [0.33, "#fdae61"], [0.66, "#a6d96a"], [1, "#1a9850"]],
        cmin: 50, cmax: 90, line: { width: 1, color: "#fff" }, showscale: true,
        colorbar: { title: "Score", len: 0.6, thickness: 10 },
      },
      customdata: fields.map(function (f) { return [f.key, f.cr]; }),
      hovertemplate: "<b>%{text}</b><br>Water storage %{x:.2f} in<br>Organic matter %{y:.2f}%<br>Score %{marker.color:.0f}<extra></extra>",
    };
    Plotly.react(el, [trace], {
      title: { text: "Water storage vs organic matter", font: { size: 13 } },
      xaxis: { title: "Available water storage (in)", gridcolor: "#f1f5f9" },
      yaxis: { title: "Organic matter (%)", gridcolor: "#f1f5f9" },
      margin: { l: 55, r: 20, t: 40, b: 45 },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });
    el.on("plotly_click", function (d) { if (d.points && d.points[0]) { selectField(d.points[0].customdata[0]); } });
  }

  function drawNdviVsHeat(fields) {
    var el = document.getElementById("ndviVsHeatChart");
    var valid = fields.filter(function (f) { return f.nd !== null; });
    if (!valid.length) { Plotly.purge(el); return; }
    var trace = {
      type: "scatter", mode: "markers+text",
      x: valid.map(function (f) { return f.ht; }), y: valid.map(function (f) { return f.nd; }),
      text: valid.map(function (f) { return f.id; }), textposition: "top center", textfont: { size: 8 },
      marker: { size: 11, color: valid.map(function (f) { return BAND_COLORS[f.bd]; }), line: { width: 1, color: "#fff" } },
      customdata: valid.map(function (f) { return [f.key, f.bd]; }),
      hovertemplate: "<b>%{text}</b><br>Hot days %{x}<br>Peak NDVI %{y:.3f} · %{customdata[1]}<extra></extra>",
    };
    Plotly.react(el, [trace], {
      title: { text: "Peak NDVI vs heat stress days", font: { size: 13 } },
      xaxis: { title: "Hot days (>32°C)", gridcolor: "#f1f5f9" },
      yaxis: { title: "Peak NDVI", gridcolor: "#f1f5f9" },
      margin: { l: 55, r: 20, t: 40, b: 45 },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });
    el.on("plotly_click", function (d) { if (d.points && d.points[0]) { selectField(d.points[0].customdata[0]); } });
  }

  function drawScoreDist(fields) {
    var el = document.getElementById("scoreDistribution");
    var counts = { Excellent: 0, Good: 0, Watch: 0, "Act Now": 0 };
    fields.forEach(function (f) { counts[f.bd] = (counts[f.bd] || 0) + 1; });
    var names = BAND_ORDER.filter(function (b) { return counts[b] > 0; });
    var trace = {
      type: "bar", x: names, y: names.map(function (b) { return counts[b]; }),
      marker: { color: names.map(function (b) { return BAND_COLORS[b]; }) },
      text: names.map(function (b) { return counts[b]; }), textposition: "outside", textfont: { size: 13 },
      hovertemplate: "%{x}: %{y} fields<extra></extra>",
    };
    Plotly.react(el, [trace], {
      title: { text: "Health band distribution", font: { size: 13 } },
      xaxis: { gridcolor: "#f1f5f9" },
      yaxis: { gridcolor: "#f1f5f9", dtick: 1 },
      margin: { l: 45, r: 20, t: 40, b: 40 },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });
  }

  // ─────────────────────────────────────────────────────────── table

  function drawTable(fields) {
    var sorted = fields.slice().sort(function (a, b) { return b.sc - a.sc; });
    var html = "<table><thead><tr>" +
      ["Field", "State", "Crop", "Acres", "Score", "Band", "AWS", "OM%", "pH", "Drain", "Hot", "Rain", "Rot", "Slope", "NDVI", "Cons"]
        .map(function (h) { return "<th>" + h + "</th>"; }).join("") +
      "</tr></thead><tbody>";
    sorted.forEach(function (f) {
      html += '<tr class="' + (f.key === state.selected ? "sel" : "") + '" data-key="' + esc(f.key) + '">' +
        "<td><strong>" + esc(f.id) + "</strong></td><td>" + esc(f.st) + "</td><td>" + esc(f.cr) + "</td>" +
        "<td>" + Math.round(f.ac) + "</td><td><strong>" + f.sc + "</strong></td>" +
        '<td><span class="dot" style="background:' + BAND_COLORS[f.bd] + '"></span>' + esc(f.bd) + "</td>" +
        "<td>" + round(f.aws, 1) + "</td><td>" + round(f.om, 1) + "</td><td>" + round(f.ph, 1) + "</td>" +
        '<td title="' + esc(f.dr) + '">' + esc(String(f.dr || "").replace(" drained", "")) + "</td>" +
        "<td>" + f.ht + "</td><td>" + f.pr + "</td><td>" + f.rt + "yr</td><td>" + round(f.sl, 1) + "%</td>" +
        "<td>" + round(f.nd, 3) + "</td><td>" + f.cp + "</td></tr>";
    });
    html += "</tbody></table>";
    document.getElementById("fieldTable").innerHTML = html;
    document.getElementById("tableBadge").textContent = sorted.length + " field" + (sorted.length === 1 ? "" : "s") + " · click to select";
    Array.prototype.forEach.call(document.querySelectorAll("#fieldTable tr[data-key]"), function (tr) {
      tr.onclick = function () { selectField(tr.dataset.key); };
    });
  }

  // ─────────────────────────────────────────────────────────── series

  function ndviTraces(key) {
    var series = SERIES[key] || [];
    var byYear = {};
    series.forEach(function (row) {
      var y = String(row[0]).slice(0, 4);
      (byYear[y] = byYear[y] || []).push([row[0], row[1]]);
    });
    var years = Object.keys(byYear).sort();
    return years.map(function (y) {
      return {
        type: "scatter", mode: "lines+markers", name: y,
        x: byYear[y].map(function (p) { return p[0]; }), y: byYear[y].map(function (p) { return p[1]; }),
        line: { width: 1.6 }, marker: { size: 4 },
        hovertemplate: "%{x}<br>NDVI %{y:.3f}<extra>" + y + "</extra>",
      };
    });
  }

  function monthlyMean(rows) {
    var sum = new Array(12).fill(0), cnt = new Array(12).fill(0);
    rows.forEach(function (row) {
      row.forEach(function (v, m) { if (v !== null && v !== undefined) { sum[m] += v; cnt[m] += 1; } });
    });
    return sum.map(function (s, m) { return cnt[m] ? s / cnt[m] : null; });
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function weatherTraces(key) {
    var wf = (WX.fields || {})[key];
    if (!wf) { return []; }
    var rain = monthlyMean(wf.rain || []);
    var temp = monthlyMean(wf.temp || []);
    return [
      {
        type: "bar", name: "Rain (mm)", x: MONTHS, y: rain, yaxis: "y2",
        marker: { color: "#3b82f6", opacity: 0.6 }, hovertemplate: "%{x}: %{y:.0f} mm<extra></extra>",
      },
      {
        type: "scatter", mode: "lines+markers", name: "Mean temp (°C)", x: MONTHS, y: temp, yaxis: "y",
        line: { color: "#ef4444", width: 2 }, marker: { size: 5 },
        hovertemplate: "%{x}: %{y:.1f} °C<extra></extra>",
      },
    ];
  }

  function weatherLayout(key, title) {
    return {
      title: { text: title, font: { size: 13 } },
      xaxis: { gridcolor: "#f1f5f9" },
      yaxis: { title: "Temp (°C)", gridcolor: "#f1f5f9" },
      yaxis2: { title: "Rain (mm)", overlaying: "y", side: "right", gridcolor: "rgba(0,0,0,0)" },
      margin: { l: 45, r: 50, t: 40, b: 30 }, barmode: "overlay",
      legend: { orientation: "h", y: 1.12, x: 0.5, xanchor: "center", font: { size: 9 } },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    };
  }

  function gddTraces(key) {
    var wf = (WX.fields || {})[key];
    if (!wf) { return []; }
    return (wf.gdd || []).map(function (line, i) {
      var y = WX.years[i];
      return {
        type: "scatter", mode: "lines", name: String(y),
        x: line.map(function (p) { return p[0]; }), y: line.map(function (p) { return p[1]; }),
        line: { width: 1.6 },
        hovertemplate: "day %{x}: %{y:,} GDD<extra>" + y + "</extra>",
      };
    });
  }

  function gddLayout(title) {
    return {
      title: { text: title, font: { size: 13 } },
      xaxis: { title: "Days after 1 April", gridcolor: "#f1f5f9" },
      yaxis: { title: "Cumulative GDD (°F-days)", gridcolor: "#f1f5f9" },
      margin: { l: 60, r: 20, t: 40, b: 40 },
      legend: { orientation: "h", y: 1.12, x: 0.5, xanchor: "center", font: { size: 9 } },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    };
  }

  function rotationTraces(rec) {
    var crops = rec.rot.crops || [];
    var cells = crops.map(function (c) { return c || "—"; });
    return [{
      type: "table",
      header: { values: ["Year", "Crop", "Record"], fill: { color: "#f1f5f9" }, font: { size: 11 }, align: "left" },
      cells: {
        values: [ROT_YEARS, cells, ROT_KINDS],
        fill: { color: ["#ffffff", "#ffffff", "#ffffff"] },
        font: { size: 11 }, align: "left", height: 22,
      },
    }];
  }

  function drawSeries(rec) {
    document.getElementById("seriesFieldLabel").textContent = rec ? ("Selected field: " + rec.id + " (" + rec.cr + ")") : "";
    var ndviEl = document.getElementById("ndviTimeChart");
    var wxEl = document.getElementById("weatherChart");
    var gddEl = document.getElementById("gddChart");
    var rotEl = document.getElementById("rotChart");
    if (!rec) {
      [ndviEl, wxEl, gddEl, rotEl].forEach(Plotly.purge);
      return;
    }
    var nt = ndviTraces(rec.key);
    Plotly.react(ndviEl, nt.length ? nt : [{ type: "scatter", x: [], y: [], showlegend: false }], {
      title: { text: "NDVI through the season — " + rec.id, font: { size: 13 } },
      xaxis: { title: "Date", gridcolor: "#f1f5f9", tickfont: { size: 9 } },
      yaxis: { title: "NDVI", range: [0, 1], gridcolor: "#f1f5f9" },
      margin: { l: 45, r: 20, t: 40, b: 45 },
      legend: { orientation: "h", y: 1.12, x: 0.5, xanchor: "center", font: { size: 9 } },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });

    Plotly.react(wxEl, weatherTraces(rec.key), weatherLayout(rec.key, "Monthly weather — " + rec.id + " (2021–2025 average)"), { responsive: true, displayModeBar: false });
    Plotly.react(gddEl, gddTraces(rec.key), gddLayout("Cumulative growing degree days — " + rec.id), { responsive: true, displayModeBar: false });
    Plotly.react(rotEl, rotationTraces(rec), {
      title: { text: "Crop sequence — " + rec.id, font: { size: 13 } },
      margin: { l: 10, r: 10, t: 40, b: 10 }, paper_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });
  }

  // ─────────────────────────────────────────────────────────── detail

  function drawDetail(rec) {
    if (!rec) { return; }
    document.getElementById("detailTitle").textContent = rec.id + " — " + rec.co + ", " + rec.st;
    document.getElementById("detailScore").textContent = rec.sc + " · " + rec.bd;
    document.getElementById("detailMeta").textContent =
      rec.cr + " · " + Math.round(rec.ac).toLocaleString() + " acres · conservation priority " + rec.cp + "/100" +
      (rec.ndR === null || rec.ndR === undefined ? "" : " · canopy " + signedPct(rec.ndR, 1) + " vs same-crop peers");

    var gauge = {
      type: "indicator", mode: "gauge+number", value: rec.sc,
      number: { font: { size: 26, color: BAND_COLORS[rec.bd] }, suffix: "/100" },
      gauge: {
        axis: { range: [40, 90], tickvals: [40, 55, 70, 85, 90] },
        bar: { color: BAND_COLORS[rec.bd], thickness: 0.3 },
        steps: [
          { range: [40, 55], color: "#fee2e2" }, { range: [55, 70], color: "#fef3c7" },
          { range: [70, 85], color: "#dcfce7" }, { range: [85, 90], color: "#bbf7d0" },
        ],
        threshold: { line: { color: "#1e293b", width: 2 }, value: rec.sc },
      },
    };
    Plotly.react("detailGauge", [gauge], {
      title: { text: "Field Health Score", font: { size: 12 } },
      margin: { l: 24, r: 24, t: 40, b: 10 }, paper_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });

    var ptVals = IND.map(function (ind) { return rec.pts[ind.key] || 0; });
    Plotly.react("detailPts", [{
      type: "bar", orientation: "h", y: IND.map(function (i) { return i.short; }), x: ptVals,
      marker: { color: IND.map(function (i) { return IND_COLOR[i.key] || "#94a3b8"; }) },
      text: ptVals.map(function (v, i) { return v + "/" + IND[i].max; }), textposition: "outside", textfont: { size: 8 },
      hovertemplate: "%{y}: %{text}<extra></extra>",
    }], {
      title: { text: "Indicator points", font: { size: 12 } },
      xaxis: { range: [0, 30], showgrid: false, showticklabels: false },
      yaxis: { autorange: "reversed", tickfont: { size: 9 } },
      margin: { l: 104, r: 40, t: 36, b: 8 }, paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });

    var consVals = CONS.map(function (c) { return rec.cons[c.key] || 0; });
    Plotly.react("detailCons", [{
      type: "bar", orientation: "h", y: CONS.map(function (c) { return c.name; }), x: consVals,
      marker: { color: "#fc8d59" },
      text: consVals.map(function (v, i) { return v + "/" + CONS[i].max; }), textposition: "outside", textfont: { size: 8 },
      hovertemplate: "%{y}: %{text}<extra></extra>",
    }], {
      title: { text: "Conservation priority", font: { size: 12 } },
      xaxis: { range: [0, 40], showgrid: false, showticklabels: false },
      yaxis: { autorange: "reversed", tickfont: { size: 9 } },
      margin: { l: 104, r: 40, t: 36, b: 8 }, paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });

    drawMiniMap(rec);

    var alerts = rec.alerts || [];
    var ah = alerts.length
      ? alerts.map(function (a) {
        return '<div class="issue-card ' + esc(a.level) + '">' +
          '<div class="ic-title">' + esc(a.title) + "</div>" +
          '<div class="ic-row">' + esc(a.detail) + "</div>" +
          '<div class="ic-row">→ ' + esc(a.action) + "</div>" +
          '<div class="ic-dec">Decision: ' + esc(a.prompt) + "</div></div>";
      }).join("")
      : '<p style="color:#16a34a;font-size:0.8rem">✅ No significant issues flagged on this field.</p>';
    document.getElementById("detailAlerts").innerHTML = ah;

    Plotly.react("detailNdvi", ndviTraces(rec.key), {
      title: { text: "NDVI (all years)", font: { size: 12 } },
      xaxis: { gridcolor: "#f1f5f9", tickfont: { size: 8 } }, yaxis: { range: [0, 1], gridcolor: "#f1f5f9" },
      margin: { l: 40, r: 12, t: 36, b: 30 },
      legend: { orientation: "h", y: 1.12, x: 0.5, xanchor: "center", font: { size: 8 } },
      paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });

    Plotly.react("detailWeather", weatherTraces(rec.key), weatherLayout(rec.key, "Monthly weather"), { responsive: true, displayModeBar: false });
    Plotly.react("detailGdd", gddTraces(rec.key), gddLayout("Cumulative GDD"), { responsive: true, displayModeBar: false });
  }

  function drawMiniMap(rec) {
    var g = GEO[rec.key];
    var el = document.getElementById("detailMiniMap");
    if (!g || !g.outer.length) { Plotly.purge(el); return; }
    var xs = g.outer.map(function (c) { return c[0]; });
    var ys = g.outer.map(function (c) { return c[1]; });
    xs.push(g.outer[0][0]); ys.push(g.outer[0][1]);
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var padX = Math.max((maxX - minX) * 0.12, 0.001), padY = Math.max((maxY - minY) * 0.12, 0.001);
    var latMid = (minY + maxY) / 2;
    Plotly.react(el, [{
      type: "scatter", mode: "lines", x: xs, y: ys, fill: "toself",
      fillcolor: hexA(BAND_COLORS[rec.bd], 0.5), line: { color: BAND_COLORS[rec.bd], width: 1.6 },
      hoverinfo: "skip",
    }], {
      title: { text: "Field boundary — " + rec.id, font: { size: 12 } },
      xaxis: { range: [minX - padX, maxX + padX], visible: false },
      yaxis: { range: [minY - padY, maxY + padY], visible: false, scaleanchor: "x", scaleratio: 1 / Math.cos(latMid * Math.PI / 180) },
      margin: { l: 6, r: 6, t: 36, b: 6 }, paper_bgcolor: "#f8fafc", plot_bgcolor: "#f8fafc",
    }, { responsive: true, displayModeBar: false });
  }

  function selectField(key) {
    if (!key) { return; }
    state.selected = key;
    state.focus = key;
    var rec = BY_KEY[key];
    drawMap(getFiltered());
    drawSeries(rec);
    drawDetail(rec);
    drawTable(getFiltered());
    showPopup(rec);
  }

  // Zoom the map back out to the whole state after a field was selected.
  window.resetMapView = function () {
    state.focus = null;
    drawMap(getFiltered());
  };

  // Jump from the map popup to the full field detail panel.
  window.openDetail = function () {
    var panel = document.getElementById("detailPanel");
    if (!panel) { return; }
    window.closePopup();
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ─────────────────────────────────────────────────────────── popup

  function showPopup(rec) {
    var pop = document.getElementById("mapPopup");
    document.getElementById("popTitle").textContent = rec.id;
    document.getElementById("popScore").textContent = rec.sc + " · " + rec.bd;
    document.getElementById("popKpiRow").innerHTML =
      chip("AWS (in)", round(rec.aws, 1)) + chip("OM %", round(rec.om, 1)) + chip("pH", round(rec.ph, 1)) +
      chip("Hot days", rec.ht) + chip("Rain (mm)", rec.pr) + chip("NDVI", round(rec.nd, 2)) +
      (rec.ndR === null || rec.ndR === undefined ? "" : chip("NDVI vs peers", signedPct(rec.ndR, 0)));
    document.getElementById("popPillars").innerHTML = IND.map(function (ind) {
      var p = (rec.pts[ind.key] || 0) / ind.max * 100;
      return '<div class="pop-pillar"><div class="lbl">' + esc(ind.short) + '</div>' +
        '<div class="bar-bg"><div class="bar-fill" style="width:' + p.toFixed(0) + "%;background:" + (IND_COLOR[ind.key] || "#94a3b8") + '"></div></div>' +
        '<div class="pts">' + (rec.pts[ind.key] || 0) + "/" + ind.max + "</div></div>";
    }).join("");
    var alerts = rec.alerts || [];
    document.getElementById("popIssues").innerHTML = alerts.length
      ? alerts.map(function (a) { return '<div class="pop-issue ' + esc(a.level) + '"><span class="tag-lbl">' + esc(a.title) + "</span> — " + esc(a.level) + "</div>"; }).join("")
      : '<div style="color:#16a34a;font-size:0.68rem">✅ No significant issues</div>';
    pop.classList.add("visible");
  }
  function chip(label, value) {
    return '<div class="pop-kpi-chip"><div class="val">' + esc(value) + '</div><div class="lbl">' + esc(label) + "</div></div>";
  }
  window.closePopup = function () { document.getElementById("mapPopup").classList.remove("visible"); };

  // ─────────────────────────────────────────────────────────── method + interpretation

  function drawMethod() {
    var rows = IND.map(function (ind) {
      return "<tr><td>" + esc(ind.name) + "</td><td class='points'>" + ind.max + "</td><td>" + esc(ind.rule) + "</td></tr>";
    }).join("");
    document.getElementById("methodIndicators").innerHTML =
      "<thead><tr><th>Indicator</th><th>Points</th><th>Thresholds</th></tr></thead><tbody>" + rows + "</tbody>";
    var crows = CONS.map(function (c) {
      return "<tr><td>" + esc(c.name) + "</td><td class='points'>" + c.max + "</td><td>" + esc(c.rule) + "</td></tr>";
    }).join("");
    document.getElementById("methodConservation").innerHTML =
      "<thead><tr><th>Reason</th><th>Points</th><th>Thresholds</th></tr></thead><tbody>" + crows + "</tbody>";
  }

  function drawFindings() {
    document.getElementById("findingsList").innerHTML = (META.findings || [])
      .map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("");
  }

  function drawSustainability(fields) {
    var el = document.getElementById("sustainTiles");
    var focus = {};
    fields.forEach(function (f) { focus[f.key] = true; });
    el.innerHTML = SUST.map(function (s) {
      var n = s.keys.filter(function (k) { return focus[k]; }).length;
      return '<div class="tile"><div class="n">' + n + " / " + fields.length + "</div>" +
        '<div class="t">' + esc(s.label) + "</div>" +
        '<div class="c">' + esc(s.criterion) + "</div></div>";
    }).join("");
  }

  // ─────────────────────────────────────────────────────────── orchestrate

  function refresh() {
    var fields = getFiltered();
    state.focus = null;
    drawControls();
    drawKPI(fields);
    drawStatus(fields);
    drawMap(fields);
    drawPillar(fields);
    drawInsight(fields);
    drawCompare(fields);
    drawScoreRank(fields);
    drawAwsVsOm(fields);
    drawNdviVsHeat(fields);
    drawScoreDist(fields);
    drawTable(fields);
    drawSustainability(fields);

    if (!state.selected || !BY_KEY[state.selected]) { state.selected = defaultSelected(); }
    var rec = BY_KEY[state.selected] || null;
    drawSeries(rec);
    if (rec) { drawDetail(rec); }
  }

  drawMethod();
  drawFindings();
  refresh();
  window.addEventListener("resize", function () {
    ["mapChart", "pillarChart", "scoreRankChart", "awsVsOmChart", "ndviVsHeatChart", "scoreDistribution",
      "ndviTimeChart", "weatherChart", "gddChart", "rotChart", "detailGauge", "detailPts", "detailCons",
      "detailMiniMap", "detailNdvi", "detailWeather", "detailGdd"].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && el.data) { Plotly.Plots.resize(el); }
      });
  });
})();
