/* ==========================================================================
   IronPulse — Native Android Health Connect Bridge (@capgo/capacitor-health)
   Queries local midnight-to-midnight per day so daily totals match Health
   Connect exactly without UTC shifts or sample-limit truncation.
   ========================================================================== */

window.IronPulseNativeHealth = (() => {
  const PREF_KEY = 'ironpulse_hc_enabled_v1';
  const DIAG_KEY = 'ironpulse_hc_last_diag_v1';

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
        read: ['steps', 'heartRate', 'restingHeartRate', 'weight'],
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

  async function fetchSingleDaySteps(Health, dayStartISO, dayEndISO, errors) {
    // Prefer Health Connect's native deduplicated daily aggregate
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
        let total = 0;
        list.forEach((s) => {
          const val = extractValue(s);
          if (val != null && val > 0) total += val;
        });
        if (total > 0) return { steps: Math.round(total), mode: 'agg' };
      }
    } catch (e) {
      errors.push(`stepsAgg: ${e?.message || e}`);
    }

    // Fallback: single-day raw samples (avoids multi-day limit truncation)
    try {
      const raw = await Health.readSamples({
        dataType: 'steps',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 2000
      });
      const list = raw?.samples || raw?.results || [];
      if (list.length > 0) {
        let total = 0;
        list.forEach((s) => {
          const val = extractValue(s);
          if (val != null && val > 0) total += val;
        });
        if (total > 0) return { steps: Math.round(total), mode: 'raw' };
      }
    } catch (e) {
      errors.push(`stepsRaw: ${e?.message || e}`);
    }

    return { steps: null, mode: 'none' };
  }

  async function fetchSingleDayHeartRate(Health, dayStartISO, dayEndISO, errors) {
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
      const list = rhrRes?.samples || rhrRes?.results || [];
      const vals = list.map(extractValue).filter((v) => v != null && v >= 30 && v <= 160);
      if (vals.length > 0) rhr = Math.round(vals[vals.length - 1]);
    } catch {
      // Optional on some devices
    }

    // 2. Try raw heart rate samples for that single day (gives true avg, min & max)
    try {
      const rawHr = await Health.readSamples({
        dataType: 'heartRate',
        startDate: dayStartISO,
        endDate: dayEndISO,
        limit: 1000
      });
      const list = rawHr?.samples || rawHr?.results || [];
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

    // 3. Fallback: aggregated average HR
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

    // Query each local calendar day explicitly (0 = today, 1 = yesterday, ..., days-1)
    for (let offset = 0; offset < days; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const dateStr = formatLocalISO(d);
      const startLocal = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
      const endLocal = offset === 0 ? now : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

      const startISO = startLocal.toISOString();
      const endISO = endLocal.toISOString();

      const stepOut = await fetchSingleDaySteps(Health, startISO, endISO, errors);
      const hrOut = await fetchSingleDayHeartRate(Health, startISO, endISO, errors);

      const rec = {
        date: dateStr,
        source: 'health_connect',
        authoritative: true,
        steps: stepOut.steps,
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
    const yestSt = byDate[yestKey]?.steps;

    const uniqueErrors = Array.from(new Set(errors)).slice(0, 3);
    const diag =
      records.length > 0
        ? `Synced ${records.length} days • Today: ${todaySt != null ? todaySt.toLocaleString() : 0} • Yesterday: ${yestSt != null ? yestSt.toLocaleString() : 0}${uniqueErrors.length ? ` (${uniqueErrors[0]})` : ''}`
        : `${authSummary ? authSummary + ' • ' : ''}${uniqueErrors.length ? 'Errors: ' + uniqueErrors.join(' | ') : 'Health Connect returned 0 records in last 10 days.'}`;

    setLastDiagnostic(diag);
    return { ok: true, records, diagnostic: diag, errors: uniqueErrors };
  }

  return {
    isNativeAndroid,
    isAutoSyncEnabled,
    setAutoSyncEnabled,
    getLastDiagnostic,
    requestPermissions,
    fetchRecentRecords
  };
})();
