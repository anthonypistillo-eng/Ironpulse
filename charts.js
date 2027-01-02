/* ==========================================================================
   IronPulse — Apple Fitness / Strava-Inspired Zero-Dependency SVG Charts
   ========================================================================== */

window.IronPulseCharts = (() => {
  function fmtDateShort(iso) {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[parseInt(parts[1], 10) - 1] || ''} ${parseInt(parts[2], 10)}`;
  }

  /**
   * Apple Fitness-inspired 3 concentric Activity Rings:
   * - Outer (Pink-Red #fa114f): Weekly Workouts Completed
   * - Middle (Fitness Green #22c55e): Weekly Active Minutes
   * - Inner (Electric Cyan #0ea5e9): Daily Steps
   */
  function renderActivityRings(container, rings) {
    if (!container || !rings) return;
    const size = 188;
    const cx = size / 2;
    const cy = size / 2;

    const specs = [
      { key: 'workouts', r: 76, stroke: 15, color: '#fa114f', track: 'rgba(250, 17, 79, 0.16)', pct: rings.workouts?.pct || 0 },
      { key: 'minutes', r: 57, stroke: 15, color: '#22c55e', track: 'rgba(34, 197, 94, 0.16)', pct: rings.minutes?.pct || 0 },
      { key: 'steps', r: 38, stroke: 15, color: '#0ea5e9', track: 'rgba(14, 165, 233, 0.16)', pct: rings.steps?.pct || 0 }
    ];

    const svgRings = specs
      .map((s) => {
        const circ = 2 * Math.PI * s.r;
        const clamped = Math.max(0, Math.min(100, s.pct));
        const offset = circ * (1 - clamped / 100);
        return `
          <circle cx="${cx}" cy="${cy}" r="${s.r}" fill="none" stroke="${s.track}" stroke-width="${s.stroke}" />
          <circle cx="${cx}" cy="${cy}" r="${s.r}" fill="none" stroke="${s.color}" stroke-width="${s.stroke}"
            stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(1)}"
            stroke-dashoffset="${offset.toFixed(1)}"
            transform="rotate(-90 ${cx} ${cy})"
            class="ring-progress" />
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${size} ${size}" class="rings-svg" role="img" aria-label="Activity rings summary">
        ${svgRings}
      </svg>
    `;
  }

  function renderWeightChart(container, stats, goalWeightLbs, unit = 'lbs') {
    if (!container) return;
    const convert = (w) => (unit === 'kg' ? Math.round(w * 0.45359237 * 10) / 10 : Math.round(w * 10) / 10);
    const points = [...stats]
      .filter((s) => s.weight != null && !isNaN(s.weight))
      .sort((a, b) => a.date.localeCompare(b.date));

    if (points.length === 0) {
      container.innerHTML = `<div class="chart-empty">Log your first weigh-in to see your weight trend &amp; goal line.</div>`;
      return;
    }

    const W = 560;
    const H = 210;
    const pad = { top: 20, right: 20, bottom: 32, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const vals = points.map((p) => convert(p.weight));
    const goalVal = goalWeightLbs ? convert(goalWeightLbs) : null;
    const allVals = goalVal != null ? [...vals, goalVal] : vals;

    let minV = Math.min(...allVals);
    let maxV = Math.max(...allVals);
    if (maxV - minV < 4) {
      minV -= 2;
      maxV += 2;
    } else {
      const margin = (maxV - minV) * 0.14;
      minV -= margin;
      maxV += margin;
    }

    const xAt = (i) =>
      points.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (points.length - 1)) * plotW;
    const yAt = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    const ticks = 4;
    let gridHtml = '';
    for (let t = 0; t <= ticks; t++) {
      const v = minV + ((maxV - minV) * t) / ticks;
      const y = yAt(v);
      gridHtml += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" class="chart-grid" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${v.toFixed(0)}</text>
      `;
    }

    let goalHtml = '';
    if (goalVal != null) {
      const gy = yAt(goalVal);
      goalHtml = `
        <line x1="${pad.left}" y1="${gy.toFixed(1)}" x2="${W - pad.right}" y2="${gy.toFixed(1)}" class="chart-goal-line" />
        <text x="${W - pad.right}" y="${Math.max(12, gy - 6).toFixed(1)}" text-anchor="end" class="chart-goal-label">Goal: ${goalVal} ${unit}</text>
      `;
    }

    const coords = points.map((p, i) => ({ x: xAt(i), y: yAt(convert(p.weight)), val: convert(p.weight), date: p.date }));
    const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

    const labelStep = Math.max(1, Math.ceil(points.length / 5));
    let xLabels = '';
    coords.forEach((c, i) => {
      if (i % labelStep === 0 || i === coords.length - 1) {
        xLabels += `<text x="${c.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="chart-axis-text">${fmtDateShort(c.date)}</text>`;
      }
    });

    const dots = coords
      .map(
        (c) => `
      <g class="chart-point">
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" class="chart-dot-primary" />
        <title>${fmtDateShort(c.date)}: ${c.val} ${unit}</title>
      </g>`
      )
      .join('');

    const gradId = `wtGrad_${Math.floor(Math.random() * 100000)}`;

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Weight progress chart">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fc4c02" stop-opacity="0.24" />
            <stop offset="100%" stop-color="#fc4c02" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        ${gridHtml}
        ${goalHtml}
        ${coords.length > 1 ? `<path d="${areaD}" fill="url(#${gradId})" />` : ''}
        ${coords.length > 1 ? `<path d="${lineD}" fill="none" stroke="#fc4c02" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${dots}
        ${xLabels}
      </svg>
    `;
  }

  function renderBPChart(container, stats) {
    if (!container) return;
    const points = [...stats]
      .filter((s) => s.systolic && s.diastolic)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (points.length === 0) {
      container.innerHTML = `<div class="chart-empty">Enter optional blood pressure readings in Body &amp; Vitals to track Systolic / Diastolic trends.</div>`;
      return;
    }

    const W = 560;
    const H = 200;
    const pad = { top: 20, right: 20, bottom: 32, left: 44 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allV = points.flatMap((p) => [p.systolic, p.diastolic, 80, 120]);
    const minV = Math.max(40, Math.min(...allV) - 8);
    const maxV = Math.max(...allV) + 10;

    const xAt = (i) =>
      points.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (points.length - 1)) * plotW;
    const yAt = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    let gridHtml = '';
    for (let t = 0; t <= 4; t++) {
      const v = minV + ((maxV - minV) * t) / 4;
      const y = yAt(v);
      gridHtml += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" class="chart-grid" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${Math.round(v)}</text>
      `;
    }

    const y120 = yAt(120);
    const y80 = yAt(80);
    const refHtml = `
      <line x1="${pad.left}" y1="${y120.toFixed(1)}" x2="${W - pad.right}" y2="${y120.toFixed(1)}" class="chart-ref-line" />
      <line x1="${pad.left}" y1="${y80.toFixed(1)}" x2="${W - pad.right}" y2="${y80.toFixed(1)}" class="chart-ref-line" />
    `;

    const sysCoords = points.map((p, i) => ({ x: xAt(i), y: yAt(p.systolic), val: p.systolic, date: p.date }));
    const diaCoords = points.map((p, i) => ({ x: xAt(i), y: yAt(p.diastolic), val: p.diastolic, date: p.date }));

    const sysPath = sysCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const diaPath = diaCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');

    const labelStep = Math.max(1, Math.ceil(points.length / 5));
    let xLabels = '';
    sysCoords.forEach((c, i) => {
      if (i % labelStep === 0 || i === points.length - 1) {
        xLabels += `<text x="${c.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="chart-axis-text">${fmtDateShort(c.date)}</text>`;
      }
    });

    const dots = points
      .map((p, i) => {
        const sc = sysCoords[i];
        const dc = diaCoords[i];
        return `
          <line x1="${sc.x.toFixed(1)}" y1="${sc.y.toFixed(1)}" x2="${dc.x.toFixed(1)}" y2="${dc.y.toFixed(1)}" stroke="rgba(100,116,139,0.28)" stroke-width="2" />
          <circle cx="${sc.x.toFixed(1)}" cy="${sc.y.toFixed(1)}" r="4.2" fill="#fa114f"><title>${fmtDateShort(p.date)} Systolic: ${p.systolic} mmHg</title></circle>
          <circle cx="${dc.x.toFixed(1)}" cy="${dc.y.toFixed(1)}" r="4.2" fill="#0ea5e9"><title>${fmtDateShort(p.date)} Diastolic: ${p.diastolic} mmHg</title></circle>
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Blood pressure trend chart">
        ${gridHtml}
        ${refHtml}
        ${points.length > 1 ? `<path d="${sysPath}" fill="none" stroke="#fa114f" stroke-width="2.4" stroke-linecap="round" />` : ''}
        ${points.length > 1 ? `<path d="${diaPath}" fill="none" stroke="#0ea5e9" stroke-width="2.4" stroke-linecap="round" />` : ''}
        ${dots}
        ${xLabels}
      </svg>
    `;
  }

  function renderWeeklyActivityChart(container, workouts) {
    if (!container) return;
    const today = new Date();
    const days = [];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const tzOffset = d.getTimezoneOffset() * 60000;
      const iso = new Date(d - tzOffset).toISOString().slice(0, 10);
      const totalMin = workouts
        .filter((w) => w.date === iso)
        .reduce((sum, w) => sum + (Number(w.durationMinutes) || 0), 0);
      days.push({ iso, label: dayNames[d.getDay()], minutes: totalMin });
    }

    const W = 420;
    const H = 170;
    const pad = { top: 20, right: 12, bottom: 28, left: 36 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const maxMin = Math.max(60, ...days.map((d) => d.minutes)) * 1.1;

    const barSpace = plotW / days.length;
    const barW = Math.min(34, barSpace * 0.56);

    const bars = days
      .map((d, i) => {
        const cx = pad.left + i * barSpace + barSpace / 2;
        const h = (d.minutes / maxMin) * plotH;
        const y = pad.top + plotH - h;
        const active = d.minutes > 0;
        return `
          <g>
            <rect x="${(cx - barW / 2).toFixed(1)}" y="${pad.top}" width="${barW.toFixed(1)}" height="${plotH.toFixed(1)}" rx="7" class="chart-bar-bg" />
            ${
              active
                ? `<rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, h).toFixed(1)}" rx="7" class="chart-bar-fill"><title>${d.label} (${d.iso}): ${d.minutes} min</title></rect>
                   <text x="${cx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" class="chart-bar-val">${d.minutes}m</text>`
                : ''
            }
            <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="chart-axis-text">${d.label}</text>
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Last 7 days workout duration">
        <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${W - pad.right}" y2="${pad.top + plotH}" class="chart-grid" />
        <text x="${pad.left - 6}" y="${pad.top + 4}" text-anchor="end" class="chart-axis-text">${Math.round(maxMin)}m</text>
        <text x="${pad.left - 6}" y="${pad.top + plotH + 4}" text-anchor="end" class="chart-axis-text">0</text>
        ${bars}
      </svg>
    `;
  }

  function renderStepsChart(container, stats, stepGoal = 10000) {
    if (!container) return;
    const today = new Date();
    const days = [];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const byDate = window.IronPulseData?.getStepsByDate
      ? window.IronPulseData.getStepsByDate(stats)
      : (() => {
          const m = {};
          (stats || []).forEach((s) => {
            if (s.date && s.steps != null && !isNaN(s.steps)) m[s.date] = Number(s.steps);
          });
          return m;
        })();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const tz = d.getTimezoneOffset() * 60000;
      const iso = new Date(d - tz).toISOString().slice(0, 10);
      days.push({ iso, label: dayNames[d.getDay()], steps: byDate[iso] || 0 });
    }

    const W = 520;
    const H = 195;
    const pad = { top: 22, right: 16, bottom: 28, left: 46 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const maxSteps = Math.max(stepGoal * 1.15, ...days.map((d) => d.steps), 4000);

    const yAt = (v) => pad.top + ((maxSteps - v) / maxSteps) * plotH;
    const goalY = yAt(stepGoal);

    const barSpace = plotW / days.length;
    const barW = Math.min(36, barSpace * 0.56);

    const bars = days
      .map((d, i) => {
        const cx = pad.left + i * barSpace + barSpace / 2;
        const h = (d.steps / maxSteps) * plotH;
        const y = pad.top + plotH - h;
        const hitGoal = d.steps >= stepGoal;
        const fill = hitGoal ? '#22c55e' : '#0ea5e9';
        const shortVal = d.steps >= 1000 ? `${(d.steps / 1000).toFixed(1)}k` : String(d.steps);
        return `
          <g>
            <rect x="${(cx - barW / 2).toFixed(1)}" y="${pad.top}" width="${barW.toFixed(1)}" height="${plotH.toFixed(1)}" rx="7" class="chart-bar-bg" />
            ${
              d.steps > 0
                ? `<rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, h).toFixed(1)}" rx="7" fill="${fill}"><title>${d.label} (${d.iso}): ${d.steps.toLocaleString()} steps</title></rect>
                   <text x="${cx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" class="chart-bar-val">${shortVal}</text>`
                : ''
            }
            <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="chart-axis-text">${d.label}</text>
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Last 7 days daily steps chart">
        <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${W - pad.right}" y2="${pad.top + plotH}" class="chart-grid" />
        <line x1="${pad.left}" y1="${goalY.toFixed(1)}" x2="${W - pad.right}" y2="${goalY.toFixed(1)}" class="chart-goal-line" />
        <text x="${W - pad.right}" y="${Math.max(12, goalY - 5).toFixed(1)}" text-anchor="end" class="chart-goal-label">Goal: ${(stepGoal / 1000).toFixed(1)}k</text>
        <text x="${pad.left - 6}" y="${pad.top + 4}" text-anchor="end" class="chart-axis-text">${(maxSteps / 1000).toFixed(0)}k</text>
        <text x="${pad.left - 6}" y="${pad.top + plotH + 4}" text-anchor="end" class="chart-axis-text">0</text>
        ${bars}
      </svg>
    `;
  }

  function renderHeartRateChart(container, stats) {
    if (!container) return;
    const points = [...(stats || [])]
      .filter((s) => s.rhr || s.avgHr)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (points.length === 0) {
      container.innerHTML = `<div class="chart-empty">Log Resting Heart Rate or import Samsung / Google Health data to track your heart rate trend.</div>`;
      return;
    }

    const W = 520;
    const H = 195;
    const pad = { top: 20, right: 18, bottom: 30, left: 42 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const vals = points.flatMap((p) => [p.rhr, p.avgHr, p.maxHr].filter((v) => v != null));
    const minV = Math.max(35, Math.min(...vals) - 8);
    const maxV = Math.max(...vals) + 10;

    const xAt = (i) =>
      points.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (points.length - 1)) * plotW;
    const yAt = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    let gridHtml = '';
    for (let t = 0; t <= 4; t++) {
      const v = minV + ((maxV - minV) * t) / 4;
      const y = yAt(v);
      gridHtml += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" class="chart-grid" />
        <text x="${pad.left - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${Math.round(v)}</text>
      `;
    }

    const rhrPts = points.map((p, i) => (p.rhr ? { x: xAt(i), y: yAt(p.rhr), val: p.rhr, date: p.date } : null)).filter(Boolean);
    const avgPts = points.map((p, i) => (p.avgHr ? { x: xAt(i), y: yAt(p.avgHr), val: p.avgHr, date: p.date } : null)).filter(Boolean);

    const rhrPath = rhrPts.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const avgPath = avgPts.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');

    const labelStep = Math.max(1, Math.ceil(points.length / 5));
    let xLabels = '';
    points.forEach((p, i) => {
      if (i % labelStep === 0 || i === points.length - 1) {
        xLabels += `<text x="${xAt(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="chart-axis-text">${fmtDateShort(p.date)}</text>`;
      }
    });

    const dots = [
      ...rhrPts.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.2" fill="#fa114f"><title>${fmtDateShort(c.date)} Resting HR: ${c.val} bpm</title></circle>`),
      ...avgPts.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.8" fill="#fc4c02"><title>${fmtDateShort(c.date)} Daily Avg HR: ${c.val} bpm</title></circle>`)
    ].join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Heart rate trend chart">
        ${gridHtml}
        ${rhrPts.length > 1 ? `<path d="${rhrPath}" fill="none" stroke="#fa114f" stroke-width="2.5" stroke-linecap="round" />` : ''}
        ${avgPts.length > 1 ? `<path d="${avgPath}" fill="none" stroke="#fc4c02" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round" />` : ''}
        ${dots}
        ${xLabels}
      </svg>
    `;
  }

  return {
    renderActivityRings,
    renderWeightChart,
    renderBPChart,
    renderWeeklyActivityChart,
    renderStepsChart,
    renderHeartRateChart
  };
})();
