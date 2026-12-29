/* ==========================================================================
   IronPulse — Native Android Health Connect Bridge (@capgo/capacitor-health)
   Automatically reads Steps, Heart Rate & Weight from Samsung Health / Google
   Health Connect when running inside the IronPulse Android APK.
   ========================================================================== */

window.IronPulseNativeHealth = (() => {
  const PREF_KEY = 'ironpulse_hc_enabled_v1';

  function getPlugin() {
    const cap = window.Capacitor;
    if (!cap) return null;
    if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null;
    return cap.Plugins?.Health || null;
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

  function toLocalDate(isoOrDate) {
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

      await Health.requestAuthorization({
        read: ['steps', 'heartRate', 'weight'],
        write: []
      });

      setAutoSyncEnabled(true);
      return { ok: true, message: 'Connected to Android Health Connect!' };
    } catch (err) {
      return { ok: false, message: `Health Connect permission error: ${err?.message || err}` };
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

    const ensure = (date) => {
      if (!byDate[date]) {
        byDate[date] = {
          date,
          source: 'google_health',
          steps: null,
          rhr: null,
          avgHr: null,
          maxHr: null,
          weight: null,
          bodyFat: null,
          systolic: null,
          diastolic: null,
          sleep: null
        };
      }
      return byDate[date];
    };

    // 1. Daily aggregated Steps
    try {
      const stepRes = await Health.queryAggregated({
        dataType: 'steps',
        startDate,
        endDate,
        bucket: 'day',
        aggregation: 'sum'
      });
      (stepRes?.samples || []).forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        const val = Number(s.value ?? s.values?.sum);
        if (d && !isNaN(val) && val >= 0) {
          ensure(d).steps = Math.round(val);
        }
      });
    } catch (e) {
      console.warn('Health Connect steps read warning:', e);
    }

    // 2. Daily aggregated Heart Rate (avg, min -> rhr estimate, max)
    try {
      const hrRes = await Health.queryAggregated({
        dataType: 'heartRate',
        startDate,
        endDate,
        bucket: 'day',
        aggregation: ['average', 'min', 'max']
      });
      (hrRes?.samples || []).forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        if (!d) return;
        const avg = Number(s.values?.average ?? s.value);
        const min = Number(s.values?.min);
        const max = Number(s.values?.max);
        const rec = ensure(d);
        if (!isNaN(avg) && avg > 25) rec.avgHr = Math.round(avg);
        if (!isNaN(min) && min > 25) rec.rhr = Math.round(min);
        if (!isNaN(max) && max > 35) rec.maxHr = Math.round(max);
      });
    } catch (e) {
      console.warn('Health Connect heartRate read warning:', e);
    }

    // 3. Recent Weight samples (kg -> lbs internally)
    try {
      const wtRes = await Health.readSamples({
        dataType: 'weight',
        startDate,
        endDate
      });
      (wtRes?.samples || []).forEach((s) => {
        const d = toLocalDate(s.startDate || s.endDate);
        const raw = Number(s.value);
        if (!d || isNaN(raw) || raw <= 0) return;
        const unit = String(s.unit || 'kilogram').toLowerCase();
        const lbs = unit.includes('pound') || unit === 'lb' ? raw : raw / 0.45359237;
        ensure(d).weight = Math.round(lbs * 10) / 10;
      });
    } catch (e) {
      console.warn('Health Connect weight read warning:', e);
    }

    const records = Object.values(byDate)
      .filter((r) => r.steps != null || r.rhr != null || r.avgHr != null || r.weight != null)
      .sort((a, b) => a.date.localeCompare(b.date));

    return { ok: true, records };
  }

  return {
    isNativeAndroid,
    isAutoSyncEnabled,
    setAutoSyncEnabled,
    requestPermissions,
    fetchRecentRecords
  };
})();
