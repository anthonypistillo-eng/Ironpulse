/* ==========================================================================
   IronPulse — Native Android Health Connect Bridge (@capgo/capacitor-health)
   Queries local midnight-to-midnight per day so daily totals match Health
   Connect exactly without UTC shifts or sample-limit truncation.
   ========================================================================== */

window.IronPulseNativeHealth = (() => {
  const PREF_KEY = 'ironpulse_hc_enabled_v1';
  const DIAG_KEY = 'ironpulse_hc_last_diag_v1';
  const SOURCE_KEY = 'ironpulse_hc_source_v1';

  const SOURCE_MATCHERS = {
    fitbit: ['fitbit'],
    samsung: ['shealth', 'samsung'],
    google_fit: ['apps.fitness', 'google fit', 'googlefit']
  };

  function getPreferredSource() {
    return localStorage.getItem(SOURCE_KEY) || 'auto';
  }

  function setPreferredSource(src) {
    localStorage.setItem(SOURCE_KEY, src || 'auto');
  }

  function sampleMatchesSource(sample, sourceFilter) {
    if (!sourceFilter || sourceFilter === 'auto') return true;
    const keys = SOURCE_MATCHERS[sourceFilter] || [sourceFilter.toLowerCase()];
    const hay = `${sample?.sourceId || ''} ${sample?.sourceName || ''}`.toLowerCase();
    return keys.some((k) => hay.includes(k));
  }

  function getPlugin() {
    const cap = window.Capacitor;
    if (!cap) return null;
    if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null;
    return cap.Plugins?.Health || cap.Plugins?.CapacitorHealth || null;
  }

  function isNativeAndroid() {
    return Boolean(getPlugin());
  }

  function isAutoSyncEnabled() {
    return localStorage.getItem(PREF_KEY) === 'true';
  }

  function setAutoSyncEnabled(flag) {
    localStorage.setItem(PREF_KEY, flag ? 'true' : 'false');
  }

  function getLastDiagnostic() {
    return localStorage.getItem(DIAG_KEY) || '';
  }

  function setLastDiagnostic(msg) {
    localStorage.setItem(DIAG_KEY, msg || '');
  }

  function formatLocalISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  async function requestPermissions() {
    const Health = getPlugin();
    if (!Health) {
      return { ok: false, message: 'Health Connect automatic sync is only available inside the IronPulse Android app.' };
    }

    try {
      const avail = await Health.isAvailable();
      if (!avail?.available) {
        return {
          ok: false,
          message: 'Android Health Connect is not installed or unavailable on this device.'
        };
      }

      const authRes = await Health.requestAuthorization({
        read: ['steps', 'heartRate', 'restingHeartRate', 'weight', 'workouts'],
        write: []
      });

      setAutoSyncEnabled(true);
      const granted = Array.isArray(authRes?.readAuthorized) ? authRes.readAuthorized.join(', ') : 'requested';
      setLastDiagnostic(`Connected (${granted}). Tap Sync Steps & HR Now.`);
      return { ok: true, message: 'Connected to Android Health Connect!' };
    } catch (err) {
      try {
        await Health.requestAuthorization({
          read: ['steps', 'heartRate', 'weight'],
          write: []
        });
        setAutoSyncEnabled(true);
        return { ok: true, message: 'Connected to Android Health Connect!' };
      } catch (err2) {
        const msg = `Permission error: ${err2?.message || err?.message || err}`;
        setLastDiagnostic(msg);
        return { ok: false, message: msg };
      }
    }
  }

  // Extract numeric value flexibly from any plugin sample shape
  function extractValue(sample) {
    if (!sample || typeof sample !== 'object') return null;
    const v = sample.value ?? sample.sum ?? sample.count ?? sample.average ?? sample.bpm ?? sample.values?.sum ?? sample.values?.average;
    const num = Number(v);
    return isNaN(num) ? null : num;
  }

  async function fetchSingleDaySteps(Health, dayStartLocal, dayEndLocal, errors, sourceFilter = 'auto', seenSources = new Set()) {
    const dayStartISO = dayStartLocal.toISOString();
    const dayEndISO = dayEndLocal.toISOString();
    const startMs = dayStartLocal.getTime();
    const endMs = dayEndLocal.getTime();

    // If user chose a specific device/app (e.g., Fitbit Only), filter raw single-day samples strictly to that source
    if (sourceFilter && sourceFilter !== 'auto') {
      try {
        const raw = await Health.readSamples({
          dataType: 'steps',
          startDate: dayStartISO,
          endDate: dayEndISO,
          limit: 2000
        });
        const list = raw?.samples || raw?.results || [];
        let total = 0;
        let matchedCount = 0;
        list.forEach((s) => {
          const label = s.sourceName || s.sourceId;
          if (label) seenSources.add(label);
          if (!sampleMatchesSource(s, sourceFilter)) return;
          const sMs = new Date(s.startDate || 0).getTime();
          if (!isNaN(sMs) && sMs > 0 && sMs < startMs) return;
          const val = extractValue(s);
          if (val != null && val > 0) {
            total += val;
            matchedCount++;
          }
        });
        return { steps: matchedCount > 0 ? Math.round(total) : 0, mode: `${sourceFilter}:${matchedCount}pts` };
      } catch (e) {
        errors.push(`steps(${sourceFilter}): ${e?.message || e}`);
        return { steps: null, mode: 'err' };
      }
    }

    // Auto mode: prefer Health Connect's native deduplicated daily aggregate
    try {
      const res = await Health.queryAggregated({
        dataType: 'steps',
        startDate: dayStartISO,
        endDate: dayEndISO,
        bucket: 'day',
        aggregation: 'sum'
      });
      const list = res?.samples || res?.results || [];
      if (list.length > 0) {
        const inWindow = list.filter((s) => {
          const sMs = new Date(s.startDate || dayStartISO).getTime();
          const eMs = new Date(s.endDate || s.startDate || dayEndISO).getTime();
          const mid = (sMs + eMs) / 2;
          return isNaN(mid) || (mid >= startMs && mid <= endMs);
        });
        const useList = inWindow.length > 0 ? inWindow : list;
        let total = 0;
        useList.forEach((s) => {
          const val = extractValue(s);
          if (val != null && val > 0) total += val;
        });
        if (total > 0) return { steps: Math.round(total), mode: `agg:${useList.length}` };
      }
    } catch (e) {
      errors.push(`stepsAgg: ${e?.message || e}`);
    }

    // Fallback: single-day raw samples deduplicated by source
    try {
      const raw = await Health.readSamples({
        dataType: 'steps',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 2000
      });
      const list = raw?.samples || raw?.results || [];
      if (list.length > 0) {
        const totalsBySource = {};
        list.forEach((s) => {
          const label = s.sourceName || s.sourceId;
          if (label) seenSources.add(label);
          const sMs = new Date(s.startDate || 0).getTime();
          if (!isNaN(sMs) && sMs > 0 && sMs < startMs) return;
          const val = extractValue(s);
          if (val == null || val <= 0) return;
          const src = s.sourceId || s.sourceName || 'default';
          totalsBySource[src] = (totalsBySource[src] || 0) + val;
        });
        const sourceTotals = Object.values(totalsBySource);
        if (sourceTotals.length > 0) {
          const best = Math.max(...sourceTotals);
          return { steps: Math.round(best), mode: `raw:${Object.keys(totalsBySource).length}src` };
        }
      }
    } catch (e) {
      errors.push(`stepsRaw: ${e?.message || e}`);
    }

    return { steps: null, mode: 'none' };
  }

  async function fetchSingleDayHeartRate(Health, dayStartISO, dayEndISO, errors, sourceFilter = 'auto') {
    let rhr = null;
    let avgHr = null;
    let maxHr = null;

    // 1. Check dedicated restingHeartRate
    try {
      const rhrRes = await Health.readSamples({
        dataType: 'restingHeartRate',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 50
      });
      const list = (rhrRes?.samples || rhrRes?.results || []).filter((s) => sampleMatchesSource(s, sourceFilter));
      const vals = list.map(extractValue).filter((v) => v != null && v >= 30 && v <= 160);
      if (vals.length > 0) rhr = Math.round(vals[vals.length - 1]);
    } catch {
      // Optional on some devices
    }

    // 2. Try raw heart rate samples for that single day
    try {
      const rawHr = await Health.readSamples({
        dataType: 'heartRate',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 1000
      });
      const list = (rawHr?.samples || rawHr?.results || []).filter((s) => sampleMatchesSource(s, sourceFilter));
      const vals = list.map(extractValue).filter((v) => v != null && v >= 30 && v <= 235);
      if (vals.length > 0) {
        avgHr = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        if (!rhr) rhr = Math.round(Math.min(...vals));
        maxHr = Math.round(Math.max(...vals));
        return { rhr, avgHr, maxHr };
      }
    } catch (e) {
      errors.push(`hrRaw: ${e?.message || e}`);
    }

    // 3. Fallback: aggregated average HR (only in auto mode)
    if (!sourceFilter || sourceFilter === 'auto') {
      try {
        const aggHr = await Health.queryAggregated({
          dataType: 'heartRate',
          startDate: dayStartISO,
          endDate: dayEndISO,
          bucket: 'day',
          aggregation: 'average'
        });
        const list = aggHr?.samples || aggHr?.results || [];
        const vals = list.map(extractValue).filter((v) => v != null && v >= 30 && v <= 235);
        if (vals.length > 0) avgHr = Math.round(vals[0]);
      } catch (e) {
        errors.push(`hrAgg: ${e?.message || e}`);
      }
    }

    return { rhr, avgHr, maxHr };
  }

  async function fetchRecentRecords(days = 10) {
    const Health = getPlugin();
    if (!Health) return { ok: false, records: [], message: 'Not running in native Android app.' };

    const errors = [];
    let authSummary = '';

    try {
      if (typeof Health.checkAuthorization === 'function') {
        const chk = await Health.checkAuthorization({ read: ['steps', 'heartRate', 'weight'], write: [] });
        const okList = Array.isArray(chk?.readAuthorized) ? chk.readAuthorized : [];
        const deniedList = Array.isArray(chk?.readDenied) ? chk.readDenied : [];
        authSummary = `Auth OK: [${okList.join(', ') || 'none'}]${deniedList.length ? ` | Denied: [${deniedList.join(', ')}]` : ''}`;
      }
    } catch (e) {
      authSummary = `Auth check: ${e?.message || e}`;
    }

    const now = new Date();
    const records = [];
    const byDate = {};
    const sourceFilter = getPreferredSource();
    const seenSources = new Set();

    // Query each local calendar day explicitly (0 = today, 1 = yesterday, ..., days-1)
    for (let offset = 0; offset < days; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const dateStr = formatLocalISO(d);
      const startLocal = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
      const endLocal = offset === 0 ? now : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

      const startISO = startLocal.toISOString();
      const endISO = endLocal.toISOString();

      const stepOut = await fetchSingleDaySteps(Health, startLocal, endLocal, errors, sourceFilter, seenSources);
      const hrOut = await fetchSingleDayHeartRate(Health, startISO, endISO, errors, sourceFilter);

      const rec = {
        date: dateStr,
        source: 'health_connect',
        authoritative: true,
        steps: stepOut.steps,
        stepMode: stepOut.mode,
        rhr: hrOut.rhr,
        avgHr: hrOut.avgHr,
        maxHr: hrOut.maxHr,
        weight: null,
        bodyFat: null,
        systolic: null,
        diastolic: null,
        sleep: null
      };
      byDate[dateStr] = rec;
    }

    // Weight over full window (few samples total)
    try {
      const rangeStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0).toISOString();
      const wtRes = await Health.readSamples({
        dataType: 'weight',
        startDate: rangeStart,
        endDate: now.toISOString(),
        limit: 100
      });
      const list = wtRes?.samples || wtRes?.results || [];
      list.forEach((s) => {
        const dt = new Date(s.startDate || s.endDate);
        if (isNaN(dt.getTime())) return;
        const dateStr = formatLocalISO(dt);
        const raw = extractValue(s);
        if (raw == null || raw <= 0 || !byDate[dateStr]) return;
        const unit = String(s.unit || 'kilogram').toLowerCase();
        const lbs = unit.includes('pound') || unit === 'lb' ? raw : raw / 0.45359237;
        byDate[dateStr].weight = Math.round(lbs * 10) / 10;
      });
    } catch (e) {
      errors.push(`weight: ${e?.message || e}`);
    }

    // 4. Recent Workouts / Sports from Health Connect (e.g., Soccer, Running, Cycling, Walking)
    const syncedWorkouts = [];
    try {
      if (typeof Health.queryWorkouts === 'function') {
        const rangeStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0).toISOString();
        const wkRes = await Health.queryWorkouts({
          startDate: rangeStart,
          endDate: now.toISOString(),
          limit: 50
        });
        const wkList = wkRes?.workouts || wkRes?.samples || [];
        wkList.forEach((w) => {
          if (!sampleMatchesSource(w, sourceFilter)) return;
          const stDt = new Date(w.startDate || 0);
          if (isNaN(stDt.getTime())) return;
          const dateStr = formatLocalISO(stDt);
          const rawDurSec = Number(w.duration);
          const calcDurSec = w.endDate ? Math.max(60, (new Date(w.endDate).getTime() - stDt.getTime()) / 1000) : 0;
          const durationMinutes = Math.max(1, Math.round((!isNaN(rawDurSec) && rawDurSec > 0 ? rawDurSec : calcDurSec) / 60));
          const rawType = String(w.workoutType || w.type || 'other');
          const prettyType = rawType
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());
          const srcLabel = w.sourceName || w.sourceId || 'Health Connect';
          const kcal = Number(w.totalEnergyBurned ?? w.calories);
          const distMeters = Number(w.totalDistance ?? w.distance);
          const distMiles = !isNaN(distMeters) && distMeters > 50 ? Math.round((distMeters / 1609.34) * 100) / 100 : null;
          const stableKey = w.platformId || w.id || `${dateStr}_${rawType.toLowerCase()}_${durationMinutes}`;

          syncedWorkouts.push({
            id: `wk_hc_${String(stableKey).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`,
            date: dateStr,
            title: w.title || prettyType,
            activityType: rawType.toLowerCase(),
            durationMinutes,
            distance: distMiles ? `${distMiles} mi` : null,
            rpe: null,
            calories: !isNaN(kcal) && kcal > 0 ? Math.round(kcal) : null,
            avgHr: null,
            maxHr: null,
            source: 'health_connect',
            notes: `Auto-synced from ${srcLabel}`,
            exercises: []
          });
        });
      }
    } catch (e) {
      errors.push(`workouts: ${e?.message || e}`);
    }

    Object.values(byDate).forEach((r) => {
      if (r.steps != null || r.rhr != null || r.avgHr != null || r.weight != null) {
        records.push(r);
      }
    });
    records.sort((a, b) => a.date.localeCompare(b.date));

    const todayKey = formatLocalISO(now);
    const yestDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yestKey = formatLocalISO(yestDate);
    const todaySt = byDate[todayKey]?.steps;
    const todayMode = byDate[todayKey]?.stepMode || 'none';
    const yestSt = byDate[yestKey]?.steps;

    const uniqueErrors = Array.from(new Set(errors)).slice(0, 3);
    const srcNote = seenSources.size > 0 ? ` • Sources: ${Array.from(seenSources).join(', ')}` : '';
    const wkNote = syncedWorkouts.length > 0 ? ` • ${syncedWorkouts.length} activities` : '';
    const diag =
      records.length > 0 || syncedWorkouts.length > 0
        ? `Synced ${records.length} days • Today: ${todaySt != null ? todaySt.toLocaleString() : 0} (${todayMode}) • Yesterday: ${yestSt != null ? yestSt.toLocaleString() : 0}${wkNote}${srcNote}${uniqueErrors.length ? ` | ${uniqueErrors[0]}` : ''}`
        : `${authSummary ? authSummary + ' • ' : ''}${uniqueErrors.length ? 'Errors: ' + uniqueErrors.join(' | ') : 'Health Connect returned 0 records in last 10 days.'}`;

    setLastDiagnostic(diag);
    return { ok: true, records, workouts: syncedWorkouts, diagnostic: diag, errors: uniqueErrors };
  }

  return {
    isNativeAndroid,
    isAutoSyncEnabled,
    setAutoSyncEnabled,
    getPreferredSource,
    setPreferredSource,
    getLastDiagnostic,
    requestPermissions,
    fetchRecentRecords
  };
})();
