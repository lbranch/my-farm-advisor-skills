/* Field Health Dashboard: page script.
 *
 * One data bundle (the payload written by build_dashboard.py) is embedded in
 * the page. Every view is drawn from it, with Plotly or plain HTML, and all
 * views read the same state:
 *
 *   S.farm    one farm, or all farms
 *   S.bands  health bands kept on (the band chips)
 *   S.brush  a box drawn on the scatter chart
 *   S.query  a quick filter chosen with one click
 *   S.sel    the selected field, or null
 *   S.w      the weight given to each indicator of the score
 *
 * A field is "in focus" when it passes every filter. Fields in focus are
 * drawn in full colour and listed; the others stay visible in charts, faded,
 * so the reader can see what a filter removed. The selected field stays
 * selected even when a filter removes it.
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------ data */

  const P = JSON.parse(document.getElementById('data').textContent);
  const $ = (id) => document.getElementById(id);

  const F = P.fields;
  const BY = {};
  const KEY_OF_LABEL = {};
  F.forEach((f) => {
    BY[f.key] = f;
    KEY_OF_LABEL[f.label] = f.key;
  });

  const BANDS = P.bands;
  const IND = P.indicators;
  const CONS = P.conservation;
  const GROW = P.growers;
  const WXY = P.weather.years;
  const ROTY = P.meta.rotationYears;
  const NDVIY = P.meta.ndviYears;
  const IK = IND.map((i) => i.key);

  const GROW_BY = {};
  const IND_BY = {};
  const CONS_BY = {};
  const IMAX = {};
  const CROP_COLOR = {};
  const FEAT_BY = {};
  GROW.forEach((g, i) => {
    g.order = i;
    GROW_BY[g.id] = g;
  });
  IND.forEach((i) => {
    IND_BY[i.key] = i;
    IMAX[i.key] = i.max;
  });
  CONS.forEach((c) => {
    CONS_BY[c.key] = c;
  });
  P.crops.forEach((c) => {
    CROP_COLOR[c.name] = c.color;
  });
  P.geojson.features.forEach((ft) => {
    FEAT_BY[ft.properties.key] = ft;
  });

  /* Short letters for crop names in tight cells: C for corn, S for soybeans. */
  const CROP_CODE = (function () {
    const used = {};
    return P.crops.reduce((out, c) => {
      let code = c.name === 'Corn' || c.name === 'Soybeans'
        ? c.name.charAt(0)
        : c.name.split(/\s+/).map((w) => w.charAt(0)).join('').toUpperCase().slice(0, 3);
      if (used[code]) code += String(Object.keys(used).length);
      used[code] = true;
      out[c.name] = code;
      return out;
    }, {});
  })();

  const INK = '#10263b';
  const MUTED = '#5c6b7a';
  const LINE = '#dfe3e8';
  const GRID = '#e6eaee';
  const ACCENT = '#1f5f99';
  const FADED = '#c9ced5';
  const FADED_TEXT = '#7c8894';
  const POSITIVE = '#2166ac';
  const NEGATIVE = '#b2182b';

  /* One colour per indicator, used in the score bars, the profile and steppers. */
  const ICOL = {
    aws: '#9ecae1', om: '#6baed6', ph: '#3182bd', drain: '#08519c',
    heat: '#bcbddc', precip: '#756bb1', rot: '#d39b00', slope: '#8c6d46',
  };
  /* Text colour that reads on each of those fills. */
  const TEXT_ON = {
    aws: INK, om: INK, ph: '#ffffff', drain: '#ffffff',
    heat: INK, precip: '#ffffff', rot: INK, slope: '#ffffff',
  };
  const BAND_TEXT = {};
  BANDS.forEach((b) => {
    BAND_TEXT[b.color] = b.name === 'Good' || b.name === 'Watch' ? INK : '#ffffff';
  });

  const FONT = '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif';

  /* ------------------------------------------------------------ text helpers */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /* A number for reading: 1,654 with no digits, else a fixed number of decimals. */
  function num(value, digits) {
    if (value == null || !isFinite(value)) return '–';
    if (!digits) return Math.round(value).toLocaleString('en-US');
    return Number(value).toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* A number with its sign; a value that rounds to zero carries no sign. */
  function signed(value, digits) {
    if (value == null || !isFinite(value)) return '–';
    const size = Math.round(Math.abs(value) * 10 ** digits) / 10 ** digits;
    if (size === 0) return size.toFixed(digits);
    return (value > 0 ? '+' : '−') + size.toFixed(digits);
  }

  function mean(values) {
    const known = values.filter((v) => v != null && isFinite(v));
    if (!known.length) return null;
    return known.reduce((a, b) => a + b, 0) / known.length;
  }

  function sum(values) {
    return values.reduce((a, b) => a + (b || 0), 0);
  }

  function fieldsWord(n) {
    return n === 1 ? '1 field' : `${num(n, 0)} fields`;
  }

  /* ------------------------------------------------------------ measures */

  /* Quantities that charts can plot against each other. `axis` is the short
   * axis title; `get` returns null when a field has no value. */
  const MEASURES = {
    score: { label: 'Field Health Score', axis: 'Score', unit: '', digits: 0, get: (f) => f.score },
    rel: { label: 'Canopy vs same-crop peers (%)', axis: 'vs peers %', unit: '%', digits: 1, sign: true, get: (f) => f.ndvi.rel },
    peak: { label: 'Peak NDVI', axis: 'Peak NDVI', unit: '', digits: 3, get: (f) => f.ndvi.peak },
    cv: { label: 'Canopy unevenness (NDVI spread)', axis: 'Unevenness', unit: '', digits: 3, get: (f) => f.ndvi.cv },
    aws: { label: 'Water storage (in)', axis: 'Water in', unit: ' in', digits: 2, get: (f) => f.raw.aws },
    om: { label: 'Organic matter (%)', axis: 'Organic %', unit: '%', digits: 2, get: (f) => f.raw.om },
    ph: { label: 'Soil pH', axis: 'pH', unit: '', digits: 2, get: (f) => f.raw.ph },
    drain: { label: 'Drainage (points of 10)', axis: 'Drain pts', unit: ' pts', digits: 0, get: (f) => f.pts.drain },
    heat: { label: 'Hot days per season', axis: 'Hot days', unit: ' days', digits: 0, get: (f) => f.raw.heat },
    precip: { label: 'Growing-season rain (mm)', axis: 'Rain mm', unit: ' mm', digits: 0, get: (f) => f.raw.precip },
    rot: { label: 'Rotation (points of 15)', axis: 'Rotn pts', unit: ' pts', digits: 0, get: (f) => f.pts.rot },
    slope: { label: 'Median slope (%)', axis: 'Slope %', unit: '%', digits: 1, get: (f) => f.raw.slope },
    cons: { label: 'Conservation Priority Score', axis: 'Priority', unit: '', digits: 0, get: (f) => f.cons.total },
    acres: { label: 'Acres', axis: 'Acres', unit: ' ac', digits: 0, get: (f) => f.acres },
  };
  const MEASURE_KEYS = Object.keys(MEASURES);

  function measureText(key, value) {
    const m = MEASURES[key];
    if (value == null || !isFinite(value)) return '–';
    return (m.sign ? signed(value, m.digits) : num(value, m.digits)) + m.unit;
  }

  /* The measured value behind an indicator, in words, for the profile and table. */
  function rawText(f, key) {
    const r = f.raw;
    switch (key) {
      case 'aws': return r.aws == null ? 'not reported' : `${num(r.aws, 1)} in`;
      case 'om': return r.om == null ? 'not reported' : `${num(r.om, 1)}%`;
      case 'ph': return r.ph == null ? 'not reported' : num(r.ph, 2);
      case 'drain': return r.drain ? r.drain.replace(' drained', '') : 'not reported';
      case 'heat': return `${num(r.heat, 0)} hot days`;
      case 'precip': return `${num(r.precip, 0)} mm`;
      case 'rot': return !r.run ? 'no crop record' : r.run > 1 ? `${r.run} in a row` : 'no repeat';
      case 'slope': return r.slope == null ? 'not reported' : `${num(r.slope, 1)}%`;
      default: return '–';
    }
  }

  /* ------------------------------------------------------------ state */

  /* Indicator weights move through fixed steps; index 2 (times 1) is the default. */
  const LEVELS = [0, 0.5, 1, 2, 3];
  const LEVEL_TEXT = ['Off', '×0.5', '×1', '×2', '×3'];

  const S = {
    farm: 'all',
    bands: {},
    brush: null,
    query: null,
    sel: null,
    w: {},
    x: 'score',
    y: 'rel',
    color: 'band',
    drag: 'select',
    wxYear: 0,
    target: 'rel',
    sort: 'score',
    dir: -1,
  };
  IK.forEach((k) => {
    S.w[k] = 1;
  });
  BANDS.forEach((b) => {
    S.bands[b.name] = true;
  });

  /* Earlier filter states, so one step back is always possible. */
  const history = [];
  function remember() {
    history.push({ farm: S.farm, bands: Object.assign({}, S.bands), brush: S.brush, query: S.query, sel: S.sel, w: Object.assign({}, S.w) });
    if (history.length > 40) history.shift();
  }

  /* ------------------------------------------------------------ score and focus */

  /* Weighted score: 100 × (points × weight) summed, over (maximum × weight) summed. */
  function computeScores() {
    const denom = sum(IK.map((k) => IMAX[k] * S.w[k]));
    F.forEach((f) => {
      f.score = denom > 0 ? Math.round((100 * sum(IK.map((k) => f.pts[k] * S.w[k]))) / denom) : 0;
      f.band = BANDS[BANDS.length - 1];
      for (let i = 0; i < BANDS.length; i++) {
        if (f.score >= BANDS[i].min) {
          f.band = BANDS[i];
          break;
        }
      }
    });
  }

  function farmOK(f) {
    return S.farm === 'all' || f.grower === S.farm;
  }

  function bandOK(f) {
    return S.bands[f.band.name] !== false;
  }

  function queryOK(f) {
    return !S.query || S.query.keys.indexOf(f.key) >= 0;
  }

  /* Everything a filter does, except the brush drawn on the scatter chart. */
  function upstream(f) {
    return farmOK(f) && bandOK(f) && queryOK(f);
  }

  function inBrush(f) {
    if (!S.brush) return true;
    const p = positions(S.brush.x, S.brush.y)[f.key];
    return !!p && p.x >= S.brush.x0 && p.x <= S.brush.x1 && p.y >= S.brush.y0 && p.y <= S.brush.y1;
  }

  /* In focus: passes every filter. */
  function kept(f) {
    return upstream(f) && inBrush(f);
  }

  function keptFields() {
    return F.filter(kept);
  }

  /* Field labels such as ia-f2 and ia-f10 are placed in number order, not in
   * text order, so every digit run is padded to the same length first. */
  const LABEL_RANK = {};
  F.forEach((f) => {
    LABEL_RANK[f.key] = f.label.replace(/\d+/g, (d) => `00000000${d}`.slice(-8));
  });

  function byLabel(a, b) {
    return LABEL_RANK[a.key] < LABEL_RANK[b.key] ? -1 : LABEL_RANK[a.key] > LABEL_RANK[b.key] ? 1 : 0;
  }

  function byOrder(a, b) {
    return GROW_BY[a.grower].order - GROW_BY[b.grower].order || byLabel(a, b);
  }

  function byScore(a, b) {
    return a.score - b.score || byOrder(a, b);
  }

  function cropColor(name) {
    return CROP_COLOR[name] || '#8a96a3';
  }

  /* ------------------------------------------------------------ scatter positions */

  /* Where each field sits for a pair of measures. Many values repeat (scores
   * are whole numbers), so fields that share both values are nudged apart
   * vertically, by a fixed amount, so that none hides another. */
  const POSITIONS = {};
  function positions(xKey, yKey) {
    const id = `${xKey}|${yKey}`;
    if (POSITIONS[id]) return POSITIONS[id];
    const mx = MEASURES[xKey];
    const my = MEASURES[yKey];
    const known = F.filter((f) => mx.get(f) != null && my.get(f) != null);
    const ys = known.map((f) => my.get(f)).sort((a, b) => a - b);
    let step = Infinity;
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] !== ys[i - 1] && ys[i] - ys[i - 1] < step) step = ys[i] - ys[i - 1];
    }
    const range = ys.length > 1 ? ys[ys.length - 1] - ys[0] : 0;
    if (!isFinite(step)) step = (range || 1) / 10;
    const groups = {};
    let largest = 1;
    known.forEach((f) => {
      const g = `${mx.get(f)}|${my.get(f)}`;
      (groups[g] = groups[g] || []).push(f.key);
      largest = Math.max(largest, groups[g].length);
    });
    const gap = Math.min(step * 0.7, (range * 0.16) / largest);
    const out = {};
    Object.keys(groups).forEach((g) => {
      const members = groups[g];
      members.forEach((key, i) => {
        const f = BY[key];
        out[key] = { x: mx.get(f), y: my.get(f) + (i - (members.length - 1) / 2) * gap };
      });
    });
    POSITIONS[id] = out;
    return out;
  }

  /* A fixed range for each measure, taken over every field, so that points do
   * not move when a filter hides some of them. */
  const RANGE = {};
  function axisRange(key) {
    if (RANGE[key]) return RANGE[key];
    const m = MEASURES[key];
    const values = F.map((f) => m.get(f)).filter((v) => v != null && isFinite(v));
    let out = [0, 1];
    if (key === 'score') {
      out = [40, 100];
    } else if (m.sign) {
      const a = Math.max(3, ...values.map(Math.abs));
      out = [-a * 1.15 - 1, a * 1.15 + 1];
    } else if (values.length) {
      const lo = Math.min(...values);
      const hi = Math.max(...values);
      const pad = lo === hi ? Math.max(Math.abs(lo) * 0.1, 1) : (hi - lo) * 0.1;
      out = [lo - pad, hi + pad];
    }
    RANGE[key] = out;
    return out;
  }

  /* ------------------------------------------------------------ quick filters */

  function findQuery(id) {
    if (id.indexOf('sust-') === 0) {
      const tile = P.sustainability.find((t) => `sust-${t.key}` === id);
      return tile ? { id, label: tile.label, keys: tile.keys, group: 'Sustainability' } : null;
    }
    return P.queries.find((q) => q.id === id) || null;
  }

  /* ------------------------------------------------------------ drawing plan */

  const CFG = { displayModeBar: false, responsive: true };
  const MAPCFG = {
    displayModeBar: 'hover',
    responsive: true,
    scrollZoom: false,
    modeBarButtonsToRemove: ['select2d', 'lasso2d', 'toggleSpikelines'],
    modeBarButtonsToAdd: [],
    doubleClick: 'reset',
    displaylogo: false,
  };

  function baseLayout(extra) {
    return Object.assign({
      font: { family: FONT, size: 12, color: INK },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      margin: { l: 52, r: 18, t: 10, b: 44 },
      hoverlabel: { bgcolor: '#ffffff', bordercolor: '#9aa4af', font: { family: FONT, size: 12, color: INK } },
      showlegend: false,
    }, extra || {});
  }

  function axis(extra) {
    return Object.assign({
      gridcolor: GRID,
      zeroline: false,
      linecolor: LINE,
      ticks: 'outside',
      ticklen: 4,
      tickcolor: LINE,
      automargin: true,
      title: { standoff: 8 },
    }, extra || {});
  }

  const MADE = {};
  const WIRED = {};
  const BUSY = {};

  /* Draw one chart in its container, replacing the previous drawing. Calls for
   * the same chart run in turn, so that a quick run of clicks never has two
   * drawings of one chart in flight at once. */
  function plot(id, traces, layout, config) {
    const el = $(id);
    if (!el) return Promise.resolve();
    const cfg = config || CFG;
    const call = () => (MADE[id]
      ? Plotly.react(el, traces, layout, cfg)
      : Plotly.newPlot(el, traces, layout, cfg));
    const run = () => call()
      .then(() => {
        MADE[id] = true;
        if (!WIRED[id] && WIRE[id]) {
          WIRED[id] = true;
          WIRE[id](el);
        }
      })
      .catch((err) => console.error(`chart ${id}: ${err && err.message ? err.message : err}`));
    const next = (BUSY[id] || Promise.resolve()).then(run, run);
    BUSY[id] = next;
    return next;
  }

  /* Handlers bound to each chart once it exists. */
  const WIRE = {};

  /* When a chart has nothing to show, the chart is hidden and a sentence takes
   * its place. */
  function emptyNote(id, text) {
    const el = $(id);
    if (!el) return;
    let note = el.parentElement.querySelector('.plot-empty');
    if (!text) {
      el.style.display = '';
      if (note) note.remove();
      return;
    }
    if (!note) {
      note = document.createElement('p');
      note.className = 'plot-empty';
      el.parentElement.appendChild(note);
    }
    note.textContent = text;
    el.style.display = 'none';
  }

  /* ------------------------------------------------------------ render cycle */

  /* The plain-HTML views are rebuilt at once, so the counts and tiles answer a
   * click before the charts redraw. Charts are then redrawn one per frame. */
  const CHARTS = {
    rank: drawRank,
    treemap: drawTreemap,
    map: drawMap,
    scatter: drawScatter,
    series: drawNdviSeries,
    heat: drawNdviHeat,
    crop: drawNdviCrop,
    weather: drawWeather,
    splom: drawSplom,
    corr: drawCorr,
    bars: drawScoreBars,
    cons: drawConsBars,
  };
  const CHART_ORDER = Object.keys(CHARTS);
  let pending = CHART_ORDER.slice();
  let frameQueued = false;

  function schedule(name) {
    const names = name ? [].concat(name) : CHART_ORDER;
    names.forEach((n) => {
      if (pending.indexOf(n) < 0) pending.push(n);
    });
    if (!frameQueued) {
      frameQueued = true;
      requestAnimationFrame(drawNextChart);
    }
  }

  function drawNextChart() {
    frameQueued = false;
    const name = pending.shift();
    if (!name) return;
    try {
      CHARTS[name]();
    } catch (err) {
      console.error(`redraw ${name}: ${err && err.message ? err.message : err}`);
    }
    /* More charts wait: ask for the next frame directly. Calling schedule()
     * here would put every chart back in the queue, and the page would never
     * stop redrawing. */
    if (pending.length) {
      frameQueued = true;
      requestAnimationFrame(drawNextChart);
    }
  }

  /* The controls are built again on every render, so the one that holds the
   * keyboard focus is about to be replaced and the focus would fall back to the
   * page. The control is found again by the data attributes it carries and the
   * focus moves to it. A control that has gone, as a removed filter tag has, is
   * replaced by the control that now holds its place. */
  function holdFocus(rebuild) {
    const el = document.activeElement;
    const data = el && el !== document.body && el.dataset && Object.keys(el.dataset).length
      ? Object.assign({}, el.dataset)
      : null;
    let box = null;
    let index = -1;
    if (data) {
      box = el.closest('[id]');
      if (box) index = Array.from(box.querySelectorAll('[data-act]')).indexOf(el);
    }
    rebuild();
    if (!data || document.contains(el)) return;
    const same = (e) => Object.keys(data).every((k) => e.dataset[k] === data[k]);
    const controls = Array.from(document.querySelectorAll('[data-act]'));
    let again = controls.find((e) => same(e) && !e.disabled);
    if (!again && box) {
      const now = document.getElementById(box.id);
      const kin = now ? Array.from(now.querySelectorAll('[data-act]')).filter((e) => !e.disabled) : [];
      if (kin.length) again = kin[Math.min(Math.max(index, 0), kin.length - 1)];
    }
    if (again) again.focus({ preventScroll: true });
  }

  function render() {
    computeScores();
    const list = keptFields();
    holdFocus(() => {
      htmlControls(list);
      htmlKpis(list);
      htmlSustain(list);
      htmlRotation(list);
      htmlQueries(list);
      htmlIssues(list);
      htmlSteppers();
      htmlTable(list);
      htmlRail(list);
      htmlZoomButtons();
      htmlWeatherPanels(list);
      htmlNotes(list);
    });
    schedule();
  }

  /* ------------------------------------------------------------ shared bits */

  /* The scores a band holds, in words. BANDS runs from the best band down: a
   * band runs from its own minimum up to one below the minimum of the band
   * above it, and the lowest band has no floor worth naming. */
  function bandRange(index) {
    const b = BANDS[index];
    if (index === 0) return `${b.min} or more`;
    if (index === BANDS.length - 1) return `below ${BANDS[index - 1].min}`;
    return `${b.min} to ${BANDS[index - 1].min - 1}`;
  }

  const BAND_SCALE = (function () {
    /* BANDS runs from the best band down, so each band covers the scores from
     * its own minimum up to the minimum of the band above it. */
    const stops = [];
    BANDS.forEach((b, i) => {
      const lo = i === BANDS.length - 1 ? 0 : b.min / 100;
      const hi = i === 0 ? 1 : BANDS[i - 1].min / 100;
      stops.push([lo, b.color], [hi, b.color]);
    });
    stops.sort((a, b) => a[0] - b[0]);
    return stops;
  })();

  function fieldHover(f, lines) {
    return [esc(f.label), `${esc(GROW_BY[f.grower].label)} · score ${f.score} (${f.band.name})`]
      .concat(lines || []).join('<br>');
  }

  /* A ring drawn around the selected point of a scatter chart. */
  function haloTrace(x, y, size) {
    return {
      type: 'scatter',
      mode: 'markers',
      x: [x],
      y: [y],
      marker: { symbol: 'circle-open', size: size + 9, color: ACCENT, line: { width: 3 } },
      hoverinfo: 'skip',
      showlegend: false,
    };
  }

  /* For tests and for anyone reading the page: the current state and helpers. */
  window.__fhd = {
    state: S,
    kept: () => keptFields().map((f) => f.key),
    weights: () => Object.assign({}, S.w),
    mapTraces: (mode) => mapTraces(mode || MAP.mode),
    render,
  };

  /* ------------------------------------------------------------ actions */

  const ACT = {
    /* Clicking the selected field again clears the selection. */
    select(key) {
      if (!BY[key]) return;
      remember();
      S.sel = S.sel === key ? null : key;
      render();
      if (S.sel) openRail();
    },
    deselect() {
      if (S.sel == null) return;
      remember();
      S.sel = null;
      render();
    },
    farm(id) {
      if (S.farm === id) return;
      remember();
      S.farm = id;
      render();
    },
    band(name) {
      remember();
      S.bands[name] = !S.bands[name];
      render();
    },
    query(id) {
      remember();
      S.query = S.query && S.query.id === id ? null : findQuery(id);
      render();
    },
    brush(box) {
      remember();
      S.brush = box || null;
      render();
    },
    /* Remove one filter from a tag. */
    off(kind, data) {
      const key = data.value;
      if (kind === 'farm') ACT.farm('all');
      else if (kind === 'band') ACT.band(key);
      else if (kind === 'query') ACT.query(S.query.id);
      else if (kind === 'brush') ACT.brush(null);
    },
    reset() {
      remember();
      S.farm = 'all';
      BANDS.forEach((b) => {
        S.bands[b.name] = true;
      });
      S.brush = null;
      S.query = null;
      render();
    },
    back() {
      const h = history.pop();
      if (!h) return;
      S.farm = h.farm;
      S.bands = h.bands;
      S.brush = h.brush;
      S.query = h.query;
      S.sel = h.sel;
      S.w = h.w;
      render();
    },
    weights(w) {
      remember();
      S.w = w;
      render();
    },
    step(key, data) {
      const direction = Number(data.dir);
      const i = LEVELS.indexOf(S.w[key]);
      const next = i + direction;
      if (next < 0 || next >= LEVELS.length) return;
      /* Always leave one indicator switched on. */
      if (LEVELS[next] === 0 && IK.every((k) => k === key || S.w[k] === 0)) {
        flash('At least one indicator must stay on.');
        return;
      }
      ACT.weights(Object.assign({}, S.w, { [key]: LEVELS[next] }));
    },
    preset(id) {
      const p = PRESETS.find((x) => x.id === id);
      if (!p) return;
      ACT.weights(p.weights());
    },
    axis(which, key) {
      S[which] = key;
      if (S.x === S.y) S.y = which === 'x' ? 'rel' : 'score';
      /* A box drawn for the old measures means nothing on the new ones. */
      S.brush = null;
      syncAxisSelects();
      render();
    },
    color(mode) {
      S.color = mode;
      drawScatter();
      holdFocus(htmlScatterCaption);
    },
    drag(mode) {
      S.drag = mode;
      const el = $('scatter');
      if (el && MADE.scatter) Plotly.relayout(el, { dragmode: mode }).catch(noop);
      holdFocus(htmlDragMode);
    },
    zoom(target) {
      zoomTo(target);
    },
    basemap(name) {
      /* The map is drawn again as for any other change, so that a basemap which
       * cannot be loaded is dealt with in the same way as on opening the page. */
      /* The basemap is asked for afresh, and a wait for another basemap ends
       * without effect. */
      MAP.issued = null;
      MAP.waitFor = '';
      MAP.base = name;
      MAP.style = name === 'plain' ? PLAIN_STYLE : name;
      MAP.lostBase = false;
      MAP.warned = false;
      drawMap();
      holdFocus(htmlBasemap);
    },
    wxyear(value) {
      S.wxYear = Number(value);
      holdFocus(htmlYearChips);
      htmlWeatherText();
      schedule(['weather']);
    },
    target(key) {
      S.target = key;
      $('target-word').textContent = MEASURES[key].label.toLowerCase();
      schedule(['corr']);
    },
    sort(key) {
      if (S.sort === key) S.dir = -S.dir;
      else {
        S.sort = key;
        S.dir = -1;
      }
      render();
    },
    csv() {
      downloadCsv();
    },
    rail() {
      toggleRail();
    },
  };

  function noop() {}

  /* The nearest element above `node` that carries an action, or none. */
  function acted(node) {
    let el = node;
    while (el && el !== document && !(el.dataset && el.dataset.act)) el = el.parentElement;
    return !el || el === document || !el.dataset ? null : el;
  }

  /* One listener for every control: elements carry data-act and data-key. */
  document.addEventListener('click', (ev) => {
    const el = acted(ev.target);
    const act = el && ACT[el.dataset.act];
    if (!act) return;
    ev.preventDefault();
    act(el.dataset.key, el.dataset, el);
  });

  /* Table rows and headings take the keyboard focus but are not buttons, so
   * Enter or the space bar gives them the same effect as a click. */
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const tag = ev.target && ev.target.tagName;
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    const el = acted(ev.target);
    if (!el || !ACT[el.dataset.act]) return;
    ev.preventDefault();
    el.click();
  });

  /* The note under the weight steppers: a standing message, replaced for a
   * moment by a warning. */
  let noteHTML = '';
  let flashTimer = 0;
  function setNote(html) {
    noteHTML = html;
    if (!flashTimer) $('weight-note').innerHTML = html;
  }
  function flash(text) {
    const el = $('weight-note');
    el.textContent = text;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashTimer = 0;
      el.innerHTML = noteHTML;
    }, 2600);
  }

  /* ------------------------------------------------------------ narrow-screen sheet */

  function narrow() {
    return window.matchMedia('(max-width: 1160px)').matches;
  }

  function toggleRail(force) {
    const rail = $('rail');
    const open = typeof force === 'boolean' ? force : !rail.classList.contains('open');
    rail.classList.toggle('open', open);
    $('rail-toggle').setAttribute('aria-expanded', String(open));
  }

  function openRail() {
    if (narrow()) toggleRail(true);
  }

  /* ------------------------------------------------------------ start */

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    buildStatic();
    render();
    let width = window.innerWidth;
    let resizeTimer = null;
    $('table').parentElement.addEventListener('scroll', tableEdge);
    window.addEventListener('resize', () => {
      if (!narrow()) toggleRail(false);
      /* The scatter places its labels from the chart's width, so it is drawn
       * again once the window has stopped changing width. */
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        schedule('scatter');
        if (fitOverview()) schedule('treemap');
      }, 250);
    });
  }

  /* ------------------------------------------------------------ HTML views */

  function htmlControls(list) {
    $('farms').innerHTML = [`<button type="button" data-act="farm" data-key="all" aria-pressed="${S.farm === 'all'}">All farms</button>`]
      .concat(GROW.map((g) => `<button type="button" data-act="farm" data-key="${esc(g.id)}" aria-pressed="${S.farm === g.id}">${esc(g.label)}</button>`))
      .join('');

    const count = {};
    BANDS.forEach((b) => {
      count[b.name] = 0;
    });
    F.forEach((f) => {
      if (farmOK(f)) count[f.band.name] += 1;
    });
    $('bands').innerHTML = BANDS.map((b, i) => {
      const on = S.bands[b.name] !== false;
      return `<button type="button" class="chip" data-act="band" data-key="${esc(b.name)}" aria-pressed="${on}" style="--c:${b.color}" title="${esc(b.name)}: score ${esc(bandRange(i))}. Click to show or hide these fields."><span class="sw"></span>${esc(b.name)}<span class="n">${count[b.name]}</span></button>`;
    }).join('');

    const acres = sum(list.map((f) => f.acres));
    const avg = list.length ? Math.round(mean(list.map((f) => f.score))) : null;
    $('status').innerHTML = `Showing <b>${list.length}</b> of ${F.length} fields · ${num(acres, 0)} acres${avg == null ? '' : ` · average score ${avg}`}`;

    const tags = [];
    if (S.farm !== 'all' && GROW_BY[S.farm]) tags.push({ kind: 'farm', label: `Farm: ${GROW_BY[S.farm].label}` });
    BANDS.forEach((b) => {
      if (S.bands[b.name] === false) tags.push({ kind: 'band', value: b.name, label: `Hidden: ${b.name}` });
    });
    if (S.brush) tags.push({ kind: 'brush', label: 'Box drawn on the chart' });
    if (S.query) tags.push({ kind: 'query', label: S.query.label });
    $('tags').innerHTML = tags.map((t) => `<span class="tag">${esc(t.label)}<button type="button" data-act="off" data-key="${t.kind}" data-value="${esc(t.value || '')}" aria-label="Remove filter: ${esc(t.label)}">×</button></span>`).join('');
    $('reset').disabled = !tags.length;
    $('back').disabled = !history.length;
  }

  function htmlKpis(list) {
    const n = list.length;
    const soil = IND.filter((i) => i.soil);
    const soilMax = sum(soil.map((i) => i.max));
    const soilGot = sum(list.map((f) => sum(soil.map((i) => f.pts[i.key]))));
    const avgScore = n ? Math.round(mean(list.map((f) => f.score))) : null;
    let low = list[0];
    let high = list[0];
    list.forEach((f) => {
      if (f.score < low.score) low = f;
      if (f.score > high.score) high = f;
    });
    const none = 'No field is in focus. Remove a filter to bring fields back.';
    const cards = [
      {
        color: ACCENT, k: 'Fields in focus', v: String(n), unit: `of ${F.length}`,
        s: `${num(sum(list.map((f) => f.acres)), 0)} acres`,
      },
      {
        color: avgScore == null ? FADED_TEXT : bandOfScore(avgScore).color, k: 'Field Health Score', v: avgScore == null ? '–' : String(avgScore), unit: 'average',
        s: n ? (n > 1 && low.score !== high.score ? `from ${low.score} (${esc(low.label)}) to ${high.score} (${esc(high.label)})` : `every field in focus scores ${low.score}`) : none,
      },
      {
        color: ICOL.ph, k: 'Soil health', v: n ? `${Math.round((100 * soilGot) / (n * soilMax))}%` : '–', unit: `of ${soilMax} soil points`,
        s: n ? `${num(mean(list.map((f) => f.raw.om)), 1)}% organic matter · pH ${num(mean(list.map((f) => f.raw.ph)), 2)} · ${num(mean(list.map((f) => f.raw.aws)), 1)} in water storage` : none,
      },
      {
        color: '#1a9850', k: 'Canopy: peak NDVI', v: n ? num(mean(list.map((f) => f.ndvi.peak)), 2) : '–', unit: 'average',
        s: n ? `${signed(mean(list.map((f) => f.ndvi.rel)), 1)}% against same-crop, same-year peers` : none,
      },
      {
        color: ICOL.precip, k: 'Season rain', v: n ? num(mean(list.map((f) => f.raw.precip)), 0) : '–', unit: 'mm',
        s: n ? 'May to September, per year; 350 to 550 mm earns full marks' : none,
      },
      {
        color: ICOL.heat, k: 'Hot days', v: n ? num(mean(list.map((f) => f.raw.heat)), 0) : '–', unit: 'per season',
        s: n ? 'above 32 °C, May to September; 5 or fewer earns full marks' : none,
      },
    ];
    $('kpis').innerHTML = cards.map((c) => `<div class="kpi em" style="--c:${c.color}"><p class="k">${c.k}</p><p class="v">${c.v}<small>${esc(c.unit)}</small></p><p class="s">${c.s}</p></div>`).join('');
  }

  function bandOfScore(score) {
    for (let i = 0; i < BANDS.length; i++) {
      if (score >= BANDS[i].min) return BANDS[i];
    }
    return BANDS[BANDS.length - 1];
  }

  /* The sustainability indicators: yes/no tests on the score's own points. A
   * tile doubles as a one-click filter for the fields that meet the test. */
  function htmlSustain(list) {
    const n = list.length;
    $('sustain').innerHTML = P.sustainability.map((t) => {
      const keys = {};
      t.keys.forEach((k) => {
        keys[k] = true;
      });
      const got = list.filter((f) => keys[f.key]).length;
      const on = !!S.query && S.query.id === `sust-${t.key}`;
      return `<button type="button" class="tile" data-act="query" data-key="sust-${esc(t.key)}" aria-pressed="${on}" title="Show only the fields that meet this indicator"><span class="k">${esc(t.label)}</span><span class="c">${esc(t.criterion)}</span><span class="bar"><i style="width:${n ? Math.round((100 * got) / n) : 0}%"></i></span><span class="n">${n ? `${got} of ${n} field${n === 1 ? '' : 's'} in focus` : 'no field in focus'}</span></button>`;
    }).join('');
  }

  function htmlRotation(list) {
    const rows = list.slice().sort(byOrder).map((f) => {
      const cells = ROTY.map((y, i) => {
        const crop = f.rot.crops[i];
        const kind = f.rot.kinds[i] || y.kind;
        return `<td>${crop ? `<span class="crop kind-${esc(kind)}" style="--c:${cropColor(crop)}" title="${esc(crop)} (${esc(kind)})">${esc(CROP_CODE[crop] || '?')}</span>` : '<span class="crop none" title="No crop record">–</span>'}</td>`;
      }).join('');
      return `<tr class="${S.sel === f.key ? 'sel' : ''}" data-act="select" data-key="${esc(f.key)}" tabindex="0"><td class="f">${esc(f.label)}</td>${cells}</tr>`;
    });
    $('rot').innerHTML = `<thead><tr><th>Field</th>${ROTY.map((y) => `<th>${y.year}<small>${esc(y.kind)}</small></th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>`;
    if (!list.length) $('rot').innerHTML += '<tfoot><tr><td colspan="9">No field is in focus.</td></tr></tfoot>';
  }

  /* One-click filters with the number of fields each would keep. */
  function htmlQueries(list) {
    const pool = F.filter(upstream);
    const groups = [];
    P.queries.forEach((q) => {
      let g = groups.find((x) => x.name === q.group);
      if (!g) {
        g = { name: q.group, items: [] };
        groups.push(g);
      }
      g.items.push(q);
    });
    const html = groups.map((g) => `<span class="lbl">${esc(g.name)}</span>${g.items.map((q) => {
      const keys = {};
      q.keys.forEach((k) => {
        keys[k] = true;
      });
      const n = pool.filter((f) => keys[f.key]).length;
      const on = !!S.query && S.query.id === q.id;
      return `<button type="button" class="qchip" data-act="query" data-key="${esc(q.id)}" aria-pressed="${on}">${esc(q.label)}<span class="n">${n}</span></button>`;
    }).join('')}`).join('');
    $('queries').innerHTML = html || '<p class="note" style="margin:0">No one-click filter separates these fields.</p>';
  }

  /* Flagged issues, grouped by issue. Each group ends in a decision.
   *
   * A group is formed by the title of a flag and not by the indicator that
   * raised it. One indicator can raise issues that need opposite advice: the
   * drainage indicator flags wet soil as "Slow drainage" and droughty ground
   * as "Rapidly drained soil". Grouped by indicator, a card took its text from
   * the first flag it met and then gave that advice to every field it listed. */
  function htmlIssues(list) {
    const found = {};
    list.forEach((f) => {
      f.alerts.forEach((a) => {
        const g = found[a.title] || (found[a.title] = { code: a.code, note: a.level === 'note', title: a.title, prompt: a.prompt, action: a.action, items: [] });
        g.items.push({ f, level: a.level, detail: a.detail });
      });
    });
    const levelOrder = { high: 0, medium: 1, note: 2 };
    /* The cards keep the order of the indicators. Where one indicator raises
     * two issues, the one on more fields comes first. */
    const order = (g) => {
      const i = IK.indexOf(g.code);
      return i < 0 ? IK.length : i;
    };
    const cards = Object.keys(found).map((t) => found[t]).sort((a, b) => order(a) - order(b) || b.items.length - a.items.length);
    if (!cards.length) {
      $('issues').innerHTML = '<p class="plot-empty">No flagged issues among the fields in focus.</p>';
      return;
    }
    $('issues').innerHTML = cards.map((g) => {
      g.items.sort((a, b) => levelOrder[a.level] - levelOrder[b.level] || byScore(a.f, b.f));
      const high = g.items.filter((it) => it.level === 'high').length;
      const medium = g.items.filter((it) => it.level === 'medium').length;
      const top = g.note ? 'note' : high ? 'high' : 'medium';
      const tally = g.note ? `${fieldsWord(g.items.length)} with a spread worth a look` : [high ? `high on ${fieldsWord(high)}` : '', medium ? `medium on ${fieldsWord(medium)}` : ''].filter(Boolean).join(' · ');
      const chips = g.items.map((it) => `<button type="button" class="fchip${S.sel === it.f.key ? ' sel' : ''}" data-act="select" data-key="${esc(it.f.key)}" title="${esc(it.detail)}"><span>${esc(it.f.label)}</span><span class="lv">${it.level === 'high' ? 'High' : it.level === 'medium' ? 'Medium' : 'Look'}</span></button>`).join('');
      return `<article class="issue lvl-${top}" style="--c:${top === 'high' ? '#d73027' : top === 'medium' ? '#e08a2c' : '#5c6b7a'}">
        <div class="head"><h3>${esc(g.title)}</h3><span class="cnt">${tally}. Click a field for its evidence.</span></div>
        ${g.note ? '' : `<p class="resp"><b>Suggested response.</b> ${esc(g.action)}</p><p class="decide"><b>Decision left with the grower.</b> ${esc(g.prompt)}</p>`}
        <div class="fields">${chips}</div>
      </article>`;
    }).join('');
  }

  function sameWeights(w) {
    return IK.every((k) => w[k] === S.w[k]);
  }

  function defaultWeights() {
    const w = {};
    IK.forEach((k) => {
      w[k] = 1;
    });
    return w;
  }

  function htmlSteppers() {
    const list = keptFields();
    const total = sum(IK.map((k) => IMAX[k] * S.w[k]));
    $('steppers').innerHTML = IND.map((i) => {
      const idx = LEVELS.indexOf(S.w[i.key]);
      const share = total ? Math.round((100 * IMAX[i.key] * S.w[i.key]) / total) : 0;
      const avg = list.length ? mean(list.map((f) => f.pts[i.key])) : null;
      return `<div class="step${S.w[i.key] !== 1 ? ' changed' : ''}"><span class="sw" style="--c:${ICOL[i.key]}"></span>
        <span><span class="nm">${esc(i.short)}</span> <span class="ds">up to ${i.max} points · ${avg == null ? '–' : `${avg.toFixed(1)} earned on average`}<br>${share}% of the score</span></span>
        <span class="ctl"><button type="button" data-act="step" data-key="${i.key}" data-dir="-1" aria-label="Give ${esc(i.short)} less weight"${idx === 0 ? ' disabled' : ''}>−</button><output aria-label="Weight of ${esc(i.short)}">${LEVEL_TEXT[idx]}</output><button type="button" data-act="step" data-key="${i.key}" data-dir="1" aria-label="Give ${esc(i.short)} more weight"${idx === LEVELS.length - 1 ? ' disabled' : ''}>+</button></span></div>`;
    }).join('');
    $('presets').innerHTML = PRESETS.map((p) => `<button type="button" data-act="preset" data-key="${p.id}" aria-pressed="${sameWeights(p.weights())}">${p.label}</button>`).join('');
    setNote(IK.every((k) => S.w[k] === 1)
      ? ''
      : 'Weights are changed. Scores, bands, chips and rankings on this page now use them. The written findings and the CSV file written next to this page describe the balanced score (every weight ×1). Flagged issues use fixed thresholds and do not move.');
  }

  /* ------------------------------------------------------------ table */

  const COLUMNS = [
    /* A swatch in the first column names the farm, so the farm needs no column
     * of its own and the table stays as narrow as it can. */
    { key: 'label', head: 'Field', left: true, text: (f) => `<span class="farm" style="background:${GROW_BY[f.grower].color}" title="Farm: ${esc(GROW_BY[f.grower].label)}"></span><b>${esc(f.label)}</b>`, value: (f) => LABEL_RANK[f.key] },
    { key: 'crop', head: 'Latest crop', left: true, text: (f) => (f.crop ? `${esc(f.crop)} <span class="muted">${f.cropYear || ''}</span>` : '–'), value: (f) => f.crop || '' },
    { key: 'acres', head: 'Acres', text: (f) => num(f.acres, 0), value: (f) => f.acres },
    { key: 'score', head: 'Score', text: (f) => `<b>${f.score}</b>`, value: (f) => f.score },
    { key: 'band', head: 'Band', left: true, text: (f) => `<span class="band"><i style="--c:${f.band.color}"></i>${esc(f.band.name)}</span>`, value: (f) => f.score },
    { key: 'aws', head: 'Water in', text: (f) => num(f.raw.aws, 1), value: (f) => f.raw.aws },
    { key: 'om', head: 'Organic %', text: (f) => num(f.raw.om, 1), value: (f) => f.raw.om },
    { key: 'ph', head: 'pH', text: (f) => num(f.raw.ph, 2), value: (f) => f.raw.ph },
    { key: 'drain', head: 'Drainage', left: true, text: (f) => esc(rawText(f, 'drain')), value: (f) => f.pts.drain },
    { key: 'heat', head: 'Hot days', text: (f) => num(f.raw.heat, 0), value: (f) => f.raw.heat },
    { key: 'precip', head: 'Rain mm', text: (f) => num(f.raw.precip, 0), value: (f) => f.raw.precip },
    { key: 'rot', head: 'Rotation', text: (f) => esc(rawText(f, 'rot')), value: (f) => f.pts.rot },
    { key: 'slope', head: 'Slope %', text: (f) => num(f.raw.slope, 1), value: (f) => f.raw.slope },
    /* The peak and its difference from same-crop peers share one column. */
    { key: 'peak', head: 'Peak NDVI', text: (f) => `${num(f.ndvi.peak, 3)}${f.ndvi.rel == null ? '' : ` <span class="muted" title="Difference from the average peak of fields that grew the same crop in the same year">${signed(f.ndvi.rel, 1)}%</span>`}`, value: (f) => f.ndvi.peak },
    { key: 'cons', head: 'Priority', text: (f) => num(f.cons.total, 0), value: (f) => f.cons.total },
  ];

  function htmlTable(list) {
    const col = COLUMNS.find((c) => c.key === S.sort) || COLUMNS[4];
    const dir = S.dir;
    /* A direction of -1 puts the smallest value first; the arrow in the
     * heading says the same. */
    const rows = list.slice().sort((a, b) => {
      const va = col.value(a);
      const vb = col.value(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = va < vb ? -1 : va > vb ? 1 : 0;
      return c * -dir || byOrder(a, b);
    });
    const head = COLUMNS.map((c) => `<th scope="col" data-act="sort" data-key="${c.key}" tabindex="0" aria-sort="${S.sort === c.key ? (dir < 0 ? 'ascending' : 'descending') : 'none'}" title="Sort by ${esc(c.head)}">${c.head}${S.sort === c.key ? `<span class="arr">${dir < 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('');
    const body = rows.map((f) => `<tr class="${S.sel === f.key ? 'sel' : ''}" data-act="select" data-key="${esc(f.key)}" tabindex="0">${COLUMNS.map((c) => `<td>${c.text(f)}</td>`).join('')}</tr>`).join('');
    $('table').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${COLUMNS.length}">No field is in focus.</td></tr>`}</tbody>`;
    $('fields-sub').textContent = `${fieldsWord(list.length)} of ${F.length}. Click a row to select a field; click a heading to sort.`;
    tableEdge();
  }

  /* Shows or hides the shadow that marks columns lying beyond the right edge
   * of the table. */
  function tableEdge() {
    const wrap = $('table').parentElement;
    wrap.classList.toggle('more', wrap.scrollWidth > wrap.clientWidth + 1 && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 1);
  }

  /* ------------------------------------------------------------ field profile */

  function kv(label, value) {
    return `<tr><td>${label}</td><td>${value}</td></tr>`;
  }

  function htmlRail(list) {
    const el = $('rail-body');
    const f = S.sel ? BY[S.sel] : null;
    if (!f) {
      const ranked = list.slice().sort(byScore);
      el.innerHTML = `<h3>No field selected</h3>
        <p class="empty" style="margin-top:6px">Click a field in any chart, row or list to read its profile, the numbers behind its score and its flagged issues.</p>
        <h3 style="margin-top:16px">Fields in focus</h3>
        <p class="note">Lowest score first. Click to select.</p>
        <ul class="list">${ranked.map((x) => `<li><button type="button" data-act="select" data-key="${esc(x.key)}"><span><i class="sw" style="background:${x.band.color}"></i>${esc(x.label)}</span><span class="sc">${x.score}</span></button></li>`).join('') || '<li><p class="note">No field is in focus.</p></li>'}</ul>`;
      return;
    }

    const balanced = sum(IK.map((k) => f.pts[k]));
    const parts = IND.map((i) => `<div class="ind${f.pts[i.key] < i.max ? ' lost' : ''}">
        <div class="top"><b>${esc(i.short)}</b><span>${f.pts[i.key]} of ${i.max}${S.w[i.key] !== 1 ? ` × ${S.w[i.key]}` : ''}</span></div>
        <div class="bar"><i style="width:${Math.round((100 * f.pts[i.key]) / i.max)}%;--c:${ICOL[i.key]}"></i></div>
        <div class="ds">${esc(rawText(f, i.key))}</div>
      </div>`).join('');

    const recordYears = ROTY.filter((y) => y.kind === 'record');
    const peakYears = NDVIY.filter((y) => f.ndvi.peaks[y] != null);
    const peers = f.ndvi.rel == null ? '–' : `${signed(f.ndvi.rel, 1)}% (${f.ndvi.rel >= 0.05 ? 'above' : f.ndvi.rel <= -0.05 ? 'below' : 'in line with'} the average field growing the same crop in the same year)`;

    el.innerHTML = `<div class="headrow"><h3>${esc(f.label)}</h3><button type="button" class="dsel" data-act="deselect">Clear selection</button></div>
      <p class="where">${esc(GROW_BY[f.grower].label)}${f.county ? ` · ${esc(f.county)} County` : ''} · ${num(f.acres, 0)} acres${f.crop ? ` · ${esc(f.crop)} in ${f.cropYear}` : ''}</p>
      <div class="bigscore"><span class="n">${f.score}</span><span class="b" style="--c:${f.band.color};color:${BAND_TEXT[f.band.color]}">${esc(f.band.name)}</span></div>
      <p class="base">${IK.every((k) => S.w[k] === 1) ? 'Field Health Score, 0 to 100.' : `With the changed weights. Balanced score: ${balanced} (${esc(bandOfScore(balanced).name)}).`}</p>
      ${kept(f) ? '' : '<p class="notice">This field is filtered out at the moment: it is greyed out in the charts and counted nowhere.</p>'}
      <h4 style="margin-top:12px">Score by indicator</h4>${parts}
      <h4 style="margin-top:14px">Soil and site</h4>
      <table class="kv">
        ${kv('Soil series (dominant)', esc(f.soil.dominant || '–'))}
        ${kv('Drainage class', esc(f.raw.drain || 'not reported'))}
        ${kv('Erosion risk', esc(f.soil.erosion || '–'))}
        ${kv('Clay · sand', `${num(f.soil.clay, 1)}% · ${num(f.soil.sand, 1)}%`)}
        ${kv('Cation exchange', f.soil.cec == null ? '–' : `${num(f.soil.cec, 1)} meq/100 g`)}
        ${kv('Elevation', f.soil.elev && f.soil.elev[0] != null ? `${num(f.soil.elev[0], 0)} to ${num(f.soil.elev[1], 0)} m` : '–')}
        ${kv('Median slope', `${num(f.raw.slope, 1)}%`)}
        ${kv('Longest run of one crop', esc(rawText(f, 'rot')) + (f.raw.repeat ? ` (${esc(f.raw.repeat)})` : ''))}
      </table>
      <h4>Canopy</h4>
      <table class="kv">
        ${kv('Peak NDVI', f.ndvi.peak == null ? '–' : `${num(f.ndvi.peak, 3)} over ${peakYears.join(', ')}`)}
        ${kv('Same-crop peers', peers)}
        ${kv('Unevenness at peak canopy', f.ndvi.cv == null ? '–' : num(f.ndvi.cv, 3))}
      </table>
      <h4>Weather</h4>
      <table class="kv">
        ${kv('Season rain, May to September', `${num(f.raw.precip, 0)} mm per year`)}
        ${kv('Days above 32 °C', `${num(f.raw.heat, 0)} per season`)}
      </table>
      <h4>Conservation Priority Score: ${f.cons.total} of 100</h4>
      <p class="note">${CONS.filter((c) => f.cons[c.key] > 0).map((c) => `${esc(c.name)} ${f.cons[c.key]}`).join(' · ') || 'No factor adds points.'}</p>
      <h4>Flagged issues</h4>
      ${f.alerts.length ? f.alerts.map((a) => `<article class="issue lvl-${a.level}" style="--c:${a.level === 'high' ? '#d73027' : a.level === 'medium' ? '#e08a2c' : '#5c6b7a'}">
        <div class="head"><h4>${esc(a.title)}</h4><span class="cnt">${a.level === 'high' ? 'High priority' : a.level === 'medium' ? 'Medium priority' : 'Worth a look'}</span></div>
        <p class="resp"><b>What was measured.</b> ${esc(a.detail)}</p>
        <p class="resp"><b>Suggested response.</b> ${esc(a.action)}</p>
        <p class="decide"><b>Decision left with the grower.</b> ${esc(a.prompt)}</p>
      </article>`).join('') : '<p class="note">No indicator of this field loses enough points to be flagged.</p>'}`;
  }

  /* ------------------------------------------------------------ weather panels */

  let weatherPanels = '';

  function farmsInFocus() {
    return GROW.filter((g) => (S.farm === 'all' || S.farm === g.id) && F.some((f) => f.grower === g.id && kept(f)));
  }

  /* One small chart per farm. The containers are rebuilt only when the set of
   * farms in focus changes, so the charts themselves can be updated in place. */
  function htmlWeatherPanels(list) {
    const farms = farmsInFocus();
    const ids = farms.map((g) => `wx-${g.id.replace(/[^a-zA-Z0-9]/g, '-')}`);
    const signature = ids.join(',');
    if (signature !== weatherPanels) {
      weatherPanels = signature;
      ids.forEach((id) => {
        MADE[id] = false;
      });
      $('wx-panels').innerHTML = farms.map((g, i) => `<div class="wx-panel"><h3>${esc(g.label)}</h3><p class="sub" id="wxsub-${ids[i]}"></p><div class="plot" id="${ids[i]}" style="height:250px"></div></div>`).join('')
        || '<p class="plot-empty">No farm has a field in focus.</p>';
    }
    farms.forEach((g, i) => {
      const mine = list.filter((f) => f.grower === g.id);
      const el = $(`wxsub-${ids[i]}`);
      if (el) el.textContent = `${fieldsWord(mine.length)} of ${g.fields}${mine.length === 1 ? ` (${mine[0].label})` : ''} · ${mine.length ? num(mean(mine.map((f) => f.raw.precip)), 0) + ' mm season rain · ' + num(mean(mine.map((f) => f.raw.heat)), 0) + ' hot days' : ''}`;
    });
    htmlWeatherText();
  }

  function htmlWeatherText() {
    const years = WXY.join(', ').replace(/, (\d+)$/, ' and $1');
    const when = S.wxYear ? `in ${S.wxYear}` : `averaged over ${years}`;
    $('weather-sub').textContent = `NASA POWER daily weather for ${years}. Bars are monthly rain and lines are mean temperature, ${when}, averaged over the fields of each farm that are in focus. The shaded months, May to September, are the season the score uses.`;
    $('gdd-cap').textContent = `Corn growing degree days from 1 April, counted with the 86/50 °F method, ${when}. One line per field in focus; a steeper line means faster crop development.`;
  }

  /* ------------------------------------------------------------ captions that depend on state */

  function colorLegend(mode) {
    const items = mode === 'farm'
      ? GROW.map((g) => [g.color, g.label])
      : mode === 'crop'
        ? P.crops.map((c) => [c.color, c.name])
        : BANDS.map((b) => [b.color, b.name]);
    return items.map(([color, label]) => `<span class="cl"><i class="sw" style="background:${color}"></i>${esc(label)}</span>`).join('');
  }

  function htmlScatterCaption() {
    const pos = positions(S.x, S.y);
    const missing = keptFields().filter((f) => !pos[f.key]).length;
    $('scatter-cap').innerHTML = `Colour is the ${S.color === 'band' ? 'health band' : S.color === 'farm' ? 'farm' : 'latest crop'}: ${colorLegend(S.color)}. `
      + 'With <b>Draw a box</b>, drag a box to keep only the fields inside it; double-click the chart to remove the box. '
      + '<b>Move around</b> pans and <b>Zoom</b> zooms; double-click returns to the full range. '
      + 'Fields that share both values are nudged apart vertically.'
      + (missing ? ` ${fieldsWord(missing)} in focus ${missing === 1 ? 'has' : 'have'} no value for one of these measures and ${missing === 1 ? 'is' : 'are'} not shown.` : '');
  }

  function htmlDragMode() {
    $('dragmode').innerHTML = [['select', 'Draw a box'], ['pan', 'Move around'], ['zoom', 'Zoom']].map(([id, label]) => `<button type="button" data-act="drag" data-key="${id}" aria-pressed="${S.drag === id}">${label}</button>`).join('');
  }

  function htmlBasemap() {
    $('basemap').innerHTML = BASEMAPS.map(([id, label]) => `<button type="button" data-act="basemap" data-key="${id}" aria-pressed="${MAP.base === id}">${label}</button>`).join('');
  }

  function htmlZoomButtons() {
    const items = [['all', 'All fields']].concat(GROW.map((g) => [g.id, g.label])).concat([[S.sel ? 'field' : '', 'Selected field']]);
    $('zoomto').innerHTML = items.filter(([id]) => id).map(([id, label]) => `<button type="button" data-act="zoom" data-key="${esc(id)}">${esc(label)}</button>`).join('');
  }

  function htmlYearChips() {
    const items = [[0, 'Average year']].concat(WXY.map((y) => [y, String(y)]));
    $('wxyears').innerHTML = `<span class="lbl">Show</span>${items.map(([y, label]) => `<button type="button" class="qchip" data-act="wxyear" data-key="${y}" aria-pressed="${S.wxYear === y}">${label}</button>`).join('')}`;
  }

  function htmlNotes(list) {
    $('findings-note').textContent = `Written for all ${F.length} fields from the balanced score; it does not follow the filters. The tiles above do.`;
    $('splom-cap').textContent = `${fieldsWord(list.length)} in focus, each one point. Faded points are filtered out. Click a point to select its field.`;
    $('scorebars-cap').textContent = `${fieldsWord(list.length)} in focus, lowest score at the bottom. Each coloured segment is an indicator's share of the weighted score; the number in it is the points earned.`;
    $('rank-cap').textContent = `Every field, lowest score at the top, so the fields that need attention are read first. Each bar is the field's health band and the dotted lines mark where the bands begin. `
      + `${list.length < F.length ? 'Grey bars are filtered out at the moment. ' : ''}Click a bar to select the field.`;
    $('ndvi-heat-cap').textContent = `One column for each field in focus and one row for each year. The colour is the field's peak canopy NDVI that year (90th percentile of June to September scenes): a pale row is a poor season for every field, and a pale column is a field behind in most years. `
      + 'The letter is the crop of that year (C corn, S soybeans): bold where the crop record holds it, italic where the crop was expected or reported later. '
      + 'Click a column to select its field.';
    htmlSplomLegend(list);
    htmlMoreTexts(list);
  }

  /* ------------------------------------------------------------ written once */

  function buildStatic() {
    /* Captions written here already ask which fields are in focus. */
    computeScores();
    $('findings').innerHTML = P.meta.findings.map((line) => `<li>${esc(line)}</li>`).join('');

    const years = WXY.join(' to ');
    const record = ROTY.filter((y) => y.kind === 'record').map((y) => y.year);
    const recordText = record.length > 1 ? `${record[0]} to ${record[record.length - 1]}` : String(record[0]);
    $('sources').innerHTML = [
      `Field boundaries, acres and the latest crop: USDA NASS Crop Sequence Boundaries (FIBOA <code>us-usda-cropland</code> collection).`,
      `Soil (water storage, organic matter, pH, drainage class, texture): USDA-NRCS SSURGO, weighted by each map unit's share of the field.`,
      `Crop history ${esc(recordText)}: USDA NASS Cropland Data Layer.`,
      `Weather ${esc(years)}: NASA POWER, daily values at each field.`,
      `Slope and elevation: USGS 3DEP one-metre elevation (The National Map).`,
      `NDVI: Landsat 8 and 9 (collection 2, level 2) and Sentinel-2 (level 2A) scenes from Microsoft Planetary Computer.`,
      `Basemap tiles: CARTO and OpenStreetMap contributors; tiles load only when the page is online, and without a basemap the map falls back to a plain background. Field shapes are stored in this file.`,
    ].map((line) => `<li>${line}</li>`).join('');
    $('credits').innerHTML = `The layout follows Ben Shneiderman's visual information-seeking mantra: <em>overview first, zoom and filter, then details on demand</em>. ` +
      `The acreage treemap, the box-drawn filter with an instant field count, the aligned crop timeline and the field profile are applications of his work at the University of Maryland ` +
      `(<a href="https://www.cs.umd.edu/~ben/papers/Shneiderman1996eyes.pdf">task by data type</a>, ` +
      `<a href="http://www.cs.umd.edu/hcil/trs/93-14/93-14.html">dynamic queries</a>, ` +
      `<a href="https://www.cs.umd.edu/hcil/treemap/">treemaps</a>, ` +
      `<a href="https://www.cs.umd.edu/hcil/lifelines/">LifeLines</a>). ` +
      `Issues end with a decision for the grower, following the human-centred AI view that automation should inform while people stay in control ` +
      `(<a href="https://hcil.umd.edu/human-centered-ai/">Human-Centered AI</a>).`;
    $('skipped').textContent = P.meta.skipped.length
      ? `Farms left out because an input is missing: ${P.meta.skipped.join('; ')}.`
      : 'Every farm with a growers folder is included.';
    $('footer-stamp').textContent = `Generated ${P.meta.generated}. Scores are computed from the sources above; thresholds are listed in the Method section.`;

    $('band-legend').innerHTML = BANDS.map((b, i) => `<span><i class="sw" style="background:${b.color}"></i>${esc(b.name)} (${esc(bandRange(i))})</span>`).join('');
    $('rotlegend').innerHTML = P.crops.map((c) => `<span><span class="crop" style="--c:${c.color}">${esc(CROP_CODE[c.name])}</span> ${esc(c.name)}</span>`).join('')
      + ['record', 'predicted', 'reported'].filter((k) => ROTY.some((y) => y.kind === k)).map((k) => `<span><span class="crop kind-${k}" style="--c:#7c8894">${k === 'record' ? 'r' : k === 'predicted' ? 'p' : 'b'}</span> ${k} year</span>`).join('');
    const kindNote = ROTY.filter((y, i) => ROTY.findIndex((z) => z.kind === y.kind) === i).map((y) => {
      if (y.kind === 'record') return `Years marked record (${recordText}) come from the crop-history table`;
      if (y.kind === 'predicted') return `${y.year} is the pipeline's expectation for the next crop, not an observation`;
      return `${y.year} is the crop carried by the field boundary record`;
    });
    $('rot-sub').textContent = `${kindNote.join('; ')}. Click a row to select a field.`;

    $('xaxis').innerHTML = MEASURE_KEYS.map((k) => `<option value="${k}"${S.x === k ? ' selected' : ''}>${esc(MEASURES[k].label)}</option>`).join('');
    $('yaxis').innerHTML = MEASURE_KEYS.map((k) => `<option value="${k}"${S.y === k ? ' selected' : ''}>${esc(MEASURES[k].label)}</option>`).join('');
    $('colorby').innerHTML = [['band', 'Health band'], ['farm', 'Farm'], ['crop', 'Latest crop']].map(([k, label]) => `<option value="${k}"${S.color === k ? ' selected' : ''}>${label}</option>`).join('');
    $('target').innerHTML = ['rel', 'peak', 'score', 'cons'].map((k) => `<option value="${k}"${S.target === k ? ' selected' : ''}>${esc(MEASURES[k].label)}</option>`).join('');
    $('target-word').textContent = MEASURES[S.target].label.toLowerCase();

    $('xaxis').addEventListener('change', (ev) => ACT.axis('x', ev.target.value));
    $('yaxis').addEventListener('change', (ev) => ACT.axis('y', ev.target.value));
    $('colorby').addEventListener('change', (ev) => ACT.color(ev.target.value));
    $('target').addEventListener('change', (ev) => ACT.target(ev.target.value));

    $('rail-toggle').addEventListener('click', () => ACT.rail());
    /* Enter and the space bar on a focused row or heading are handled by one
     * key listener beside the click listener, next to the other page-wide
     * listeners. */

    buildRules();
    buildMethodText();
    htmlDragMode();
    htmlBasemap();
    htmlYearChips();
    htmlScatterCaption();
    htmlWeatherText();

    const consNote = $('cons-note');
    consNote.textContent = 'The Conservation Priority Score adds points for conditions that conservation effort can improve or that make a field fragile: '
      + CONS.map((c) => `${c.name.toLowerCase()} (up to ${c.max})`).join(', ') + '. A field with more points has more reason to be visited first.';
    $('ndvi-crop-cap').textContent = `Each point is one field in one year of the crop record (${recordText}). The box spans the middle half of the points; the line inside it is the median.`;
  }

  function buildRules() {
    const rows = (items) => items.map((item, n) => {
      const cells = item.rule.split(' · ').map((cell) => {
        const cut = cell.lastIndexOf(': ');
        return cut < 0 ? [cell, ''] : [cell.slice(0, cut), cell.slice(cut + 2)];
      });
      return cells.map(([cond, pts], i) => `<tr>${i === 0 ? `<td rowspan="${cells.length}" style="--c:${ICOL[item.key]}"><b>${esc(item.name)}</b><br><span class="why">${esc(item.why)}</span></td>` : ''}<td>${esc(cond)}</td><td class="pt">${esc(pts)}</td></tr>`).join('');
    }).join('');
    const head = `<thead><tr><th>Indicator</th><th>Condition</th><th>Points</th></tr></thead>`;
    $('rules').innerHTML = `
      <div><h4>Field Health Score: indicator thresholds</h4>
        <table class="rules">${head}<caption>Points are added over the eight indicators, 100 in total with the balanced weights.</caption><tbody>${rows(IND)}</tbody></table></div>
      <div><h4>Conservation Priority Score: factor thresholds</h4>
        <table class="rules">${head}<caption>Points are added over the five factors, 100 in total. Unlike the health score, more points mean more need.</caption><tbody>${rows(CONS)}</tbody></table></div>`;
  }

  /* ------------------------------------------------------------ presets */

  const PRESETS = [
    {
      id: 'balanced', label: 'Balanced', weights: defaultWeights,
    },
    {
      id: 'soil', label: 'Soil first',
      weights: () => {
        const w = defaultWeights();
        IND.filter((i) => i.soil).forEach((i) => {
          w[i.key] = 2;
        });
        return w;
      },
    },
    {
      id: 'weather', label: 'Weather first',
      weights: () => {
        const w = defaultWeights();
        w.heat = 3;
        w.precip = 2;
        w.aws = 2;
        return w;
      },
    },
  ];

  /* ------------------------------------------------------------ overview: the ranking */

  /* Pixels given to one field in the ranking, and the height of the whole
   * chart: a row per field under a top margin that holds the band names. */
  const RANK_ROW = 17;
  function rankHeight(rows) {
    return `${Math.max(200, rows * RANK_ROW + 76)}px`;
  }

  /* Every field as one bar, the lowest score at the top, so the fields that
   * need attention are read first. The bar is the field's health band and the
   * dotted lines are the band thresholds. A field filtered out at the moment
   * stays in place, grey. A click selects the field and every other view
   * follows. */
  function drawRank() {
    const el = $('rank');
    if (!el) return;
    emptyNote('rank', null);
    const rows = F.slice().sort((a, b) => a.score - b.score || byLabel(a, b));
    const chosen = S.sel ? rows.findIndex((f) => f.key === S.sel) : -1;
    el.style.height = rankHeight(rows.length);
    if (fitOverview() && MADE.treemap) schedule('treemap');

    const shapes = [];
    if (chosen >= 0) {
      /* A pale band behind the selected field's row. */
      shapes.push({
        type: 'rect', xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: chosen - 0.5, y1: chosen + 0.5,
        fillcolor: 'rgba(31,95,153,0.09)', line: { width: 0 }, layer: 'below',
      });
    }
    const notes = [];
    BANDS.forEach((b) => {
      if (!b.min) return;
      shapes.push({
        type: 'line', xref: 'x', yref: 'paper', x0: b.min, x1: b.min, y0: 0, y1: 1,
        layer: 'above', line: { color: '#aeb8c2', width: 1, dash: 'dot' },
      });
      notes.push({
        xref: 'x', yref: 'paper', x: b.min, y: 1, xanchor: 'left', yanchor: 'bottom', yshift: 3,
        showarrow: false, text: `<b>${esc(b.name)}</b> from ${b.min}`,
        font: { family: FONT, size: 10, color: MUTED },
      });
    });

    plot('rank', [{
      type: 'bar',
      orientation: 'h',
      y: rows.map((f) => f.label),
      x: rows.map((f) => f.score),
      customdata: rows.map((f) => [
        f.label,
        `${GROW_BY[f.grower].label} · ${f.band.name}`,
        f.acres,
        f.crop ? `${f.crop} in ${f.cropYear}` : 'no crop record',
        kept(f) ? '' : '<br>Filtered out at the moment',
      ]),
      marker: {
        color: rows.map((f) => (kept(f) ? f.band.color : FADED)),
        line: { width: rows.map((f) => (S.sel === f.key ? 2.5 : 0)), color: ACCENT },
      },
      text: rows.map((f) => String(f.score)),
      textposition: 'outside',
      textfont: { family: FONT, size: 12, color: INK },
      cliponaxis: false,
      hovertemplate: '<b>%{customdata[0]}</b> · %{customdata[1]}<br>Field Health Score %{x} of 100<br>'
        + '%{customdata[2]:,.0f} acres · %{customdata[3]}%{customdata[4]}<extra></extra>',
    }], baseLayout({
      margin: { l: 56, r: 40, t: 30, b: 46 },
      xaxis: axis({
        /* The scale starts lower only when a score goes below 40. */
        range: [Math.min(40, Math.floor((Math.min(...rows.map((f) => f.score)) - 1) / 10) * 10), 100],
        dtick: 10, title: { text: 'Field Health Score' },
      }),
      yaxis: axis({
        type: 'category', categoryorder: 'array', categoryarray: rows.map((f) => f.label),
        autorange: 'reversed', tickfont: { size: 11 },
      }),
      bargap: 0.38,
      shapes,
      annotations: notes,
    }));
  }

  WIRE.rank = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.y && KEY_OF_LABEL[pt.y]) ACT.select(KEY_OF_LABEL[pt.y]);
    });
  };

  /* The treemap stands beside the ranking and takes the height that lets the
   * two figures end together. Returns true when the height was changed and the
   * chart must be drawn again. */
  function fitOverview() {
    const box = $('rank');
    const el = $('treemap');
    if (!box || !el) return false;
    const cap = el.parentElement.querySelector('figcaption');
    const capHeight = cap ? cap.getBoundingClientRect().height : 40;
    const want = Math.max(360, Math.ceil(box.parentElement.getBoundingClientRect().height - capHeight - 2));
    if (el.dataset.fit === String(want)) return false;
    el.dataset.fit = String(want);
    el.style.height = `${want}px`;
    return true;
  }

  /* ------------------------------------------------------------ overview: acreage treemap */

  /* Tile area is acreage. Farm tiles hold their fields, so the reader compares
   * fields within a farm and farms with each other at a glance; tile colour is
   * the health band. A click on a farm tile keeps that farm, a click on a field
   * tile selects it, so every other view follows. */
  function drawTreemap() {
    const ids = ['root'];
    const labels = ['All fields'];
    const parents = [''];
    const values = [sum(F.map((f) => f.acres))];
    const colors = ['#eef1f4'];
    const texts = [`${fieldsWord(F.length)}, ${num(values[0], 0)} acres`];
    const notes = [`all ${fieldsWord(F.length)}`];
    const fonts = [MUTED];
    const edgeWidth = [1];
    const edgeColor = ['#ffffff'];

    GROW.forEach((g) => {
      const mine = F.filter((f) => f.grower === g.id);
      const acres = sum(mine.map((f) => f.acres));
      ids.push(g.id);
      labels.push(g.label);
      parents.push('root');
      values.push(acres);
      colors.push(g.color);
      texts.push(`${fieldsWord(mine.length)}, ${num(acres, 0)} acres`);
      notes.push(`average score ${g.avgScore} over ${fieldsWord(mine.length)}`);
      fonts.push('#ffffff');
      edgeWidth.push(1);
      edgeColor.push('#ffffff');
    });

    F.slice().sort(byOrder).forEach((f) => {
      const on = kept(f);
      ids.push(f.key);
      labels.push(f.label);
      parents.push(f.grower);
      values.push(f.acres);
      colors.push(on ? f.band.color : FADED);
      texts.push(on ? String(f.score) : 'filtered');
      fonts.push(on ? BAND_TEXT[f.band.color] : FADED_TEXT);
      notes.push(`${f.crop ? `${f.crop} in ${f.cropYear}` : 'no crop record'} · score ${f.score} (${f.band.name})`);
      const chosen = S.sel === f.key;
      edgeWidth.push(chosen ? 3 : 1);
      edgeColor.push(chosen ? ACCENT : '#ffffff');
    });

    plot('treemap', [{
      type: 'treemap',
      ids,
      labels,
      parents,
      values,
      branchvalues: 'total',
      customdata: notes,
      marker: { colors, line: { width: edgeWidth, color: edgeColor } },
      text: texts,
      textinfo: 'label+text',
      textposition: 'top left',
      textfont: { family: FONT, size: 12, color: fonts },
      tiling: { packing: 'squarify', pad: 2 },
      pathbar: { visible: false },
      hovertemplate: '%{label}<br>%{value:,.0f} acres<br>%{customdata}<extra></extra>',
    }], baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 } }));
  }

  WIRE.treemap = (el) => {
    el.on('plotly_treemapclick', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt) {
        const id = pt.id;
        if (id === 'root') ACT.farm('all');
        else if (GROW_BY[id]) ACT.farm(id);
        else if (BY[id]) ACT.select(id);
      }
      /* Returning false keeps the whole set of tiles in view: the click has
       * already filtered or selected, and the other views changed with it. */
      return false;
    });
  };

  /* ------------------------------------------------------------ zoom: the map */

  /* The fields of one farm can lie hundreds of kilometres apart (up to about
   * 270 km in the farms this was built for, and about 670 km across the two),
   * while each field is a few kilometres wide, so one scale cannot show them
   * all. At a low zoom each field is a dot; from level 10 its true outline
   * replaces the dot; from level 12 its label returns. The page switches
   * these layers as the reader zooms. */
  /* The basemaps are fetched from the internet while the page is open, and
   * their style files are not part of this file. The map library adds the
   * page's own layers only after the basemap has loaded, so without a
   * connection the map stayed blank, although every field shape is in the
   * file. The page therefore falls back to a plain background held in the file
   * when a basemap cannot be loaded. The same background is a basemap of its
   * own, which the reader can choose. */
  const BASEMAPS = [['carto-positron', 'Light base'], ['open-street-map', 'Street base'], ['plain', 'Plain base']];
  /* A map style with a background layer and nothing else, so it needs nothing
   * from the internet. It names no address of font files on purpose: the map
   * library then draws the letters of the page's names itself, in the letter
   * style of the browser. With such an address it would fetch the font files,
   * and while the request is left without an answer the names would not be
   * drawn. */
  const PLAIN_STYLE = {
    version: 8,
    sources: {},
    layers: [{ id: 'plain-ground', type: 'background', paint: { 'background-color': '#e9edf1' } }],
  };
  /* How long the page waits for the style file of a basemap. On a working
   * connection it arrives in well under a second. A request that neither
   * succeeds nor fails, as on a network with no route to the internet, would
   * otherwise leave the map blank until the browser gives up on it. */
  const STYLE_WAIT = 7000;
  /* How long the report of one dealt-with failure of the map is expected. It
   * follows the failure at once, in the same turn of the browser's work. */
  const STRAY_WAIT = 5000;
  const MAP = {
    /* `base` names the basemap shown, and `style` is the value given to the map. */
    base: 'carto-positron',
    style: 'carto-positron',
    /* Set when the page fell back to the plain background after a basemap failed. */
    lostBase: false,
    /* Said once for each choice of basemap: a warning needs no repeating. */
    warned: false,
    /* Times of failed drawings of the map that the page has dealt with. Each
     * allows for the report the chart library makes of it, for a few seconds. */
    stray: [],
    /* The basemap the drawing last given to the map asked for, and the basemap
     * whose style a running wait is for; null and '' when there is none. */
    issued: null,
    waitFor: '',
    /* The view the farm names were last placed for. */
    named: null,
    zoom: null,
    center: null,
    mode: null,
    busy: false,
    dirty: false,
  };

  /* Pixels in one map tile at zoom 0. The map library's world is two tiles
   * wide, so a view wide enough for a span of longitude needs the zoom
   * log2(720 × width / span). Half this value fits a view one level too close. */
  const TILE = 512;
  /* The basemap draws label text with fonts fetched from its own glyph
   * service, which offers this font but not the page's system font stack. */
  const MAP_FONT = 'Noto Sans Regular';
  const POINT_MIN_ZOOM = 9;
  const OUTLINE_MIN_ZOOM = 10;
  const LABEL_MIN_ZOOM = 12;

  function mercY(lat) {
    return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  }

  function latOfMerc(y) {
    return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
  }

  function mapMode(zoom) {
    if (zoom < POINT_MIN_ZOOM) return 'farms';
    if (zoom < OUTLINE_MIN_ZOOM) return 'points';
    if (zoom < LABEL_MIN_ZOOM) return 'outlines';
    return 'fields';
  }

  /* The extent of some fields: [west, south, east, north]. */
  function boundsOf(keys) {
    const out = [Infinity, Infinity, -Infinity, -Infinity];
    keys.forEach((key) => {
      const ft = FEAT_BY[key];
      const b = ft && ft.properties.bounds;
      const f = BY[key];
      const box = b || [f.lon, f.lat, f.lon, f.lat];
      out[0] = Math.min(out[0], box[0]);
      out[1] = Math.min(out[1], box[1]);
      out[2] = Math.max(out[2], box[2]);
      out[3] = Math.max(out[3], box[3]);
    });
    return out.every((v) => isFinite(v)) ? out : null;
  }

  /* The basemap credit is drawn over the bottom right corner of the map, in
   * about 240 by 44 pixels. */
  const CREDIT = { w: 240, h: 44 };

  /* Whether a place lies in that corner. `reach` widens the corner for what
   * is drawn at the place: the radius of a dot, or half the width of a name. */
  function underCredit(place, width, height, reach) {
    return place.y > height - CREDIT.h - reach && place.x > width - CREDIT.w - reach;
  }

  /* Where a place lies in the map, in pixels, for a view: the map library's
   * world is TILE pixels wide at zoom 0 and doubles with every level. */
  function pixelOf(view, lon, lat) {
    const el = $('mapplot');
    const size = TILE * Math.pow(2, view.zoom);
    return {
      x: (((lon + 180) / 360) * size - ((view.center.lon + 180) / 360) * size) + (el ? el.clientWidth : 946) / 2,
      y: (((1 - mercY(lat) / Math.PI) / 2) * size - ((1 - mercY(view.center.lat) / Math.PI) / 2) * size)
        + (el ? el.clientHeight : 540) / 2,
    };
  }

  /* The zoom level and centre that fit an extent into the map as it is sized on
   * screen, using the map's own projection (Web Mercator). */
  function fitBounds(bounds, pad) {
    if (!bounds) return { zoom: 7, center: { lon: -92, lat: 41.6 } };
    const el = $('mapplot');
    const width = Math.max(el ? el.clientWidth : 0, 320);
    const height = Math.max(el ? el.clientHeight : 0, 300);
    const fit = (size) => {
      /* The floor only guards a field without an extent; a larger one would
       * hold every small field back from a close view. */
      const lonSpan = Math.max((bounds[2] - bounds[0]) * size, 1e-6);
      const ySpan = Math.max((mercY(bounds[3]) - mercY(bounds[1])) * size, 1e-6);
      const zoom = Math.min(
        Math.log2((360 * width) / (TILE * lonSpan)),
        Math.log2((2 * Math.PI * height) / (TILE * ySpan)),
        15.4
      );
      return {
        zoom: Math.max(zoom, 0.4),
        center: {
          lon: (bounds[0] + bounds[2]) / 2,
          lat: latOfMerc((mercY(bounds[1]) + mercY(bounds[3])) / 2),
        },
      };
    };
    let view = fit(pad);
    /* The corners of every field inside the extent. */
    const corners = [];
    F.forEach((f) => {
      const ft = FEAT_BY[f.key];
      const b = (ft && ft.properties.bounds) || [f.lon, f.lat, f.lon, f.lat];
      if (b[2] < bounds[0] || b[0] > bounds[2] || b[3] < bounds[1] || b[1] > bounds[3]) return;
      corners.push([b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]);
    });
    /* A field that would lie under the credit could not be read, so the view
     * is widened a little at a time until every corner is clear of it. */
    for (let i = 0; i < 12; i++) {
      const hidden = corners.some(([lon, lat]) => underCredit(pixelOf(view, lon, lat), width, height, 12));
      if (!hidden) break;
      pad += 0.04;
      view = fit(pad);
    }
    return view;
  }

  /* Marker size grows with acreage: a larger field is a larger dot. */
  function pointSize(f) {
    const largest = Math.max(...F.map((x) => x.acres));
    return 8 + 12 * Math.sqrt(f.acres / largest);
  }

  function mapText(f) {
    const worst = f.alerts.find((a) => a.level === 'high');
    return fieldHover(f, [
      `${num(f.acres, 0)} acres${f.crop ? ` · ${f.crop} in ${f.cropYear}` : ''}`,
      worst ? `Flagged: ${worst.title}` : '',
    ].filter(Boolean));
  }

  function zoomTo(target) {
    let bounds;
    let pad = 1.14;
    if (target === 'field') {
      if (!S.sel) return;
      bounds = boundsOf([S.sel]);
      pad = 2.6;
    } else if (GROW_BY[target]) {
      bounds = boundsOf(F.filter((f) => f.grower === target).map((f) => f.key));
    } else {
      bounds = boundsOf(F.map((f) => f.key));
    }
    const view = fitBounds(bounds, pad);
    MAP.zoom = view.zoom;
    MAP.center = view.center;
    const el = $('mapplot');
    if (el && MADE.mapplot && !styleMissing(el)) {
      /* The farm names are moved first, to the places they have in the view
       * that is coming: asked for after the move, they would wait for its
       * basemap tiles. */
      if (mapMode(view.zoom) === 'farms') nameFarmsFor(view);
      /* Not awaited: the promise settles only after the basemap tiles load. */
      Plotly.relayout(el, { 'map.zoom': view.zoom, 'map.center': view.center }).catch(noop);
    } else {
      /* The view is kept, and the drawing that follows moves the map to it. */
      schedule('map');
    }
    setMapMode(view.zoom);
  }

  /* Where each farm is named in a view: the place of its name on the ground
   * and the name itself. The place depends on the view, since what lies on
   * the map and what lies beside the fields does.
   *
   * A farm is named below its group of fields, or above it where the place
   * below lies under the basemap credit or outside the map. A view fitted to
   * one farm leaves room at neither place, and the name then goes inside the
   * extent of the farm's fields, at the first of its four corners where the
   * name covers no dot; when every corner has a dot under it, the name goes
   * inside the top-left corner all the same. Both label layers centre their
   * text on the point itself: a position above or below the point makes Plotly
   * look up a marker size that a text-only layer does not have, and the layer
   * then fails to draw. */
  function nameFarms(view) {
    const el = $('mapplot');
    const w = el ? el.clientWidth : 946;
    const h = el ? el.clientHeight : 540;
    /* Half the width and the height of the longest name, with a margin. */
    const box = { w: 78, h: 16 };
    const size = TILE * Math.pow(2, view.zoom);
    /* A place inside the extent, set in from one of its corners by so many
     * pixels: the extent of the fields changes with the zoom, the size of a
     * name does not. */
    const inset = ([lon, lat], dx, dy) => ({
      lon: lon + (dx * 360) / size,
      lat: latOfMerc(mercY(lat) - (dy * 2 * Math.PI) / size),
    });
    const clear = (mine, place) => {
      const spot = pixelOf(view, place.lon, place.lat);
      if (underCredit(spot, w, h, box.w)) return false;
      if (spot.x < box.w || spot.x > w - box.w || spot.y < box.h || spot.y > h - box.h) return false;
      /* A dot under a name could not be seen. */
      return !mine.some((f) => {
        const p = pixelOf(view, f.lon, f.lat);
        const r = pointSize(f) / 2 + 2;
        return Math.abs(p.x - spot.x) < box.w + r && Math.abs(p.y - spot.y) < box.h + r;
      });
    };
    return GROW.map((g) => {
      const mine = F.filter((f) => f.grower === g.id);
      const b = boundsOf(mine.map((f) => f.key));
      const mid = (b[0] + b[2]) / 2;
      const gap = (b[3] - b[1]) * 0.14;
      const corners = [
        [[b[0], b[3]], box.w, box.h],
        [[b[2], b[3]], -box.w, box.h],
        [[b[0], b[1]], box.w, -box.h],
        [[b[2], b[1]], -box.w, -box.h],
      ];
      const places = [{ lon: mid, lat: b[1] - gap }, { lon: mid, lat: b[3] + gap }]
        .concat(corners.map(([corner, dx, dy]) => inset(corner, dx, dy)));
      const place = places.find((p) => clear(mine, p)) || places[2];
      return Object.assign({}, place, {
        text: mine.some(kept) ? `${g.label} · ${fieldsWord(mine.length)}` : `${g.label} · filtered out`,
      });
    });
  }

  /* Move the farm names to the places they have in a view, without drawing
   * the map again. The view changes through the chart library, which reports
   * the change only once every basemap tile of the new view has arrived, and
   * that can take long; so the names are moved before a view is asked for,
   * and again after a move the reader makes. The names are set for a view
   * once. While the basemap's style is missing the map is not updated: the
   * drawing that follows places the names for the view it shows. */
  function nameFarmsFor(view) {
    const el = $('mapplot');
    if (!el || !MADE.mapplot || styleMissing(el) || MAP.named === viewKey(view)) return;
    const spots = nameFarms(view);
    MAP.named = viewKey(view);
    Plotly.restyle(el, {
      lon: [spots.map((p) => p.lon)],
      lat: [spots.map((p) => p.lat)],
      text: [spots.map((p) => p.text)],
    }, [6]).catch(noop);
  }

  /* A view as one value, to tell whether two views are the same. */
  function viewKey(view) {
    const c = view.center;
    return [view.zoom, c.lon, c.lat].join(',');
  }

  /* Map traces, in drawing order. The order never changes, so a redraw
   * updates the map in place and the reader keeps the view they zoomed to. */
  function mapTraces(mode) {
    const inside = [];
    const outside = [];
    F.forEach((f) => {
      (kept(f) ? inside : outside).push(f.key);
    });
    const outlines = mode === 'outlines' || mode === 'fields';
    const points = mode === 'farms' || mode === 'points';
    const geo = P.geojson;
    const custom = (keys) => keys.map((k) => mapText(BY[k]));
    const lon = (keys) => keys.map((k) => BY[k].lon);
    const lat = (keys) => keys.map((k) => BY[k].lat);

    const fadedShapes = {
      type: 'choroplethmap',
      name: 'filtered out',
      geojson: geo,
      featureidkey: 'properties.key',
      locations: outside,
      z: outside.map(() => 0),
      zmin: 0,
      zmax: 1,
      colorscale: [[0, FADED], [1, FADED]],
      showscale: false,
      marker: { opacity: 0.55, line: { color: FADED_TEXT, width: 1 } },
      text: custom(outside),
      customdata: outside,
      hovertemplate: '%{text}<br>Filtered out at the moment<extra></extra>',
      visible: outlines,
    };

    const fieldShapes = {
      type: 'choroplethmap',
      name: 'field outline',
      geojson: geo,
      featureidkey: 'properties.key',
      locations: inside,
      z: inside.map((k) => BY[k].score),
      zmin: 0,
      zmax: 100,
      colorscale: BAND_SCALE,
      showscale: false,
      marker: {
        opacity: 0.8,
        line: {
          width: inside.map((k) => (S.sel === k ? 4 : 1.5)),
          color: inside.map((k) => (S.sel === k ? ACCENT : INK)),
        },
      },
      text: custom(inside),
      customdata: inside,
      hovertemplate: '%{text}<extra></extra>',
      visible: outlines,
    };

    /* A translucent disc under the selected field's dot, so the dot stands
     * out from the others. It is shown only while fields are dots: over an
     * outline the wide accent edge marks the selection, and a disc in the
     * middle of the field would only cover it. */
    const chosen = S.sel ? BY[S.sel] : null;
    const halo = {
      type: 'scattermap',
      name: 'selected field',
      mode: 'markers',
      lon: chosen ? [chosen.lon] : [],
      lat: chosen ? [chosen.lat] : [],
      marker: { size: chosen ? pointSize(chosen) + 16 : 0, color: ACCENT, opacity: 0.4 },
      hoverinfo: 'skip',
      visible: points,
    };

    const dimDots = {
      type: 'scattermap',
      name: 'filtered out',
      mode: 'markers',
      lon: lon(outside),
      lat: lat(outside),
      marker: { size: outside.map((k) => pointSize(BY[k])), color: FADED },
      text: custom(outside),
      customdata: outside,
      hovertemplate: '%{text}<br>Filtered out at the moment<extra></extra>',
      visible: points,
    };

    const dots = {
      type: 'scattermap',
      name: 'field',
      mode: 'markers',
      lon: lon(inside),
      lat: lat(inside),
      marker: {
        size: inside.map((k) => pointSize(BY[k])),
        color: inside.map((k) => BY[k].band.color),
        opacity: 0.95,
      },
      text: custom(inside),
      customdata: inside,
      hovertemplate: '%{text}<extra></extra>',
      visible: points,
    };

    const labels = {
      type: 'scattermap',
      name: 'field labels',
      mode: mode === 'fields' ? 'text' : 'none',
      lon: lon(inside),
      lat: lat(inside),
      text: inside.map((k) => BY[k].label),
      textposition: 'middle center',
      textfont: { family: MAP_FONT, size: 12, color: INK },
      hoverinfo: 'skip',
    };

    const farmSpots = nameFarms(MAP);
    const farmLabels = {
      type: 'scattermap',
      name: 'farm labels',
      mode: mode === 'farms' ? 'text' : 'none',
      lon: farmSpots.map((p) => p.lon),
      lat: farmSpots.map((p) => p.lat),
      text: farmSpots.map((p) => p.text),
      textposition: 'middle center',
      textfont: { family: MAP_FONT, size: 13, color: INK },
      hoverinfo: 'skip',
    };

    return [fadedShapes, fieldShapes, halo, dimDots, dots, labels, farmLabels];
  }

  /* Show the layers that suit the zoom level. */
  function setMapMode(zoom) {
    const mode = mapMode(zoom);
    const el = $('mapplot');
    if (!el || !MADE.mapplot || mode === MAP.mode) return;
    MAP.mode = mode;
    /* While the basemap's style is missing the map is not updated: the next
     * drawing of the map shows the layers of this level. */
    if (styleMissing(el)) {
      schedule('map');
      return;
    }
    const outlines = mode === 'outlines' || mode === 'fields';
    const points = mode === 'farms' || mode === 'points';
    /* Trace order: 0 shaded outlines, 1 field outlines, 2 selection disc,
     * 3 shaded dots, 4 field dots, 5 field labels, 6 farm labels. */
    const text = (on) => (on ? 'text' : 'none');
    Plotly.restyle(el, {
      visible: [outlines, outlines, points, points, points, true, true],
      mode: ['markers', 'markers', 'markers', 'markers', 'markers', text(mode === 'fields'), text(mode === 'farms')],
    }, [0, 1, 2, 3, 4, 5, 6]).catch(noop);
  }

  function mapNote(mode) {
    const keptN = keptFields().length;
    const rest = F.length - keptN;
    const how = mode === 'farms'
      ? 'Each dot is one field, sized by acreage, and a farm is named by its fields. '
        + 'Rest on a dot for the field name. Zoom in to level 10 for the field outlines and to level 12 for their names'
      : mode === 'points'
        ? 'Each dot is one field, sized by acreage. Rest on a dot for the field name. '
          + 'Zoom in to level 10 to see the field outlines'
        : mode === 'outlines'
          ? 'Outlines are the USDA field boundaries, coloured by health band. '
            + 'Rest on a field for its name, or zoom in to level 12 to see the names'
          : 'Outlines are the USDA field boundaries, coloured by health band';
    const last = MAP.base === 'plain'
      ? (MAP.lostBase
        ? 'The basemap could not be loaded, so the fields are drawn on a plain background kept in this file. '
          + 'The map works without an internet connection; choose a basemap to try again'
        : 'Plain background, kept in this file, so the map needs no internet connection')
      : 'Basemap tiles need an internet connection; the field shapes are stored in this file';
    return `${fieldsWord(keptN)} ${keptN === 1 ? 'is' : 'are'} coloured by health band`
      + (rest ? ` and ${fieldsWord(rest)} ${rest === 1 ? 'is' : 'are'} shaded grey as filtered out` : '')
      + `. ${how}. ${last}.`;
  }

  /* Plotly starts the basemap's background worker as an ES module worker whose
   * whole script imports the worker code from a second blob address. Chrome
   * refuses that import on a page opened from a local file, so the worker never
   * starts and the map draws nothing, not even the field shapes kept in this
   * file. The worker code is plain script with a single export list at its end,
   * which serves the library's importers and not the map. On such a page the
   * export list is dropped and the code is started as an ordinary worker from its
   * own address. Code of any other form is left as Plotly wrote it. */
  function startWorkerFromFile() {
    const NativeWorker = window.Worker;
    const NativeBlob = window.Blob;
    const create = URL.createObjectURL;
    let codeUrl = null;
    const exportList = /export\{[^{}]*\};?/g;
    const moduleSyntax = /(^|\n)\s*(import\s*[\w*{'"]|export\b)|import\.meta/;

    const PlainBlob = function PlainBlob(parts, options) {
      const text = parts && parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : '';
      const lists = (text.match(exportList) || []).length;
      if (text.length > 100000 && lists === 1 && !moduleSyntax.test(text.replace(exportList, ''))) {
        return new NativeBlob([text.replace(exportList, '')], options);
      }
      return new NativeBlob(parts, options);
    };
    PlainBlob.prototype = NativeBlob.prototype;
    const remember = function remember(obj) {
      const url = create.call(URL, obj);
      if (obj instanceof NativeBlob && obj.size > 100000) codeUrl = url;
      return url;
    };
    const FromFile = function FromFile(url, options) {
      if (options && options.type === 'module' && codeUrl && /^blob:/.test(String(url))) {
        /* The worker has been asked for, which is the only request to redirect. */
        window.Blob = NativeBlob;
        URL.createObjectURL = create;
        window.Worker = NativeWorker;
        return new NativeWorker(codeUrl);
      }
      return options === undefined ? new NativeWorker(url) : new NativeWorker(url, options);
    };
    FromFile.prototype = NativeWorker.prototype;
    window.Blob = PlainBlob;
    window.Worker = FromFile;
    URL.createObjectURL = remember;
  }

  /* A change of basemap replaces the whole basemap at once. Left to itself,
   * the map library merges the new basemap into the old one piece by piece,
   * and while that is under way the field layers are drawn again onto copies
   * of themselves that are still being removed. The field shapes then vanish
   * from the map. */
  function keepFieldLayers(el) {
    const sub = el._fullLayout.map && el._fullLayout.map._subplot;
    const map = sub && sub.map;
    if (!map || map.setStyle !== map.constructor.prototype.setStyle) return;
    const native = map.setStyle;
    map.setStyle = function replace(style, options) {
      return native.call(this, style, Object.assign({}, options, { diff: false }));
    };
  }

  /* The names the page draws itself, of fields and of farms, are always
   * shown. Left to itself the map library leaves out a name that would
   * touch a name of the basemap, so a farm's name went missing where a town
   * lies. A pale outline keeps a name readable where it lies over a basemap
   * name. The layers of the page are the symbol layers that read a place
   * held in the file and not a tile of the basemap. */
  const OWN_NAME = {
    layout: { 'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-halo-color': 'rgba(255,255,255,0.85)', 'text-halo-width': 1.4 },
  };

  function alwaysShowNames(el) {
    const sub = el._fullLayout.map && el._fullLayout.map._subplot;
    const map = sub && sub.map;
    if (!map || !map.on) return;
    /* The event also arrives while the map is between two styles, when it has
     * none to read; the names are seen to at the next event. */
    const apply = () => {
      const style = map.getStyle();
      (style && style.layers ? style.layers : []).forEach((layer) => {
        if (layer.type !== 'symbol' || layer['source-layer'] || !layer.layout || !layer.layout['text-field']) return;
        Object.keys(OWN_NAME.layout).forEach((key) => {
          try {
            if (map.getLayoutProperty(layer.id, key) !== true) map.setLayoutProperty(layer.id, key, true);
          } catch (err) { /* the layer has gone; the next change of the map asks again */ }
        });
        Object.keys(OWN_NAME.paint).forEach((key) => {
          try {
            if (map.getPaintProperty(layer.id, key) == null) map.setPaintProperty(layer.id, key, OWN_NAME.paint[key]);
          } catch (err) { /* as above */ }
        });
      });
    };
    map.on('styledata', apply);
  }

  /* Whether the map has its style. The style file of a basemap is the first
   * thing the map needs; until it has arrived the map library holds back the
   * page's own layers as well. */
  function baseArrived(el) {
    const sub = el._fullLayout && el._fullLayout.map && el._fullLayout.map._subplot;
    const map = sub && sub.map;
    if (!map) return false;
    try {
      const style = map.getStyle();
      return !!(style && style.layers);
    } catch (err) {
      return false;
    }
  }

  /* The map has been drawn with a basemap whose style has not arrived. The
   * chart library reads the style of the map before it adds the fields to it,
   * and with no style to read it fails at a drawing that keeps the basemap
   * and at every smaller update. A drawing that changes the basemap is the
   * way out of this state: it is what the chart library can do without a
   * style, and it is how the page draws the plain background. */
  function styleMissing(el) {
    return MADE.mapplot && MAP.base !== 'plain' && !baseArrived(el);
  }

  /* The style file of the basemap has not arrived: the fields are drawn on the
   * plain background held in the file. Returns false when the plain background
   * is already in use or when the style has arrived, which means the basemap
   * is in place and the cause lies elsewhere. */
  function giveUpBasemap(el) {
    if (MAP.base === 'plain' || baseArrived(el)) return false;
    MAP.base = 'plain';
    MAP.style = PLAIN_STYLE;
    MAP.lostBase = true;
    $('mapnote').textContent = mapNote(MAP.mode);
    holdFocus(htmlBasemap);
    if (!MAP.warned) {
      MAP.warned = true;
      console.warn('The basemap could not be loaded. The fields are drawn on a plain background kept in this file.');
    }
    return true;
  }

  /* A failed drawing of the map leaves one promise of the chart library
   * without a failure branch. The browser then reports it as an uncaught
   * "Map error.", which says nothing about what went wrong. The page has
   * dealt with the failure by then and said what it means, so the report of
   * that drawing is not shown again. Each dealt-with failure allows for one
   * such report in the moments that follow, and any other report is left
   * alone. */
  function expectStrayError() {
    MAP.stray.push(Date.now());
  }
  window.addEventListener('unhandledrejection', (ev) => {
    if (!(ev.reason instanceof Error) || ev.reason.message !== 'Map error.') return;
    /* An allowance does not last, so a later error is never taken for an old one. */
    const now = Date.now();
    MAP.stray = MAP.stray.filter((t) => now - t < STRAY_WAIT);
    if (!MAP.stray.length) return;
    MAP.stray.shift();
    ev.preventDefault();
  });

  function drawMap() {
    const el = $('mapplot');
    if (!el) return;
    if (!MADE.mapplot && location.protocol === 'file:') startWorkerFromFile();
    if (MAP.zoom == null) {
      const view = fitBounds(boundsOf(F.map((f) => f.key)), 1.14);
      MAP.zoom = view.zoom;
      MAP.center = view.center;
    }
    if (!MAP.mode) MAP.mode = mapMode(MAP.zoom);
    $('mapnote').textContent = mapNote(MAP.mode);
    /* A drawing is still running, or the basemap of the last drawing has not
     * delivered the style the map needs and the next drawing would ask for it
     * again. In both cases the drawing is remembered and made once that is
     * over: when the running drawing has finished, when the style has arrived
     * or when the basemap has been given up for the plain background. */
    if (MAP.busy || (styleMissing(el) && MAP.style === MAP.issued)) {
      MAP.dirty = true;
      return;
    }

    const traces = mapTraces(MAP.mode);
    /* Every drawing passes the view the page remembers. Plotly moves the map
     * to the zoom and centre of each drawing it is given, so a drawing without
     * them would throw the map back to the first view. The remembered view is
     * kept up to date by every move the reader makes. */
    const layout = baseLayout({
      margin: { l: 0, r: 0, t: 0, b: 0 },
      map: { style: MAP.style, zoom: MAP.zoom, center: MAP.center },
    });
    const fail = (err) => console.error(`chart mapplot: ${err && err.message ? err.message : err}`);

    /* The drawing promise settles only once basemap tiles have loaded, which
     * can take long on a slow connection and never happens without one, so it
     * is not waited on: after a short pause the map counts as ready for its next
     * update. */
    MAP.busy = true;
    let settled = false;
    /* Whether the chart library has finished with this drawing, or refused
     * it. A drawing counts as settled after a short pause, so that the map can
     * show a change, but a basemap that loads slowly keeps the library busy
     * with it for longer. */
    let finished = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      MAP.busy = false;
      if (MAP.dirty) {
        MAP.dirty = false;
        drawMap();
      }
    };
    /* Draw again with what the page holds now, at once or once the drawing
     * that is running has been given up. */
    const drawAgain = () => {
      if (MAP.busy) {
        MAP.dirty = true;
        settle();
      } else {
        drawMap();
      }
      /* The drawing that was given up has not finished, and the chart library
       * still holds it. The drawing made now loads the plain background, and
       * that lets the old one finish: the library then applies the fields and
       * the view that drawing was given, which are older ones. So one more
       * drawing is made after it, with what the page holds at that time. */
      if (!finished) MAP.dirty = true;
    };
    /* This drawing shows everything asked for so far. */
    MAP.dirty = false;
    const drawing = MADE.mapplot
      ? Plotly.react(el, traces, layout, MAPCFG)
      : Plotly.newPlot(el, traces, layout, MAPCFG);
    MAP.issued = MAP.style;
    MAP.named = viewKey(MAP);
    const finish = () => {
      finished = true;
    };
    /* A refused drawing means the map reported an error. When the style file
     * of the basemap has not arrived, that is the cause, and the fields are
     * drawn on the plain background instead. With the style in place, a tile
     * or a font of the basemap is what could not be fetched, which is what a
     * missing connection does: the map and its fields are drawn, and the
     * page says so once. Any other error is logged. */
    drawing.then(() => {
      finish();
      settle();
    }, (err) => {
      finish();
      if (giveUpBasemap(el)) {
        expectStrayError();
        drawAgain();
      } else if (baseArrived(el)) {
        expectStrayError();
        if (!MAP.warned) {
          MAP.warned = true;
          console.warn('The basemap could not load all of its tiles and fonts. The fields are still drawn.');
        }
      } else {
        fail(err);
      }
    });
    /* The pause of the comment above: a basemap may take long to load its
     * tiles, and the map must not wait for it before it can show a change. */
    setTimeout(settle, 2500);
    /* The same step when the request for the style neither succeeds nor fails.
     * Each wait belongs to one basemap choice and starts with the drawing that
     * asks for its style: a drawing that only shows other fields or another
     * view does not start it again. When the reader has chosen another basemap
     * before the wait is over, the wait ends without effect and that basemap
     * keeps its turn. */
    if (MAP.base !== 'plain' && !MAP.waitFor && !baseArrived(el)) {
      const asked = MAP.base;
      MAP.waitFor = asked;
      setTimeout(() => {
        if (MAP.waitFor !== asked) return;
        MAP.waitFor = '';
        if (MAP.base === asked && giveUpBasemap(el)) drawAgain();
      }, STYLE_WAIT);
    }
    MADE.mapplot = true;

    if (!WIRED.mapplot) {
      WIRED.mapplot = true;
      keepFieldLayers(el);
      alwaysShowNames(el);
      el.on('plotly_relayout', (ev) => {
        let moved = false;
        if (ev && ev['map.zoom'] != null) {
          MAP.zoom = Number(ev['map.zoom']);
          moved = true;
        }
        if (ev && ev['map.center']) {
          MAP.center = ev['map.center'];
          moved = true;
        }
        if (moved) {
          setMapMode(MAP.zoom);
          /* The names are placed for the view the map has moved to. */
          if (MAP.mode === 'farms') nameFarmsFor(MAP);
        }
      });
      el.on('plotly_click', (ev) => {
        const pt = ev.points && ev.points[0];
        if (pt && pt.customdata && BY[pt.customdata]) ACT.select(pt.customdata);
      });
    }
  }

  /* ------------------------------------------------------------ filter: two measures */

  const NO_FOCUS = 'No field is in focus. Remove a filter, or draw a new box, to bring fields back.';

  /* The zoom the reader gave the scatter chart. It is kept across redraws for
   * as long as the same two measures are shown. */
  const SCAT = { zoom: null, pair: '' };

  function scatterLayout() {
    const mx = MEASURES[S.x];
    const my = MEASURES[S.y];
    const pair = `${S.x}|${S.y}`;
    if (SCAT.pair !== pair) SCAT.zoom = null;
    SCAT.pair = pair;
    return { mx, my, zoom: SCAT.zoom };
  }

  /* The pixel plan of the scatter chart: its margins, the plot area and the
   * change from a value to a pixel for the two ranges shown. The margins are
   * taken from the last drawing when there is one, since Plotly may widen them
   * for long tick labels. */
  function scatterGeometry(el, xr, yr) {
    const drawn = el._fullLayout && el._fullLayout.margin;
    const m = drawn ? { l: drawn.l, r: drawn.r, t: drawn.t, b: drawn.b } : { l: 64, r: 44, t: 26, b: 48 };
    const w = el.clientWidth || 600;
    const h = parseFloat(el.style.height) || 460;
    const pw = Math.max(10, w - m.l - m.r);
    const ph = Math.max(10, h - m.t - m.b);
    return {
      area: { x0: m.l, y0: m.t, x1: w - m.r, y1: h - m.b },
      px: (v) => m.l + ((v - xr[0]) / (xr[1] - xr[0])) * pw,
      py: (v) => m.t + (1 - (v - yr[0]) / (yr[1] - yr[0])) * ph,
    };
  }

  /* Where a label may go around its point, tried in this order. */
  const LABEL_SPOTS = [
    'middle right', 'middle left', 'top center', 'bottom center',
    'top right', 'bottom left', 'top left', 'bottom right',
  ];

  /* Chooses a place for each label so that it covers no point and no label
   * already placed, and lies inside the plot area. Points are given in pixels:
   * x, y and r place and size the point, text is its label and first marks the
   * labels to place before all others. `avoid` lists boxes that no label may
   * cover. Returns a text position for each point, or null where the label
   * fits nowhere and is left out. */
  function placeLabels(points, area, avoid) {
    const taken = (avoid || []).slice();
    points.forEach((p) => taken.push([p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r]));
    const clash = (a) => taken.some((b) => a[0] < b[2] + 1 && a[2] > b[0] - 1 && a[1] < b[3] + 1 && a[3] > b[1] - 1);
    const order = points.map((p, i) => i).filter((i) => points[i].text);
    order.sort((a, b) => Number(points[b].first) - Number(points[a].first));
    const out = points.map(() => null);
    order.forEach((i) => {
      const p = points[i];
      const w = p.text.length * 6.4 + 4;
      const h = 13;
      const g = p.r + 3;
      const d = p.r * 0.72 + 3;
      const boxes = [
        [p.x + g, p.y - h / 2, p.x + g + w, p.y + h / 2],
        [p.x - g - w, p.y - h / 2, p.x - g, p.y + h / 2],
        [p.x - w / 2, p.y - g - h, p.x + w / 2, p.y - g],
        [p.x - w / 2, p.y + g, p.x + w / 2, p.y + g + h],
        [p.x + d, p.y - d - h, p.x + d + w, p.y - d],
        [p.x - d - w, p.y - d - h, p.x - d, p.y - d],
        [p.x - d - w, p.y + d, p.x - d, p.y + d + h],
        [p.x + d, p.y + d, p.x + d + w, p.y + d + h],
      ];
      for (let k = 0; k < boxes.length; k++) {
        const b = boxes[k];
        if (b[0] < area.x0 || b[2] > area.x1 || b[1] < area.y0 || b[3] > area.y1) continue;
        if (clash(b)) continue;
        taken.push(b);
        out[i] = LABEL_SPOTS[k];
        break;
      }
    });
    return out;
  }

  /* Every field on two measures, chosen from the lists above the chart. The
   * axes keep a fixed range whatever the filters hide, so a point is always in
   * the same place: a field that drops out of focus goes grey where it was.
   * A box drawn here keeps only the fields inside it. */
  function drawScatter() {
    const { mx, my, zoom } = scatterLayout();
    const pos = positions(S.x, S.y);
    const el = $('scatter');
    const largest = Math.max(...F.map((f) => f.acres));
    const rows = F.filter((f) => pos[f.key]);
    /* Fields out of focus first, then those in focus, so the latter draw on top. */
    rows.sort((a, b) => Number(kept(a)) - Number(kept(b)) || byOrder(a, b));

    const x = [];
    const y = [];
    const size = [];
    const fill = [];
    const opacity = [];
    const edge = [];
    const label = [];
    const custom = [];
    rows.forEach((f) => {
      const p = pos[f.key];
      const on = kept(f);
      const g = GROW_BY[f.grower];
      x.push(p.x);
      y.push(p.y);
      size.push(7 + 11 * Math.sqrt(f.acres / largest));
      fill.push(!on ? FADED
        : S.color === 'farm' ? g.color
          : S.color === 'crop' ? cropColor(f.crop)
            : f.band.color);
      opacity.push(on ? 0.96 : 0.85);
      edge.push(on ? 1 : 0);
      label.push(on ? f.label : '');
      custom.push([f.label, g.label, f.acres, `score ${f.score} (${f.band.name})`]);
    });

    /* Each field in focus is named beside its point where the name fits
   * without covering another name or a point. The selected field is named
   * first, so it keeps the place beside its point. A name that fits nowhere is
   * left out; the pointer still names the field. */
    const geo = el ? scatterGeometry(el, zoom ? zoom[0] : axisRange(S.x), zoom ? zoom[1] : axisRange(S.y)) : null;
    const where = rows.map(() => 'none');
    if (geo) {
      const spots = placeLabels(rows.map((f, i) => ({
        x: geo.px(x[i]),
        y: geo.py(y[i]),
        r: size[i] / 2,
        text: label[i],
        first: S.sel === f.key,
      })), geo.area);
      spots.forEach((spot, i) => {
        if (spot) where[i] = spot;
      });
    }

    const fx = mx.digits ? `.${mx.digits}f` : ',.0f';
    const fy = my.digits ? `.${my.digits}f` : ',.0f';
    const traces = [{
      type: 'scatter',
      mode: 'markers+text',
      x,
      y,
      customdata: custom,
      text: label,
      textposition: where,
      textfont: { family: FONT, size: 11, color: INK },
      marker: { size, color: fill, opacity, line: { width: edge, color: INK } },
      hovertemplate: `<b>%{customdata[0]}</b> · %{customdata[1]}<br>`
        + `${esc(mx.axis)}: %{x:${fx}}${esc(mx.unit)}<br>`
        + `${esc(my.axis)}: %{y:${fy}}${esc(my.unit)}<br>`
        + '%{customdata[2]:,.0f} acres · %{customdata[3]}<extra></extra>',
      /* A box selects by filtering the page; the points it leaves out keep the
       * colour they had, instead of being dimmed a second time. */
      selected: { marker: { opacity: 1 } },
      unselected: { marker: { opacity: 1 } },
    }];

    /* A ring around the selected field, wherever it is. */
    const chosen = S.sel ? pos[S.sel] : null;
    if (chosen) {
      const f = BY[S.sel];
      const ring = haloTrace(chosen.x, chosen.y, 7 + 11 * Math.sqrt(f.acres / largest));
      ring.selected = { marker: { opacity: 1 } };
      ring.unselected = { marker: { opacity: 1 } };
      traces.push(ring);
    }

    const shapes = [];
    const annotations = [];
    if (S.brush) {
      shapes.push({
        type: 'rect', xref: 'x', yref: 'y',
        x0: S.brush.x0, x1: S.brush.x1, y0: S.brush.y0, y1: S.brush.y1,
        fillcolor: 'rgba(31,95,153,0.07)',
        line: { color: ACCENT, width: 1.5, dash: 'dot' },
        layer: 'above',
      });
    }
    /* The band thresholds, marked on a score axis. */
    [S.x, S.y].forEach((key, i) => {
      if (key !== 'score') return;
      BANDS.forEach((b) => {
        if (!b.min) return;
        const span = { type: 'line', layer: 'above', line: { color: '#aeb8c2', width: 1, dash: 'dot' } };
        const note = { showarrow: false, font: { family: FONT, size: 10, color: MUTED } };
        if (i === 0) {
          Object.assign(span, { xref: 'x', yref: 'paper', x0: b.min, x1: b.min, y0: 0, y1: 1 });
          Object.assign(note, { xref: 'x', yref: 'paper', x: b.min, y: 1, xanchor: 'left', yanchor: 'bottom', yshift: 2 });
        } else {
          Object.assign(span, { xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: b.min, y1: b.min });
          Object.assign(note, { xref: 'paper', yref: 'y', x: 1, y: b.min, xanchor: 'right', yanchor: 'bottom', xshift: -3, yshift: 2 });
        }
        shapes.push(span);
        note.text = `${b.name} from ${b.min}`;
        annotations.push(note);
      });
    });

    plot('scatter', traces, baseLayout({
      margin: { l: 64, r: 44, t: 26, b: 48 },
      xaxis: axis({ range: zoom ? zoom[0] : axisRange(S.x), title: { text: mx.axis } }),
      yaxis: axis({ range: zoom ? zoom[1] : axisRange(S.y), title: { text: my.axis } }),
      dragmode: S.drag,
      selectdirection: 'any',
      shapes,
      annotations,
    }));
  }

  function syncAxisSelects() {
    $('xaxis').value = S.x;
    $('yaxis').value = S.y;
  }

  WIRE.scatter = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.customdata && KEY_OF_LABEL[pt.customdata[0]]) ACT.select(KEY_OF_LABEL[pt.customdata[0]]);
    });
    el.on('plotly_selected', (ev) => {
      const r = ev && ev.range;
      if (!r || !Array.isArray(r.x) || !Array.isArray(r.y)) return;
      const box = { x: S.x, y: S.y, x0: r.x[0], x1: r.x[1], y0: r.y[0], y1: r.y[1] };
      const now = S.brush;
      if (now && now.x === S.x && now.y === S.y
        && ['x0', 'x1', 'y0', 'y1'].every((k) => Math.abs(now[k] - box[k]) < 1e-9)) return;
      ACT.brush(box);
    });
    /* Panning or zooming moves the axes; the view is remembered so that a
     * redraw does not jump back. */
    el.on('plotly_relayout', (ev) => {
      const xr = ev && ev['xaxis.range[0]'];
      const yr = ev && ev['yaxis.range[0]'];
      if (Array.isArray(xr) && Array.isArray(yr)) SCAT.zoom = [xr.slice(), yr.slice()];
    });
    el.on('plotly_doubleclick', () => {
      SCAT.zoom = null;
      if (S.brush) ACT.brush(null);
      else drawScatter();
    });
  };

  /* ------------------------------------------------------------ canopy */

  /* The crop a field grew in a given year, or null when there is no entry. */
  function cropInYear(f, year) {
    const i = ROTY.findIndex((y) => String(y.year) === String(year));
    return i < 0 ? null : f.rot.crops[i] || null;
  }

  /* Years that have both a crop record and NDVI scenes. */
  const CROP_YEARS = ROTY.filter((y) => y.kind === 'record' && NDVIY.indexOf(y.year) >= 0).map((y) => y.year);
  const YEAR_COLORS = ['#9ecae1', '#3182bd', '#08519c', '#6baed6', '#2171b5', '#c6dbef'];

  /* One reading per field and day: when two satellites saw the field on the
   * same day their values are averaged. */
  const DAILY = {};
  function dailySeries(key) {
    if (DAILY[key]) return DAILY[key];
    const byDay = {};
    const order = [];
    (P.series[key] || []).forEach((scene) => {
      const date = scene[0];
      const ndvi = scene[1];
      if (ndvi == null) return;
      const cell = byDay[date];
      if (cell) {
        cell.sum += ndvi;
        cell.n += 1;
        cell.cloud = Math.min(cell.cloud, scene[2]);
      } else {
        byDay[date] = { sum: ndvi, n: 1, cloud: scene[2] };
        order.push(date);
      }
    });
    order.sort();
    DAILY[key] = order.map((date) => [date, byDay[date].sum / byDay[date].n, byDay[date].cloud]);
    return DAILY[key];
  }

  /* The whole NDVI record of each field in focus, in one picture. A low or
   * late season shows as a low or late green line, before any single number
   * is read. */
  function drawNdviSeries() {
    const list = keptFields().slice().sort(byOrder);
    if (!list.length) {
      emptyNote('ndvi-series', NO_FOCUS);
      return;
    }
    emptyNote('ndvi-series', null);

    const perFarm = {};
    list.forEach((f) => {
      (perFarm[f.grower] = perFarm[f.grower] || []).push(f);
    });
    const push = (f, x, y, who) => {
      x.push(null);
      y.push(null);
      who.push(null);
      dailySeries(f.key).forEach((d) => {
        x.push(d[0]);
        y.push(d[1]);
        who.push([f.label, d[2]]);
      });
    };
    const hover = '<b>%{customdata[0]}</b><br>%{x|%d %b %Y}<br>NDVI %{y:.3f}<br>'
      + '%{customdata[1]:.0f}% of the scene cloudy<extra></extra>';
    const traces = GROW.filter((g) => perFarm[g.id] && perFarm[g.id].some((f) => f.key !== S.sel)).map((g) => {
      const x = [];
      const y = [];
      const who = [];
      perFarm[g.id].forEach((f) => {
        if (f.key !== S.sel) push(f, x, y, who);
      });
      return {
        type: 'scatter', mode: 'lines', name: g.label, x, y, customdata: who,
        line: { color: g.color, width: 1.2 }, opacity: 0.55, hovertemplate: hover,
      };
    });
    const chosen = S.sel && list.some((f) => f.key === S.sel) ? BY[S.sel] : null;
    if (chosen) {
      const x = [];
      const y = [];
      const who = [];
      push(chosen, x, y, who);
      traces.push({
        type: 'scatter', mode: 'lines', name: 'Selected field', x, y, customdata: who,
        line: { color: ACCENT, width: 3.4, dash: kept(chosen) ? 'solid' : 'dot' },
        hovertemplate: hover, showlegend: !traces.length,
      });
    }

    const first = NDVIY[0];
    const last = NDVIY[NDVIY.length - 1];
    const shapes = [];
    for (let year = first; year <= last + 1; year++) {
      shapes.push({
        type: 'line', xref: 'x', yref: 'paper', x0: `${year}-01-01`, x1: `${year}-01-01`, y0: 0, y1: 1,
        line: { color: '#c5ccd4', width: 1 }, layer: 'below',
      });
    }
    /* June to September, the window the peak is taken from. */
    NDVIY.forEach((year) => {
      shapes.push({
        type: 'rect', xref: 'x', yref: 'paper', x0: `${year}-06-01`, x1: `${year}-10-01`, y0: 0, y1: 1,
        fillcolor: 'rgba(26,152,80,0.07)', line: { width: 0 }, layer: 'below',
      });
    });

    plot('ndvi-series', traces, baseLayout({
      margin: { l: 48, r: 18, t: 30, b: 44 },
      showlegend: traces.length > 1,
      legend: { orientation: 'h', x: 0, y: 1.06, yanchor: 'bottom', font: { size: 11 }, itemsizing: 'constant' },
      xaxis: axis({ type: 'date', range: [`${first - 1}-12-10`, `${last + 1}-01-20`], dtick: 'M6', tickformat: '%b\n%Y', title: { text: 'Scene date' } }),
      yaxis: axis({ range: [0, 1], dtick: 0.25, title: { text: 'NDVI' } }),
      shapes,
    }));
  }

  const GREENS = [[0, '#e5f5e0'], [0.5, '#a1d99b'], [1, '#31a354']];
  /* Room at the left for the years and at the right for the colour key. */
  const HEAT_MARGIN = { l: 50, r: 64, t: 30 };

  /* True for a year whose crops come from the crop record rather than from
   * the pipeline's expectation or the field boundary record. */
  function isRecordYear(year) {
    return ROTY.some((y) => String(y.year) === String(year) && y.kind === 'record');
  }

  /* Peak canopy for every year, with the fields in focus side by side. Each
   * column is a field and each row a year, so a pale row is a poor season for
   * every field and a pale column is a field that is behind in most years.
   * The letter is the crop of that year: dark where the crop record holds it,
   * pale where it was expected or carried by the boundary record. */
  function drawNdviHeat() {
    const list = keptFields().slice().sort(byOrder);
    if (!list.length) {
      emptyNote('ndvi-heat', NO_FOCUS);
      return;
    }
    const years = NDVIY.map(String);
    const known = list.reduce((all, f) => all.concat(years.map((year) => f.ndvi.peaks[year]).filter((v) => v != null && isFinite(v))), []);
    if (!known.length) {
      emptyNote('ndvi-heat', 'No field in focus has a peak NDVI value.');
      return;
    }
    emptyNote('ndvi-heat', null);
    const lo = Math.floor(Math.min(...known) * 20) / 20;
    const hi = Math.ceil(Math.max(...known) * 20) / 20;

    /* One column per field, with a blank column between two farms. */
    const cols = [];
    list.forEach((f, i) => {
      if (i && f.grower !== list[i - 1].grower) cols.push(null);
      cols.push(f);
    });
    const el = $('ndvi-heat');
    const width = (el ? el.clientWidth : 900) - HEAT_MARGIN.l - HEAT_MARGIN.r;
    /* Width of one column in pixels, which decides how the names and letters fit. */
    const pitch = cols.length ? width / cols.length : width;
    const tight = pitch < 34;
    const letters = pitch >= 22;
    /* A square block of 40 pixels per year, under the margins the key needs.
     * Slanted names along the bottom take more room. */
    if (el) el.style.height = `${years.length * 40 + HEAT_MARGIN.t + (tight ? 70 : 40)}px`;
    const z = years.map((year) => cols.map((f) => (f && f.ndvi.peaks[year] != null && isFinite(f.ndvi.peaks[year]) ? f.ndvi.peaks[year] : null)));
    const custom = years.map((year) => cols.map((f) => (f
      ? [`${GROW_BY[f.grower].label} · score ${f.score} (${f.band.name})`, cropInYear(f, year) || 'no crop record']
      : ['', ''])));

    const letterTrace = (recorded) => {
      const trace = {
        type: 'scatter', mode: 'text', x: [], y: [], text: [],
        textfont: { family: FONT, size: 12, color: INK, weight: recorded ? 700 : 400 },
        hoverinfo: 'skip', showlegend: false,
      };
      if (letters) {
        cols.forEach((f) => {
          if (!f) return;
          years.forEach((year) => {
            const crop = cropInYear(f, year);
            if (crop && isRecordYear(year) === recorded) {
              trace.x.push(f.label);
              trace.y.push(year);
              /* Bold and upright for a crop the record holds, italic for one that
               * was expected or reported later. */
              trace.text.push(recorded ? (CROP_CODE[crop] || '?') : `<i>${CROP_CODE[crop] || '?'}</i>`);
            }
          });
        });
      }
      return trace;
    };
    const chosen = S.sel ? list.findIndex((f) => f.key === S.sel) : -1;
    const shapes = [];
    if (chosen >= 0) {
      /* A pale band behind the selected field's column. */
      const at = cols.indexOf(list[chosen]);
      shapes.push({
        type: 'rect', xref: 'x', yref: 'paper', x0: at - 0.5, x1: at + 0.5, y0: 0, y1: 1,
        fillcolor: 'rgba(31,95,153,0.10)', line: { color: ACCENT, width: 1 }, layer: 'below',
      });
    }

    plot('ndvi-heat', [{
      type: 'heatmap',
      x: cols.map((f) => (f ? f.label : '')),
      y: years,
      z,
      customdata: custom,
      zmin: lo,
      zmax: hi,
      colorscale: GREENS,
      xgap: 3,
      ygap: 3,
      hovertemplate: '<b>%{customdata[0]}</b> · %{customdata[1]}<br>%{y}: peak NDVI %{z:.3f} · %{customdata[2]}<extra></extra>',
      /* The key stands to the right of the grid, beside the rows it explains. */
      colorbar: {
        orientation: 'v', x: 1.01, xanchor: 'left', y: 1, yanchor: 'top', len: 0.9, thickness: 12,
        ticks: 'outside', ticklen: 3, tickcolor: LINE, outlinewidth: 0, tickfont: { size: 11 },
        title: { text: 'Peak NDVI', side: 'top', font: { size: 11 } },
      },
    }, letterTrace(true), letterTrace(false)], baseLayout({
      margin: Object.assign({ b: tight ? 70 : 40 }, HEAT_MARGIN),
      xaxis: axis({ type: 'category', tickfont: { size: 11 }, tickangle: tight ? -55 : 0, showticklabels: pitch >= 7 }),
      yaxis: axis({ type: 'category', autorange: 'reversed', tickfont: { size: 11 } }),
      shapes,
    }));
  }

  WIRE['ndvi-heat'] = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.x && KEY_OF_LABEL[pt.x]) ACT.select(KEY_OF_LABEL[pt.x]);
    });
  };

  /* Peak NDVI by crop, field by field and year by year. Each point is one
   * field in one year of the crop record; the box holds the fields in focus,
   * so the spread within a crop can be compared with the difference between
   * crops. */
  function drawNdviCrop() {
    const list = keptFields();
    const points = [];
    F.forEach((f) => {
      CROP_YEARS.forEach((year) => {
        const crop = cropInYear(f, year);
        const value = f.ndvi.peaks[year];
        if (crop && value != null) points.push({ f, year, crop, value });
      });
    });
    if (!list.length) {
      emptyNote('ndvi-crop', NO_FOCUS);
      return;
    }
    const crops = P.crops.map((c) => c.name).filter((name) => points.some((p) => p.crop === name && kept(p.f)));
    if (!crops.length) {
      emptyNote('ndvi-crop', 'No field in focus has both a crop record and an NDVI peak in the same year.');
      return;
    }
    emptyNote('ndvi-crop', null);

    /* A fixed sideways offset per point, so that points from different years
     * and fields do not hide each other. */
    const jitter = (key) => {
      let h = 0;
      const s = String(key);
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
      return ((h / 996) * 2 - 1) * 0.2;
    };

    const traces = crops.map((name, ci) => {
      const values = points.filter((p) => p.crop === name && kept(p.f)).map((p) => p.value);
      return {
        type: 'box',
        name,
        x: values.map(() => ci),
        y: values,
        width: 0.46,
        fillcolor: 'rgba(31,95,153,0.06)',
        line: { color: MUTED, width: 1.4 },
        whiskerwidth: 0.3,
        boxpoints: false,
        showlegend: false,
        hoverlabel: { namelength: 0 },
      };
    });

    const drawYear = (year, on) => {
      const mine = points.filter((p) => p.year === year && kept(p.f) === on);
      if (!mine.length) return;
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: `${year}`,
        x: mine.map((p) => crops.indexOf(p.crop) + jitter(p.f.label + p.year)),
        y: mine.map((p) => p.value),
        customdata: mine.map((p) => [p.f.label, `${GROW_BY[p.f.grower].label} · score ${p.f.score} (${p.f.band.name})`]),
        marker: {
          size: 8,
          color: on ? YEAR_COLORS[CROP_YEARS.indexOf(year) % YEAR_COLORS.length] : FADED,
          opacity: on ? 0.92 : 0.8,
          line: { width: on ? 1 : 0, color: INK },
        },
        showlegend: on,
        hovertemplate: '<b>%{customdata[0]}</b> · %{customdata[1]}<br>'
          + `${year}, ${on ? '' : 'filtered out, '}%{xaxis.title.text} %{y:.3f}<extra></extra>`,
      });
    };
    /* Filtered-out fields behind, fields in focus in front. */
    CROP_YEARS.forEach((year) => drawYear(year, false));
    CROP_YEARS.forEach((year) => drawYear(year, true));

    const tickvals = crops.map((name, ci) => ci);
    const ticktext = crops.map((name) => {
      const values = points.filter((p) => p.crop === name && kept(p.f)).map((p) => p.value);
      return `${name}<br>mean ${mean(values).toFixed(2)} · ${values.length} points`;
    });

    plot('ndvi-crop', traces, baseLayout({
      margin: { l: 52, r: 18, t: 30, b: 52 },
      boxmode: 'overlay',
      showlegend: true,
      legend: { orientation: 'h', x: 0, y: 1.06, yanchor: 'bottom', font: { size: 11 }, title: { text: 'Year of the crop record: ', side: 'top left' } },
      xaxis: axis({ range: [-0.6, crops.length - 0.4], tickvals, ticktext, title: { text: 'Crop grown that year' } }),
      yaxis: axis({ range: [0.5, 1], dtick: 0.1, title: { text: 'Peak NDVI' } }),
    }));
  }

  WIRE['ndvi-crop'] = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.customdata && KEY_OF_LABEL[pt.customdata[0]]) ACT.select(KEY_OF_LABEL[pt.customdata[0]]);
    });
  };

  /* ------------------------------------------------------------ weather */

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* The seasons the score uses, May to September. */
  const SEASON_SHAPE = {
    type: 'rect', xref: 'x', yref: 'paper', x0: 3.5, x1: 8.5, y0: 0, y1: 1,
    fillcolor: 'rgba(31,95,153,0.07)', line: { width: 0 }, layer: 'below',
  };

  function weatherOf(f) {
    return P.weather.fields[f.key] || null;
  }

  /* Twelve monthly values for one field: one year, or the mean over the years
   * when no year is chosen. */
  function monthsOf(f, kind, yearIndex) {
    const wx = weatherOf(f);
    const table = wx && wx[kind];
    if (!table) return null;
    const years = yearIndex >= 0 ? [table[yearIndex]] : table;
    const out = [];
    for (let m = 0; m < 12; m++) {
      const values = years.map((year) => year[m]).filter((v) => v != null && isFinite(v));
      out.push(values.length ? mean(values) : null);
    }
    return out;
  }

  /* The mean over some fields. */
  function monthsMean(fields, kind, yearIndex) {
    const rows = fields.map((f) => monthsOf(f, kind, yearIndex)).filter(Boolean);
    const out = [];
    for (let m = 0; m < 12; m++) {
      const values = rows.map((row) => row[m]).filter((v) => v != null && isFinite(v));
      out.push(values.length ? mean(values) : null);
    }
    return out;
  }

  /* Cumulative growing degree days for one field: one year, or the mean of the
   * years at each date. Values are sampled from 1 April every 14 days. */
  function gddOf(f, yearIndex) {
    const wx = weatherOf(f);
    if (!wx || !wx.gdd) return [];
    if (yearIndex >= 0) return (wx.gdd[yearIndex] || []).slice();
    const byOffset = {};
    (wx.gdd || []).forEach((year) => {
      year.forEach(([offset, value]) => {
        const cell = byOffset[offset];
        if (cell) cell.push(value);
        else byOffset[offset] = [value];
      });
    });
    return Object.keys(byOffset)
      .map(Number)
      .sort((a, b) => a - b)
      .map((offset) => [offset, mean(byOffset[offset])]);
  }

  /* Day of the year on a common calendar, so that every year shares an axis. */
  function gddDate(offset) {
    return new Date(Date.UTC(2001, 3, 1) + offset * 86400000).toISOString().slice(0, 10);
  }

  function weatherLayout(extra) {
    return baseLayout(Object.assign({
      margin: { l: 52, r: 48, t: 24, b: 40 },
      xaxis: axis({ type: 'category', categoryorder: 'array', categoryarray: MONTHS, ticklen: 3, tickfont: { size: 10 } }),
      yaxis: axis({ title: { text: 'Rain mm' }, rangemode: 'tozero' }),
      yaxis2: axis({ overlaying: 'y', side: 'right', title: { text: '°C' }, showgrid: false, zeroline: false }),
      shapes: [SEASON_SHAPE],
    }, extra || {}));
  }

  /* Rain and temperature for each farm in focus. A farm's bars and line are
   * the mean over its fields that are in focus. */
  function drawWeather() {
    const yearIndex = WXY.indexOf(S.wxYear);
    const list = keptFields();
    farmsInFocus().forEach((g) => {
      const id = `wx-${g.id.replace(/[^a-zA-Z0-9]/g, '-')}`;
      const mine = list.filter((f) => f.grower === g.id);
      if (!$(id) || !mine.length) return;
      const values = mine.map((f) => weatherOf(f)).filter(Boolean);
      if (!values.length) {
        emptyNote(id, 'No weather record is stored for these fields.');
        return;
      }
      emptyNote(id, null);
      plot(id, [
        {
          type: 'bar',
          x: MONTHS,
          y: monthsMean(mine, 'rain', yearIndex),
          marker: { color: ICOL.precip, opacity: 0.8 },
          hovertemplate: '%{x}<br>%{y:,.0f} mm of rain<extra></extra>',
        },
        {
          type: 'scatter',
          mode: 'lines+markers',
          x: MONTHS,
          y: monthsMean(mine, 'temp', yearIndex),
          yaxis: 'y2',
          line: { color: '#e08214', width: 2 },
          marker: { size: 5, color: '#e08214' },
          hovertemplate: '%{x}<br>%{y:.1f} °C mean<extra></extra>',
        },
      ], weatherLayout());
    });
    drawGdd(list, yearIndex);
  }

  /* Heat accumulation: one line per field in focus. Lines that climb steeply
   * mark a fast spring; a flat stretch marks a cold one. */
  function drawGdd(list, yearIndex) {
    if (!list.length) {
      emptyNote('gdd', NO_FOCUS);
      return;
    }
    emptyNote('gdd', null);
    const perFarm = {};
    list.forEach((f) => {
      (perFarm[f.grower] = perFarm[f.grower] || []).push(f);
    });
    const push = (f, x, y, who) => {
      x.push(null);
      y.push(null);
      who.push(null);
      gddOf(f, yearIndex).forEach(([offset, value]) => {
        x.push(gddDate(offset));
        y.push(value);
        who.push(f.label);
      });
    };
    const hover = '<b>%{customdata}</b><br>by %{x|%d %b}<br>%{y:,.0f} growing degree days (°F-days)<extra></extra>';
    const traces = GROW.filter((g) => perFarm[g.id] && perFarm[g.id].some((f) => f.key !== S.sel)).map((g) => {
      const x = [];
      const y = [];
      const who = [];
      perFarm[g.id].forEach((f) => {
        if (f.key !== S.sel) push(f, x, y, who);
      });
      return {
        type: 'scatter', mode: 'lines', name: g.label, x, y, customdata: who,
        line: { color: g.color, width: 1.2 }, opacity: 0.6, hovertemplate: hover,
      };
    });
    const chosen = S.sel && list.some((f) => f.key === S.sel) ? BY[S.sel] : null;
    if (chosen) {
      const x = [];
      const y = [];
      const who = [];
      push(chosen, x, y, who);
      traces.push({
        type: 'scatter', mode: 'lines', name: 'Selected field', x, y, customdata: who,
        line: { color: ACCENT, width: 3.2 }, hovertemplate: hover, showlegend: !traces.length,
      });
    }
    const top = Math.max(0, ...traces.reduce((all, t) => all.concat(t.y.filter((v) => v != null)), []));
    plot('gdd', traces, baseLayout({
      margin: { l: 64, r: 18, t: 30, b: 44 },
      showlegend: traces.length > 1,
      legend: { orientation: 'h', x: 0, y: 1.06, yanchor: 'bottom', font: { size: 11 }, itemsizing: 'constant' },
      xaxis: axis({ type: 'date', range: ['2001-03-25', '2001-11-20'], dtick: 'M1', tickformat: '%b', title: { text: 'Date, counted from 1 April' } }),
      yaxis: axis({ range: [0, Math.max(500, Math.ceil((top * 1.06) / 500) * 500)], title: { text: 'Cumulative °F-days' } }),
    }));
  }

  WIRE.gdd = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.customdata && KEY_OF_LABEL[pt.customdata]) ACT.select(KEY_OF_LABEL[pt.customdata]);
    });
  };

  /* ------------------------------------------------------------ relate */

  /* Seven measures, every pair once. Each cell plots the row's variable up
   * the side against the column's variable along the bottom; the name on the
   * diagonal names its row and its column. */
  const PAIRS = ['rel', 'score', 'slope', 'aws', 'om', 'precip', 'cons'];
  /* The share of the chart's width, or of its height, left open between two
   * cells. */
  const CELL_GAP = 0.012;

  /* Round numbers for the scales of the scatter matrix, inside nine tenths of
   * a range: the outer tenth at each end stays clear, so the labels of two
   * neighbouring rows or columns never meet. They lie at least `share` of the
   * range apart, a share that leaves room for the labels beside a column or
   * a row, so two of them do not run together. */
  function innerTicks(range, share) {
    const lo = range[0];
    const span = range[1] - lo;
    const rough = span * share;
    const power = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
    const out = [];
    const last = lo + span * 0.91;
    for (let k = Math.ceil((lo + span * 0.09) / step); k * step < last - 1e-9; k++) {
      out.push(k * step);
    }
    return out;
  }

  function drawSplom() {
    const n = PAIRS.length;
    if (!keptFields().length) {
      emptyNote('splom', NO_FOCUS);
      return;
    }
    emptyNote('splom', null);
    const pos = PAIRS.map((a) => PAIRS.map((b) => positions(a, b)));
    const largest = Math.max(...F.map((f) => f.acres));
    const traces = [];
    const cells = [];

    for (let i = 1; i < n; i++) {
      for (let j = 0; j < i; j++) {
        const mx = MEASURES[PAIRS[i]];
        const my = MEASURES[PAIRS[j]];
        const p = pos[i][j];
        const rows = F.filter((f) => p[f.key]);
        /* Fields out of focus first, then those in focus, so the latter draw on top. */
        rows.sort((a, b) => Number(kept(a)) - Number(kept(b)) || byOrder(a, b));
        const fx = mx.digits ? `.${mx.digits}f` : ',.0f';
        const fy = my.digits ? `.${my.digits}f` : ',.0f';
        cells.push({ i, j });
        traces.push({
          type: 'scatter',
          mode: 'markers',
          name: '',
          /* Column i and row j each have an axis of their own, numbered from
           * 2 because the pair numbered 1 is kept for the whole chart. */
          xaxis: `x${i + 2}`,
          yaxis: `y${j + 2}`,
          x: rows.map((f) => p[f.key].x),
          y: rows.map((f) => p[f.key].y),
          customdata: rows.map((f) => [f.label, `${GROW_BY[f.grower].label} · score ${f.score} (${f.band.name})`]),
          marker: {
            size: rows.map((f) => 5 + 4 * Math.sqrt(f.acres / largest)),
            color: rows.map((f) => (kept(f) ? GROW_BY[f.grower].color : FADED)),
            opacity: rows.map((f) => (kept(f) ? 0.95 : 0.8)),
            /* The selected field carries a ring in every cell. */
            line: { width: rows.map((f) => (S.sel === f.key ? 2 : 0)), color: ACCENT },
          },
          hovertemplate: `<b>%{customdata[0]}</b> · %{customdata[1]}<br>`
            + `${esc(mx.axis)}: %{x:${fx}}${esc(mx.unit)}<br>`
            + `${esc(my.axis)}: %{y:${fy}}${esc(my.unit)}<extra></extra>`,
        });
      }
    }

    /* Where the cells lie, as fractions of the plot area measured from its
     * left and bottom edges. Column k and row k, numbered from the top, both
     * hold measure k, and nothing lies outside the outer cells. */
    const left = (k) => (k === 0 ? 0 : k / n + CELL_GAP / 2);
    const right = (k) => (k === n - 1 ? 1 : (k + 1) / n - CELL_GAP / 2);
    const bottom = (k) => (k === n - 1 ? 0 : 1 - (k + 1) / n + CELL_GAP / 2);
    const top = (k) => (k === 0 ? 1 : 1 - k / n - CELL_GAP / 2);

    /* The chart is laid out on two axes that span the whole plot area and
     * show nothing: everything placed by fractions of the chart, such as the
     * cell frames and the names, is measured against them. Each measure has
     * an axis for its column and one for its row. Each axis stands on its own
     * at an edge of the chart: with `anchor: 'free'` and a position of 0, an x
     * axis lies along the bottom edge and a y axis along the left edge. The
     * scales are shown only beside a column or a row that holds a cell.
     * Anchoring the axes to one another made Plotly relink them, and the scales
     * ended up beside the first cells, over the names. */
    const plain = (key, horizontal) => axis({
      domain: horizontal ? [left(key), right(key)] : [bottom(key), top(key)],
      anchor: 'free',
      position: 0,
      range: axisRange(PAIRS[key]),
      showgrid: false, zeroline: false, automargin: false,
      tickfont: { size: 9 }, tickformat: MEASURES[PAIRS[key]].digits ? `.${MEASURES[PAIRS[key]].digits}f` : ',.0f',
      tickvals: innerTicks(axisRange(PAIRS[key]), horizontal ? 0.27 : 0.2), ticklen: 3,
      showticklabels: horizontal ? key > 0 : key < n - 1,
      ticks: horizontal ? (key > 0 ? 'outside' : '') : (key < n - 1 ? 'outside' : ''),
    });
    const axes = {
      xaxis: { domain: [0, 1], range: [0, 1], visible: false, fixedrange: true },
      yaxis: { domain: [0, 1], range: [0, 1], visible: false, fixedrange: true },
    };
    PAIRS.forEach((key, k) => {
      axes[`xaxis${k + 2}`] = plain(k, true);
      axes[`yaxis${k + 2}`] = plain(k, false);
    });

    const notes = [];
    PAIRS.forEach((key, k) => {
      notes.push({
        xref: 'paper', yref: 'paper',
        x: (left(k) + right(k)) / 2, y: (bottom(k) + top(k)) / 2,
        text: `<b>${esc(MEASURES[key].axis)}</b>`, showarrow: false,
        font: { family: FONT, size: 11, color: INK },
      });
    });
    /* The explanation sits in the empty corner under the first name. */
    notes.push({
      xref: 'paper', yref: 'paper', x: 0.012, y: bottom(0) - 0.012,
      xanchor: 'left', yanchor: 'top', align: 'left',
      text: "In each cell the row's variable<br>runs up the side and the<br>column's variable runs<br>along the bottom.",
      showarrow: false, font: { family: FONT, size: 11, color: MUTED },
    });

    plot('splom', traces, baseLayout(Object.assign({
      margin: { l: 62, r: 12, t: 12, b: 40 },
      dragmode: 'zoom',
      shapes: cells.map((cell) => ({
        type: 'rect', xref: 'paper', yref: 'paper',
        x0: left(cell.i), x1: right(cell.i), y0: bottom(cell.j), y1: top(cell.j),
        fillcolor: 'rgba(0,0,0,0)', line: { color: LINE, width: 1 }, layer: 'above',
      })),
      annotations: notes,
    }, axes)));
  }

  /* The key to the points of the scatter matrix, in step with the filters. */
  function htmlSplomLegend(list) {
    const el = $('splom-legend');
    if (!el) return;
    const items = GROW.filter((g) => list.some((f) => f.grower === g.id)).map((g) => [g.color, g.label]);
    if (list.length < F.length) items.push([FADED, 'Filtered out']);
    el.innerHTML = items.map(([color, label]) => `<span><i class="sw" style="background:${color}"></i>${esc(label)}</span>`).join('');
  }

  WIRE.splom = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.customdata && KEY_OF_LABEL[pt.customdata[0]]) ACT.select(KEY_OF_LABEL[pt.customdata[0]]);
    });
  };

  /* Pearson's r for two lists of the same length. */
  function pearson(a, b) {
    const n = Math.min(a.length, b.length);
    const ma = mean(a.slice(0, n));
    const mb = mean(b.slice(0, n));
    let cross = 0;
    let squareA = 0;
    let squareB = 0;
    for (let i = 0; i < n; i++) {
      const da = a[i] - ma;
      const db = b[i] - mb;
      cross += da * db;
      squareA += da * da;
      squareB += db * db;
    }
    const spread = Math.sqrt(squareA * squareB);
    return spread > 0 ? cross / spread : null;
  }

  /* With fewer fields than this a correlation is too unstable to be worth a bar. */
  const MIN_FOR_CORR = 4;

  function drawCorr() {
    const list = keptFields();
    if (list.length < MIN_FOR_CORR) {
      emptyNote('corr', `Correlations need at least ${MIN_FOR_CORR} fields in focus. There ${list.length === 1 ? 'is' : 'are'} ${list.length} now; remove a filter to see them.`);
      return;
    }
    emptyNote('corr', null);
    const target = MEASURES[S.target];
    const rows = MEASURE_KEYS.filter((key) => key !== S.target).map((key) => {
      const pairs = list
        .map((f) => [MEASURES[key].get(f), target.get(f)])
        .filter((pair) => pair[0] != null && pair[1] != null && isFinite(pair[0]) && isFinite(pair[1]));
      return {
        key,
        n: pairs.length,
        r: pairs.length >= MIN_FOR_CORR ? pearson(pairs.map((pair) => pair[0]), pairs.map((pair) => pair[1])) : null,
      };
    }).filter((row) => row.r != null);

    if (!rows.length) {
      emptyNote('corr', 'No other measure has a value for the fields in focus.');
      return;
    }
    /* The most positive bar at the top. */
    rows.sort((a, b) => a.r - b.r);
    plot('corr', [{
      type: 'bar',
      orientation: 'h',
      x: rows.map((row) => row.r),
      y: rows.map((row) => MEASURES[row.key].label),
      customdata: rows.map((row) => [MEASURES[row.key].label, row.n]),
      text: rows.map((row) => signed(row.r, 2)),
      textposition: 'outside',
      textfont: { family: FONT, size: 12, color: INK },
      cliponaxis: false,
      marker: { color: rows.map((row) => (row.r >= 0 ? POSITIVE : NEGATIVE)) },
      hovertemplate: '<b>%{customdata[0]}</b><br>r = %{x:.2f} with the target<br>over %{customdata[1]} fields<extra></extra>',
    }], baseLayout({
      margin: { l: 230, r: 44, t: 10, b: 44 },
      xaxis: axis({
        range: [-1, 1], tickvals: [-1, -0.5, 0, 0.5, 1], zeroline: true, zerolinecolor: '#9aa4af', zerolinewidth: 1.5,
        title: { text: `Pearson's r with the ${target.label.toLowerCase()}` },
      }),
      yaxis: axis({ type: 'category', categoryorder: 'array', categoryarray: rows.map((row) => MEASURES[row.key].label), tickfont: { size: 12 } }),
      bargap: 0.38,
    }));
  }

  /* ------------------------------------------------------------ explain: the parts of each score */

  /* One listener for the two stacked-bar charts: a click on a field's bar selects it. */
  const STACK_WIRE = (el) => {
    el.on('plotly_click', (ev) => {
      const pt = ev.points && ev.points[0];
      if (pt && pt.customdata && KEY_OF_LABEL[pt.customdata[0]]) ACT.select(KEY_OF_LABEL[pt.customdata[0]]);
    });
  };
  WIRE['score-bars'] = STACK_WIRE;
  WIRE['cons-bars'] = STACK_WIRE;

  /* Stacked bars, one per field, the lowest total at the bottom. Each entry
   * of `parts` describes one segment: what it earned, how much it can earn and
   * its colour. `totalOf` returns the number written at the end of a bar. */
  function drawStacked(id, parts, rows, totalOf) {
    const denom = sum(parts.map((p) => p.weightedMax));
    const labels = rows.map((f) => f.label);
    const selected = S.sel ? labels.indexOf(BY[S.sel].label) : -1;
    const traces = parts.filter((p) => p.weightedMax > 0).map((p) => ({
      type: 'bar',
      orientation: 'h',
      name: p.name,
      x: rows.map((f) => (denom > 0 ? (100 * p.value(f)) / denom : 0)),
      y: labels,
      customdata: rows.map((f) => [
        f.label,
        `${GROW_BY[f.grower].label} · score ${f.score} (${f.band.name})`,
        p.weightedMax === p.max ? '' : `weight ×${p.weightedMax / p.max}`,
      ]),
      text: rows.map((f) => String(p.earned(f))),
      textposition: 'inside',
      insidetextanchor: 'middle',
      textangle: 0,
      constraintext: 'none',
      textfont: { family: FONT, size: 11, color: p.ink },
      marker: { color: p.color, line: { width: 1, color: '#ffffff' } },
      hovertemplate: `<b>%{customdata[0]}</b> · %{customdata[1]}<br>`
        + `${esc(p.short)}: %{text} of ${p.max} points${p.weightedMax === p.max ? '' : ' <b>(%{customdata[2]})</b>'}`
        + '<br>%{x:.1f}% of the total<extra></extra>',
    }));
    /* The total at the end of each bar. */
    traces.push({
      type: 'scatter',
      mode: 'text',
      x: rows.map(() => 102.5),
      y: labels,
      text: rows.map((f) => String(totalOf(f))),
      customdata: labels,
      textposition: 'middle left',
      textfont: { family: FONT, size: 12, color: INK },
      cliponaxis: false,
      hoverinfo: 'skip',
    });

    const shapes = [];
    if (selected >= 0) {
      /* A pale band behind the selected field's row. */
      shapes.push({
        type: 'rect', xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: selected - 0.5, y1: selected + 0.5,
        fillcolor: 'rgba(31,95,153,0.09)', line: { width: 0 }, layer: 'below',
      });
    }
    plot(id, traces, baseLayout({
      margin: { l: 64, r: 58, t: 10, b: 44 },
      barmode: 'stack',
      bargap: 0.34,
      uniformtext: { minsize: 10, mode: 'hide' },
      xaxis: axis({
        range: [0, 114], tickvals: [0, 20, 40, 60, 80, 100], ticks: 'outside', ticklen: 4,
        title: { text: totalOf.title },
      }),
      yaxis: axis({ type: 'category', categoryorder: 'array', categoryarray: labels, tickfont: { size: 11 } }),
      shapes,
    }));
  }

  /* The Field Health Score taken apart. Every bar adds up to the field's score
   * out of 100, so a wide segment of one colour down the rows is an indicator
   * where the fields in focus lose their points. */
  function drawScoreBars() {
    const list = keptFields().slice().sort((a, b) => a.score - b.score || byOrder(a, b));
    if (!list.length) {
      emptyNote('score-bars', NO_FOCUS);
      return;
    }
    emptyNote('score-bars', null);
    const parts = IND.map((i) => ({
      name: i.name, short: i.short, max: i.max,
      color: ICOL[i.key], ink: TEXT_ON[i.key],
      value: (f) => f.pts[i.key] * S.w[i.key],
      weightedMax: i.max * S.w[i.key],
      earned: (f) => f.pts[i.key],
    }));
    const totalOf = (f) => f.score;
    totalOf.title = 'Share of the score (%). Each bar adds up to the score';
    drawStacked('score-bars', parts, list, totalOf);
  }

  /* The Conservation Priority Score, drawn the same way so the two are read
   * together. A factor uses the colour of the matching indicator of the score. */
  function drawConsBars() {
    const list = keptFields().slice().sort((a, b) => a.cons.total - b.cons.total || byOrder(a, b));
    if (!list.length) {
      emptyNote('cons-bars', NO_FOCUS);
      return;
    }
    emptyNote('cons-bars', null);
    const parts = CONS.map((c) => ({
      name: c.name, short: c.name, max: c.max,
      color: ICOL[c.key] || MUTED, ink: TEXT_ON[c.key] || '#ffffff',
      value: (f) => f.cons[c.key],
      weightedMax: c.max,
      earned: (f) => f.cons[c.key],
    }));
    const totalOf = (f) => f.cons.total;
    totalOf.title = 'Points. Each bar adds up to the priority score';
    drawStacked('cons-bars', parts, list, totalOf);
  }

  /* ------------------------------------------------------------ export */

  function csvCell(value) {
    const text = value == null ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  /* The table as the page has it: every field, the balanced score beside the
   * score under the weights now set, and which fields are in focus. */
  function downloadCsv() {
    const head = [
      'Field', 'Farm', 'State', 'County', 'Acres', 'Latest crop', 'Crop year', 'In focus',
      'Field Health Score (balanced)', 'Band (balanced)', 'Field Health Score (current weights)', 'Band (current weights)',
    ].concat(IND.map((i) => `${i.short} points (of ${i.max})`)).concat([
      'Available water storage (in)', 'Organic matter (%)', 'Soil pH', 'Drainage class',
      'Days above 32 °C per season', 'Season rain May to September (mm)', 'Longest run of one crop (years)', 'Median slope (%)',
      'Peak NDVI', 'Peak NDVI vs same-crop peers (%)', 'NDVI spread within the field at peak canopy',
      'Conservation Priority Score', 'Flagged issues',
    ]);
    const lines = [head.map(csvCell).join(',')];
    F.slice().sort(byOrder).forEach((f) => {
      const cells = [
        f.label, GROW_BY[f.grower].label, f.state, f.county, f.acres, f.crop, f.cropYear,
        kept(f) ? 'yes' : 'no', f.base, f.baseBand, f.score, f.band.name,
      ].concat(IND.map((i) => f.pts[i.key])).concat([
        f.raw.aws, f.raw.om, f.raw.ph, f.raw.drain, f.raw.heat, f.raw.precip, f.raw.run, f.raw.slope,
        f.ndvi.peak, f.ndvi.rel, f.ndvi.cv, f.cons.total, f.alerts.map((a) => `${a.level}: ${a.title}`).join('; '),
      ]);
      lines.push(cells.map(csvCell).join(','));
    });
    const blob = new Blob([`\ufeff${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `field_health_dashboard_fields${IK.some((k) => S.w[k] !== 1) ? '-reweighted' : ''}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ------------------------------------------------------------ text that follows the state */

  const WEATHER_SPAN = `${WXY[0]} to ${WXY[WXY.length - 1]}`;

  function htmlMoreTexts(list) {
    $('table-note').textContent = `${fieldsWord(list.length)} of ${F.length} in focus. Score and band use the weights set in the Method section; the balanced score is the one in the written findings. `
      + `Hot days and season rain are May to September averages over ${WEATHER_SPAN}. `
      + `Peak NDVI is the field's best canopy in each year of the crop record, averaged; the muted percentage beside it is the difference from the average peak of all fields that grew the same crop in the same year, so 0% means the field matched them.`
      + ' Priority is the Conservation Priority Score.'
      + ($('table').parentElement.classList.contains('more') ? ' The table scrolls sideways for the last columns.' : '');

    $('sustain-sub').textContent = `The scores of the ${fieldsWord(list.length)} in focus, taken apart. `
      + 'On the left a higher Field Health Score is better: each coloured segment is the share one indicator earned. '
      + 'On the right more points mean more reason to spend conservation effort on that field first. '
      + 'The thresholds behind both are listed in the Method section.';
  }

  /* ------------------------------------------------------------ written once: the method */

  function buildMethodText() {
    /* One field worked through, so the formula can be followed on real numbers. */
    const example = F.slice().sort((a, b) => a.base - b.base || byOrder(a, b))[0];
    const soil = IND.filter((i) => i.soil);
    const soilMax = sum(soil.map((i) => i.max));
    const soilPoints = sum(soil.map((i) => example.pts[i.key]));
    const consFactors = CONS.filter((c) => example.cons[c.key] > 0);
    const factorText = (c) => `${c.name.toLowerCase()} ${example.cons[c.key]}`;
    const lastFactor = consFactors[consFactors.length - 1];
    const consText = !consFactors.length
      ? 'no factor adds points'
      : consFactors.length === 1
        ? factorText(lastFactor)
        : `${consFactors.slice(0, -1).map(factorText).join(' + ')} and ${factorText(lastFactor)}`;
    $('formula').innerHTML = [
      `<b>Field Health Score</b> = 100 × Σ(points earned × weight) ÷ Σ(maximum points × weight). Eight indicators hold ${sum(IK.map((k) => IMAX[k]))} maximum points in all.`,
      `Worked through for ${esc(example.label)} at the balanced weights (every weight ×1): `
      + `${IND.map((i) => `${esc(i.short.toLowerCase())} ${example.pts[i.key]}`).join(' + ')} = ${example.base}, `
      + `so the score is 100 × ${example.base} ÷ 100 = <b>${example.base}</b> (${esc(example.baseBand)}).`,
      `<b>Soil health</b> (the Overview tile) = 100 × soil points earned ÷ ${soilMax}, the points from water storage, organic matter, pH and drainage. `
      + `${esc(example.label)} has (${soil.map((i) => String(example.pts[i.key])).join(' + ')}) ÷ ${soilMax} = ${Math.round((100 * soilPoints) / soilMax)}%; the tile shows the average over the fields in focus.`,
      `<b>Conservation Priority Score</b> = ${CONS.map((c) => c.name.toLowerCase()).join(' + ')}, each with its own thresholds, ${sum(CONS.map((c) => c.max))} points in all. `
      + `${esc(example.label)}: ${consText} = ${example.cons.total}.`,
    ].map((line) => `<span class="line">${line}</span>`).join('');
    $('formula').title = 'No score is fitted to yield or trained on any data: each is a fixed set of thresholds applied to measured values.';

    const legend = (items) => items.map(([color, label]) => `<span><i class="sw" style="background:${color}"></i>${esc(label)}</span>`).join('');
    $('scorebars-legend').innerHTML = legend(IND.map((i) => [ICOL[i.key], i.name]));
    $('cons-legend').innerHTML = legend(CONS.map((c) => [ICOL[c.key] || MUTED, c.name]));
  }
})();
