/* ==========================================================================
   IronPulse — Native Android Health Connect Bridge (@capgo/capacitor-health v7)
   Uses readSamples() & queryWorkouts() per local calendar day with per-source
   filtering (Fitbit, Samsung Health, Google Fit, or Auto deduplicated).
   ========================================================================== */

window.IronPulseNativeHealth = (() => {
  const PREF_KEY = 'ironpulse_hc_enabled_v1';
  const DIAG_KEY = 'ironpulse_hc_last_diag_v1';
  const SOURCE_KEY = 'ironpulse_hc_source_v1';

  const SOURCE_MATCHERS = {
    fitbit: ['fitbit'],
    samsung: ['shealth', 'samsung', 'sec.android'],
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
    // If plugin returned blank source metadata, allow in auto only; in filtered mode match strictly
    if (!hay.trim()) return false;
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

  function extractValue(sample) {
    if (!sample || typeof sample !== 'object') return null;
    const v = sample.value ?? sample.count ?? sample.bpm ?? sample.sum ?? sample.average;
    const num = Number(v);
    return isNaN(num) ? null : num;
  }

  // Check if a sample belongs to the target local day using midpoint (handles Samsung midnight-aligned records cleanly)
  function belongsToLocalDay(sample, startMs, endMs) {
    const sMs = sample?.startDate ? new Date(sample.startDate).getTime() : NaN;
    const eMs = sample?.endDate ? new Date(sample.endDate).getTime() : sMs;
    if (isNaN(sMs)) return true;
    const mid = isNaN(eMs) ? sMs : (sMs + eMs) / 2;
    return mid >= startMs && mid <= endMs;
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

  async function fetchSingleDaySteps(Health, dayStartLocal, dayEndLocal, errors, sourceFilter = 'auto', seenSources = new Set()) {
    const dayStartISO = dayStartLocal.toISOString();
    const dayEndISO = dayEndLocal.toISOString();
    const startMs = dayStartLocal.getTime();
    const endMs = dayEndLocal.getTime();

    try {
      const raw = await Health.readSamples({
        dataType: 'steps',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 2000,
        ascending: false
      });
      const list = raw?.samples || raw?.results || [];
      if (list.length === 0) return { steps: null, mode: '0pts' };

      const totalsBySource = {};
      let matchedCount = 0;

      list.forEach((s) => {
        const label = s.sourceName || s.sourceId || 'Health Connect';
        if (label) seenSources.add(label);
        if (!belongsToLocalDay(s, startMs, endMs)) return;
        if (!sampleMatchesSource(s, sourceFilter)) return;
        const val = extractValue(s);
        if (val == null || val <= 0) return;
        const srcKey = s.sourceId || s.sourceName || 'default';
        totalsBySource[srcKey] = (totalsBySource[srcKey] || 0) + val;
        matchedCount++;
      });

      const sourceTotals = Object.values(totalsBySource);
      if (sourceTotals.length === 0) {
        return { steps: sourceFilter === 'auto' ? null : 0, mode: `${sourceFilter}:0/${list.length}pts` };
      }

      // Take highest single source in auto mode to avoid double-counting (e.g. Fitbit + S25)
      const best = Math.max(...sourceTotals);
      const tag = sourceFilter === 'auto' ? `auto:${matchedCount}pts` : `${sourceFilter}:${matchedCount}pts`;
      return { steps: Math.round(best), mode: tag };
    } catch (e) {
      errors.push(`steps: ${e?.message || e}`);
      return { steps: null, mode: 'err' };
    }
  }

  async function fetchSingleDayHeartRate(Health, dayStartLocal, dayEndLocal, errors, sourceFilter = 'auto') {
    const dayStartISO = dayStartLocal.toISOString();
    const dayEndISO = dayEndLocal.toISOString();
    const startMs = dayStartLocal.getTime();
    const endMs = dayEndLocal.getTime();
    let rhr = null;
    let avgHr = null;
    let maxHr = null;

    // 1. Dedicated restingHeartRate (if available)
    try {
      const rhrRes = await Health.readSamples({
        dataType: 'restingHeartRate',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 50,
        ascending: false
      });
      const list = (rhrRes?.samples || rhrRes?.results || []).filter(
        (s) => belongsToLocalDay(s, startMs, endMs) && sampleMatchesSource(s, sourceFilter)
      );
      const vals = list.map(extractValue).filter((v) => v != null && v >= 30 && v <= 160);
      if (vals.length > 0) rhr = Math.round(vals[0]);
    } catch {
      // Optional on some devices
    }

    // 2. Heart rate samples for this single day
    try {
      const rawHr = await Health.readSamples({
        dataType: 'heartRate',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 1000,
        ascending: false
      });
      const list = (rawHr?.samples || rawHr?.results || []).filter(
        (s) => belongsToLocalDay(s, startMs, endMs) && sampleMatchesSource(s, sourceFilter)
      );
      const vals = list.map(extractValue).filter((v) => v != null && v >= 30 && v <= 235);
      if (vals.length > 0) {
        avgHr = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        if (!rhr) rhr = Math.round(Math.min(...vals));
        maxHr = Math.round(Math.max(...vals));
      }
    } catch (e) {
      errors.push(`hr: ${e?.message || e}`);
    }

    return { rhr, avgHr, maxHr };
  }

  async function fetchRecentRecords(days = 10) {
    const Health = getPlugin();
    if (!Health) return { ok: false, records: [], workouts: [], message: 'Not running in native Android app.' };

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

    for (let offset = 0; offset < days; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const dateStr = formatLocalISO(d);
      const startLocal = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
      const endLocal = offset === 0 ? now : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

      const stepOut = await fetchSingleDaySteps(Health, startLocal, endLocal, errors, sourceFilter, seenSources);
      const hrOut = await fetchSingleDayHeartRate(Health, startLocal, endLocal, errors, sourceFilter);

      byDate[dateStr] = {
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
    }

    // Weight samples
    try {
      const rangeStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0).toISOString();
      const wtRes = await Health.readSamples({
        dataType: 'weight',
        startDate: rangeStart,
        endDate: now.toISOString(),
        limit: 100,
        ascending: false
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

    // Workouts / Sports (Soccer, Running, Cycling, Walking, etc.)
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
