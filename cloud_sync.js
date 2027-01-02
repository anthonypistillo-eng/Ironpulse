/* ==========================================================================
   IronPulse — Zero-Dependency Supabase Cloud Sync (Multi-Device & Multi-User)
   ========================================================================== */

window.IronPulseCloudSync = (() => {
  const CFG_KEY = 'ironpulse_cloud_cfg_v1';

  function normalizeBaseUrl(rawUrl) {
    let trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    if (!/^https?:\/\//i.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    }
    try {
      const u = new URL(trimmed);
      return `${u.protocol}//${u.host}`;
    } catch {
      return trimmed.replace(/\/rest\/v1.*$/i, '').replace(/\/+$/, '');
    }
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (!raw) return { enabled: false, url: '', anonKey: '', clubCode: 'my-home-gym' };
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed.enabled && parsed.url && parsed.anonKey && parsed.clubCode),
        url: normalizeBaseUrl(parsed.url),
        anonKey: String(parsed.anonKey || '').trim(),
        clubCode: String(parsed.clubCode || 'my-home-gym').trim().toLowerCase()
      };
    } catch {
      return { enabled: false, url: '', anonKey: '', clubCode: 'my-home-gym' };
    }
  }

  function saveConfig(cfg) {
    const clean = {
      enabled: Boolean(cfg.enabled && cfg.url && cfg.anonKey && cfg.clubCode),
      url: normalizeBaseUrl(cfg.url),
      anonKey: String(cfg.anonKey || '').trim(),
      clubCode: String(cfg.clubCode || 'my-home-gym').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-') || 'my-home-gym'
    };
    localStorage.setItem(CFG_KEY, JSON.stringify(clean));
    return clean;
  }

  function encodeShareCode(cfg) {
    try {
      return btoa(JSON.stringify({ u: cfg.url, k: cfg.anonKey, c: cfg.clubCode }));
    } catch {
      return '';
    }
  }

  function decodeShareCode(code) {
    try {
      const parsed = JSON.parse(atob(String(code || '').trim()));
      if (!parsed.u || !parsed.k) return null;
      return {
        enabled: true,
        url: parsed.u,
        anonKey: parsed.k,
        clubCode: parsed.c || 'my-home-gym'
      };
    } catch {
      return null;
    }
  }

  function headers(cfg, extra = {}) {
    const base = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
      ...extra
    };
    // New Supabase publishable keys (sb_publishable_...) are NOT JWTs and must only be sent in `apikey`.
    // Legacy JWT anon keys (eyJ...) should also be sent in Authorization: Bearer.
    if (cfg.anonKey && cfg.anonKey.startsWith('eyJ')) {
      base.Authorization = `Bearer ${cfg.anonKey}`;
    }
    return base;
  }

  // Merge two arrays of stats cleanly without duplicating same-day Health Connect rows
  function mergeStats(localStats = [], remoteStats = []) {
    const byId = new Map();
    remoteStats.forEach((s) => { if (s) byId.set(s.id || `${s.date}_${s.weight || ''}_${s.steps || ''}`, { ...s }); });
    localStats.forEach((s) => {
      if (!s) return;
      const k = s.id || `${s.date}_${s.weight || ''}_${s.steps || ''}`;
      if (byId.has(k)) {
        const r = byId.get(k);
        byId.set(k, {
          ...r,
          ...s,
          steps: s.authoritative ? s.steps : Math.max(Number(r.steps) || 0, Number(s.steps) || 0) || s.steps || r.steps || null
        });
      } else {
        byId.set(k, { ...s });
      }
    });

    // Deduplicate multiple same-day auto-synced entries cleanly (keep richest entry per date for auto rows)
    const all = Array.from(byId.values());
    const byDateAuto = new Map();
    const finalList = [];
    all.forEach((s) => {
      const isAuto = s.source === 'health_connect' || s.source === 'google_health' || s.source === 'samsung_health';
      if (isAuto && s.date && !s.weight && !s.systolic && !s.notes?.includes('weigh')) {
        const prev = byDateAuto.get(s.date);
        if (!prev) {
          byDateAuto.set(s.date, s);
          finalList.push(s);
        } else {
          prev.steps = Math.max(Number(prev.steps) || 0, Number(s.steps) || 0) || prev.steps || s.steps;
          prev.rhr = prev.rhr || s.rhr;
          prev.avgHr = prev.avgHr || s.avgHr;
          prev.maxHr = prev.maxHr || s.maxHr;
        }
      } else {
        finalList.push(s);
      }
    });

    return finalList.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  function mergeWorkouts(localW = [], remoteW = []) {
    const byId = new Map();
    remoteW.forEach((w) => { if (w && w.id) byId.set(w.id, w); });
    localW.forEach((w) => { if (w && w.id) byId.set(w.id, w); });
    return Array.from(byId.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  function mergeClubStates(localState, remoteState, remoteUpdatedAt) {
    if (!remoteState || !Array.isArray(remoteState.users)) return localState;

    const deletedIds = new Set([...(localState.deletedUserIds || []), ...(remoteState.deletedUserIds || [])]);
    const localMap = new Map((localState.users || []).map((u) => [u.id, u]));
    const remoteMap = new Map((remoteState.users || []).map((u) => [u.id, u]));
    const allIds = new Set([...remoteMap.keys(), ...localMap.keys()]);

    const mergedUsers = [];
    allIds.forEach((id) => {
      if (deletedIds.has(id)) return;
      const loc = localMap.get(id);
      const rem = remoteMap.get(id);
      if (loc && rem) {
        const locTs = Number(loc.updatedAt) || 0;
        const remTs = Number(rem.updatedAt) || 0;
        const locIsEmptyDefault =
          locTs === 0 && (loc.stats || []).length === 0 && (loc.workouts || []).length === 0 && loc.profile?.name === 'You';
        const useRemote = locIsEmptyDefault || remTs > locTs;
        const newerProfile = useRemote ? rem.profile : loc.profile;
        const newerProgram = useRemote ? (rem.program || loc.program) : (loc.program || rem.program);
        mergedUsers.push({
          ...rem,
          ...loc,
          updatedAt: Math.max(locTs, remTs),
          profile: { ...(rem.profile || {}), ...(loc.profile || {}), ...newerProfile },
          program: newerProgram,
          stats: mergeStats(loc.stats, rem.stats),
          workouts: mergeWorkouts(loc.workouts, rem.workouts)
        });
      } else {
        mergedUsers.push(loc || rem);
      }
    });

    if (mergedUsers.length === 0) return localState;

    const activeUserId = mergedUsers.some((u) => u.id === localState.activeUserId)
      ? localState.activeUserId
      : mergedUsers[0].id;

    const mergeById = (a = [], b = []) => {
      const m = new Map();
      (b || []).forEach((x) => { if (x && x.id) m.set(x.id, x); });
      (a || []).forEach((x) => { if (x && x.id) m.set(x.id, x); });
      return Array.from(m.values());
    };

    return {
      ...localState,
      ownedEquipment: Array.from(new Set([...(localState.ownedEquipment || []), ...(remoteState.ownedEquipment || [])])),
      customEquipment: mergeById(localState.customEquipment, remoteState.customEquipment),
      customExercises: mergeById(localState.customExercises, remoteState.customExercises),
      deletedUserIds: Array.from(deletedIds),
      users: mergedUsers,
      activeUserId,
      lastCloudSyncAt: remoteUpdatedAt || new Date().toISOString()
    };
  }

  async function pull(cfg = loadConfig()) {
    const base = normalizeBaseUrl(cfg.url);
    if (!cfg.enabled || !base || !cfg.anonKey) return { ok: false, reason: 'not_configured' };
    const endpoint = `${base}/rest/v1/ironpulse_clubs?club_code=eq.${encodeURIComponent(cfg.clubCode)}&select=club_code,data,updated_at`;
    const res = await fetch(endpoint, { method: 'GET', headers: headers(cfg) });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt || `HTTP ${res.status}` };
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: true, empty: true, data: null };
    }
    return { ok: true, empty: false, data: rows[0].data, updatedAt: rows[0].updated_at };
  }

  async function push(stateObj, cfg = loadConfig()) {
    const base = normalizeBaseUrl(cfg.url);
    if (!cfg.enabled || !base || !cfg.anonKey) return { ok: false, reason: 'not_configured' };
    const endpoint = `${base}/rest/v1/ironpulse_clubs?on_conflict=club_code`;
    const payload = {
      club_code: cfg.clubCode,
      data: stateObj,
      updated_at: new Date().toISOString()
    };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: headers(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt || `HTTP ${res.status}` };
    }
    return { ok: true, updatedAt: payload.updated_at };
  }

  async function sync(localState, cfg = loadConfig()) {
    if (!cfg.enabled) return { ok: false, reason: 'not_configured', state: localState };
    const pulled = await pull(cfg);
    if (!pulled.ok) return { ok: false, error: pulled.error, state: localState };

    const merged = pulled.empty ? localState : mergeClubStates(localState, pulled.data, pulled.updatedAt);
    const pushed = await push(merged, cfg);
    if (!pushed.ok) return { ok: false, error: pushed.error, state: merged };

    merged.lastCloudSyncAt = pushed.updatedAt;
    return { ok: true, state: merged, updatedAt: pushed.updatedAt };
  }

  async function testConnection(cfg) {
    try {
      const res = await pull({ ...cfg, enabled: true });
      if (!res.ok) return { ok: false, message: `Connection failed (${res.status || 'network'}): ${res.error || 'Check URL, Key, and SQL table.'}` };
      return {
        ok: true,
        message: res.empty
          ? 'Connected to Supabase! Ready to create your club cloud record.'
          : 'Connected to Supabase! Existing club data found and ready to sync.'
      };
    } catch (err) {
      return { ok: false, message: `Network error: ${err.message || err}` };
    }
  }

  return {
    loadConfig,
    saveConfig,
    encodeShareCode,
    decodeShareCode,
    mergeClubStates,
    pull,
    push,
    sync,
    testConnection
  };
})();
