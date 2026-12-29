/* ==========================================================================
   IronPulse — Native Android Health Connect Bridge (@capgo/capacitor-health)
   Reads Steps, Heart Rate, Resting HR & Weight from Android Health Connect
   with automatic readSamples fallback & clear sync diagnostics.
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

  function toLocalDate(isoOrDate) {
    if (!isoOrDate) return null;
    const d = new Date(isoOrDate);
    if (isNaN(d.getTime())) return null;
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d - tz).toISOString().slice(0, 10);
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
          message: 'Android Health Connect is not installed or unavailable on this device. Install Health Connect from the Play Store.'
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
      // Fallback without restingHeartRate in case older plugin version rejects it
      try {
        await Health.requestAuthorization({
          read: ['steps', 'heartRate', 'weight'],
          write: []
        });
        setAutoSyncEnabled(true);
        return { ok: true, message: 'Connected to Android Health Connect!' };
      } catch (err2) {
        const msg = `Health Connect permission error: ${err2?.message || err?.message || err}`;
        setLastDiagnostic(msg);
        return { ok: false, message: msg };
      }
    }
  }

  async function fetchRecentRecords(days = 14) {
    const Health = getPlugin();
    if (!Health) return { ok: false, records: [], message: 'Not running in native Android app.' };

    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - Math.max(1, days - 1));
    start.setHours(0, 0, 0, 0);

    const startDate = start.toISOString();
    const endDate = end.toISOString();
    const byDate = {};
    const errors = [];
    let authSummary = '';
    let stepSamplesCount = 0;
    let hrSamplesCount = 0;
    let wtSamplesCount = 0;

    // Check current authorization status for diagnostics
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

    const ensure = (date) => {
      if (!byDate[date]) {
        byDate[date] = {
          date,
          source: 'google_health',
          steps: null,
          rhr: null,
          avgHr: null,
          maxHr: null,
          hrValues: [],
          weight: null,
          bodyFat: null,
          systolic: null,
          diastolic: null,
          sleep: null
        };
      }
      return byDate[date];
    };

    // 1. STEPS — try queryAggregated first, then fallback to readSamples
    let gotAggSteps = false;
    try {
      const stepRes = await Health.queryAggregated({
        dataType: 'steps',
        startDate,
        endDate,
        bucket: 'day',
        aggregation: 'sum'
      });
      const list = stepRes?.samples || stepRes?.results || [];
      list.forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        const val = Number(s.value ?? s.sum ?? s.count);
        if (d && !isNaN(val) && val > 0) {
          ensure(d).steps = Math.max(ensure(d).steps || 0, Math.round(val));
          stepSamplesCount++;
          gotAggSteps = true;
        }
      });
    } catch (e) {
      errors.push(`steps(agg): ${e?.message || e}`);
    }

    if (!gotAggSteps) {
      try {
        const rawSteps = await Health.readSamples({
          dataType: 'steps',
          startDate,
          endDate,
          limit: 1000
        });
        const list = rawSteps?.samples || rawSteps?.results || [];
        list.forEach((s) => {
          const d = toLocalDate(s.startDate || s.endDate);
          const val = Number(s.value ?? s.count);
          if (d && !isNaN(val) && val > 0) {
            ensure(d).steps = (ensure(d).steps || 0) + Math.round(val);
            stepSamplesCount++;
          }
        });
      } catch (e) {
        errors.push(`steps(raw): ${e?.message || e}`);
      }
    }

    // 2. HEART RATE — try readSamples first for accurate daily avg/min/max, fallback to queryAggregated('average')
    let gotRawHr = false;
    try {
      const rawHr = await Health.readSamples({
        dataType: 'heartRate',
        startDate,
        endDate,
        limit: 1000
      });
      const list = rawHr?.samples || rawHr?.results || [];
      list.forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        const val = Number(s.value ?? s.bpm);
        if (d && !isNaN(val) && val >= 30 && val <= 235) {
          ensure(d).hrValues.push(val);
          hrSamplesCount++;
          gotRawHr = true;
        }
      });
    } catch (e) {
      errors.push(`hr(raw): ${e?.message || e}`);
    }

    if (!gotRawHr) {
      try {
        const aggHr = await Health.queryAggregated({
          dataType: 'heartRate',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'average'
        });
        const list = aggHr?.samples || aggHr?.results || [];
        list.forEach((s) => {
          const d = toLocalDate(s.startDate || s.endDate);
          const val = Number(s.value ?? s.average);
          if (d && !isNaN(val) && val >= 30 && val <= 235) {
            ensure(d).avgHr = Math.round(val);
            hrSamplesCount++;
          }
        });
      } catch (e) {
        errors.push(`hr(agg): ${e?.message || e}`);
      }
    }

    // 3. RESTING HEART RATE (if recorded separately)
    try {
      const rhrRes = await Health.readSamples({
        dataType: 'restingHeartRate',
        startDate,
        endDate,
        limit: 100
      });
      const list = rhrRes?.samples || rhrRes?.results || [];
      list.forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        const val = Number(s.value ?? s.bpm);
        if (d && !isNaN(val) && val >= 30 && val <= 160) {
          ensure(d).rhr = Math.round(val);
          hrSamplesCount++;
        }
      });
    } catch {
      // Optional metric; ignore if unsupported
    }

    // 4. WEIGHT
    try {
      const wtRes = await Health.readSamples({
        dataType: 'weight',
        startDate,
        endDate,
        limit: 100
      });
      const list = wtRes?.samples || wtRes?.results || [];
      list.forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        const raw = Number(s.value);
        if (!d || isNaN(raw) || raw <= 0) return;
        const unit = String(s.unit || 'kilogram').toLowerCase();
        const lbs = unit.includes('pound') || unit === 'lb' ? raw : raw / 0.45359237;
        ensure(d).weight = Math.round(lbs * 10) / 10;
        wtSamplesCount++;
      });
    } catch (e) {
      errors.push(`weight: ${e?.message || e}`);
    }

    // Finalize daily HR min/avg/max
    const records = Object.values(byDate)
      .map((r) => {
        if (r.hrValues.length > 0) {
          const sum = r.hrValues.reduce((a, b) => a + b, 0);
          r.avgHr = Math.round(sum / r.hrValues.length);
          if (!r.rhr) r.rhr = Math.round(Math.min(...r.hrValues));
          r.maxHr = Math.round(Math.max(...r.hrValues));
        }
        delete r.hrValues;
        return r;
      })
      .filter((r) => r.steps != null || r.rhr != null || r.avgHr != null || r.weight != null)
      .sort((a, b) => a.date.localeCompare(b.date));

    const diag =
      records.length > 0
        ? `Last sync: ${records.length} days (${stepSamplesCount} step pts, ${hrSamplesCount} HR pts, ${wtSamplesCount} weight pts).`
        : errors.length > 0
        ? `${authSummary ? authSummary + ' • ' : ''}Errors: ${errors.join(' | ')}`
        : `${authSummary ? authSummary + ' • ' : ''}Health Connect returned 0 records in last 14 days.`;

    setLastDiagnostic(diag);
    return { ok: true, records, diagnostic: diag, errors };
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
