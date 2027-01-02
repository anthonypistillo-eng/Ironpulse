/* ==========================================================================
   IronPulse — Multi-User Application Controller, Activity Rings & Leaderboard
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const Data = window.IronPulseData;
  const Charts = window.IronPulseCharts;
  const HealthImport = window.IronPulseHealthImport;
  const CloudSync = window.IronPulseCloudSync;
  const NativeHealth = window.IronPulseNativeHealth;
  const Demos = window.IronPulseDemos;
  const STORAGE_KEY_V2 = 'ironpulse_state_v2';
  const STORAGE_KEY_V1 = 'ironpulse_state_v1';
  const REAL_BACKUP_KEY = 'ironpulse_real_backup_v2';
  const HC_OWNER_KEY = 'ironpulse_hc_owner_user_v1';

  const todayISO = () => Data.localISO();
  let viewScope = 'mine'; // 'mine' | 'all'
  let cloudSyncTimer = null;
  let cloudSyncInFlight = false;
  let cloudStatus = 'local'; // 'local' | 'synced' | 'syncing' | 'error'

  function getDefaultState() {
    const ownedEquipment = Data.EQUIPMENT_LIST.filter((e) => e.defaultOwned).map((e) => e.id);
    const uniqueId = `usr_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const defaultUser = Data.createUser({ id: uniqueId, name: 'You', color: '#fc4c02' }, ownedEquipment);
    defaultUser.isFreshPlaceholder = true;
    return {
      version: 2,
      theme: 'light',
      ownedEquipment,
      customEquipment: [],
      customExercises: [],
      benchMigrated: true,
      users: [defaultUser],
      activeUserId: defaultUser.id
    };
  }

  function isFreshEmptyDevice(st = state) {
    return (
      (st.users || []).length === 1 &&
      (st.users[0].stats || []).length === 0 &&
      (st.users[0].workouts || []).length === 0 &&
      (st.users[0].isFreshPlaceholder || st.users[0].profile?.name === 'You')
    );
  }

  function getHealthConnectOwner() {
    const savedId = localStorage.getItem(HC_OWNER_KEY);
    if (savedId) {
      const found = state.users.find((u) => u.id === savedId);
      if (found) return found;
    }
    return getActiveUser();
  }

  function setHealthConnectOwner(userId) {
    if (userId) localStorage.setItem(HC_OWNER_KEY, userId);
  }

  function loadState() {
    try {
      const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        const def = getDefaultState();
        const users = Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : def.users;
        let owned = Array.isArray(parsed.ownedEquipment) ? [...parsed.ownedEquipment] : def.ownedEquipment;
        const customEquipment = Array.isArray(parsed.customEquipment) ? parsed.customEquipment : [];
        const customExercises = Array.isArray(parsed.customExercises) ? parsed.customExercises : [];

        // One-time migration: add Weight Bench to existing profiles & replace removed barbell moves (RDL/OHP/Row/Rack Pull)
        let benchMigrated = Boolean(parsed.benchMigrated);
        if (!benchMigrated) {
          if (!owned.includes('weight_bench')) owned.push('weight_bench');
          const removedIds = new Set(['barbell_rdl', 'barbell_ohp', 'barbell_bent_row', 'rack_pulls', 'barbell_bench_or_floor_press']);
          users.forEach((u) => {
            const hasOldBarbell = (u.program?.days || []).some((d) =>
              (d.exercises || []).some((ex) => removedIds.has(ex.exerciseId))
            );
            if (hasOldBarbell || !u.program) {
              u.program = Data.generateProgram(u.profile, owned, customExercises);
            }
          });
          benchMigrated = true;
        }

        const activeUserId = users.some((u) => u.id === parsed.activeUserId) ? parsed.activeUserId : users[0].id;
        return {
          ...def,
          ...parsed,
          ownedEquipment: owned,
          customEquipment,
          customExercises,
          benchMigrated,
          users,
          activeUserId
        };
      }

      // Auto-migrate v1 single-user state if present
      const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
      if (rawV1) {
        const old = JSON.parse(rawV1);
        const owned = Array.isArray(old.ownedEquipment)
          ? old.ownedEquipment
          : Data.EQUIPMENT_LIST.filter((e) => e.defaultOwned).map((e) => e.id);
        const migratedUser = Data.createUser(
          {
            id: 'usr_primary',
            name: old.profile?.name || 'You',
            color: '#fc4c02',
            profile: old.profile || {},
            stats: old.stats || [],
            workouts: old.workouts || [],
            program: old.program || null
          },
          owned
        );
        const migrated = {
          version: 2,
          theme: 'light',
          ownedEquipment: owned,
          users: [migratedUser],
          activeUserId: migratedUser.id
        };
        localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
        return migrated;
      }

      return getDefaultState();
    } catch {
      return getDefaultState();
    }
  }

  let state = loadState();

  function getActiveUser() {
    return state.users.find((u) => u.id === state.activeUserId) || state.users[0];
  }

  function isCurrentlyDemoState(st = state) {
    return Boolean(st?.isDemoMode || (st?.users || []).some((u) => String(u.id || '').startsWith('usr_demo_')));
  }

  function saveState(skipCloudSchedule = false) {
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to save state:', err);
    }
    if (!skipCloudSchedule && !isCurrentlyDemoState(state) && CloudSync) {
      const cfg = CloudSync.loadConfig();
      if (cfg.enabled) {
        clearTimeout(cloudSyncTimer);
        cloudSyncTimer = setTimeout(() => runCloudSync(true), 1200);
      }
    }
  }

  function updateCloudStatusUI(status, detail = '') {
    cloudStatus = status;
    const cfg = CloudSync ? CloudSync.loadConfig() : { enabled: false };
    const dotCls = status === 'synced' ? 'connected' : status === 'syncing' ? 'syncing' : status === 'error' ? 'error' : '';
    const deskText =
      status === 'synced' ? 'Cloud Synced' : status === 'syncing' ? 'Syncing...' : status === 'error' ? 'Sync Error' : 'Local Only';
    const mobText =
      status === 'synced' ? 'Cloud' : status === 'syncing' ? 'Sync...' : status === 'error' ? 'Err' : 'Local';

    ['sidebarSyncDot', 'mobileSyncDot'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.className = `sync-dot ${dotCls}`;
    });
    const sLbl = document.getElementById('sidebarSyncLabel');
    const mLbl = document.getElementById('mobileSyncLabel');
    if (sLbl) sLbl.textContent = deskText;
    if (mLbl) mLbl.textContent = mobText;

    const badge = document.getElementById('cloudSyncBadge');
    const meta = document.getElementById('cloudSyncStatusMeta');
    if (badge) {
      badge.className = `badge ${status === 'synced' ? 'badge-good' : status === 'syncing' ? 'badge-accent' : status === 'error' ? 'badge-danger' : 'badge-neutral'}`;
      badge.textContent = deskText;
    }
    if (meta) {
      if (detail) {
        meta.textContent = detail;
      } else if (!cfg.enabled) {
        meta.textContent = 'Not connected — running locally on this device';
      } else if (state.lastCloudSyncAt) {
        const t = new Date(state.lastCloudSyncAt);
        meta.textContent = `Club "${cfg.clubCode}" • Last synced ${isNaN(t) ? 'just now' : t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
      } else {
        meta.textContent = `Connected to club "${cfg.clubCode}"`;
      }
    }
  }

  function showCloudFeedback(tone, msg) {
    const box = document.getElementById('cloudSyncFeedback');
    if (!box) return;
    if (!msg) {
      box.style.display = 'none';
      return;
    }
    box.className = `pace-banner ${tone} mb-12 text-xs`;
    box.textContent = msg;
    box.style.display = 'block';
  }

  async function runCloudSync(silent = false) {
    if (!CloudSync) {
      showCloudFeedback('danger', 'Cloud sync module (cloud_sync.js) failed to load.');
      return;
    }
    if (cloudSyncInFlight) return;
    if (isCurrentlyDemoState(state)) {
      const msg = 'Demo Mode is active — click "Exit Demo & Switch to My Real Data" at the top of the screen before syncing to Cloud.';
      showCloudFeedback('warn', msg);
      if (!silent) showToast(msg);
      return;
    }
    const cfg = CloudSync.loadConfig();
    if (!cfg.enabled) {
      updateCloudStatusUI('local');
      return;
    }
    cloudSyncInFlight = true;
    updateCloudStatusUI('syncing');
    if (!silent) showCloudFeedback('neutral', `Syncing club "${cfg.clubCode}" with ${cfg.url}...`);
    try {
      const res = await CloudSync.sync(state, cfg);
      if (res.ok) {
        state = res.state;
        saveState(true);
        updateCloudStatusUI('synced');
        showCloudFeedback('good', `Synced successfully with club "${cfg.clubCode}"!`);
        renderAll();
        if (!silent) showToast('Synced with Cloud!');
      } else {
        const errTxt = res.error || 'Sync failed — check Supabase URL, Key & SQL grants.';
        updateCloudStatusUI('error', errTxt);
        showCloudFeedback('danger', `Sync failed: ${errTxt}`);
        if (!silent) showToast(`Cloud sync error: ${errTxt}`);
      }
    } catch (err) {
      const errTxt = err.message || 'Network unavailable';
      updateCloudStatusUI('error', errTxt);
      showCloudFeedback('danger', `Network error: ${errTxt}`);
      if (!silent) showToast('Cloud sync offline — saved locally.');
    } finally {
      cloudSyncInFlight = false;
    }
  }

  function setViewScope(scope) {
    viewScope = scope === 'all' ? 'all' : 'mine';
    document.querySelectorAll('[data-scope]').forEach((btn) => {
      if (btn.classList.contains('seg-btn')) {
        btn.classList.toggle('active', btn.dataset.scope === viewScope);
      }
    });
    renderDashboard();
    renderStatsView();
    renderHistory();
  }

  document.querySelectorAll('[data-scope]').forEach((btn) => {
    btn.addEventListener('click', () => setViewScope(btn.dataset.scope));
  });

  ['sidebarSyncBtn', 'mobileSyncBtn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      if (CloudSync && CloudSync.loadConfig().enabled) {
        runCloudSync(false);
      } else {
        switchView('history');
        document.getElementById('cloudUrl')?.focus();
        showToast('Enter your Supabase URL & Key below to enable automatic cloud sync.');
      }
    });
  });

  // --- Toast Notification ---
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  // --- Helpers ---
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toDisplayWeight(lbs, unit) {
    const u = unit || getActiveUser().profile.unit || 'lbs';
    if (lbs == null || isNaN(lbs)) return '';
    return u === 'kg' ? Data.lbsToKg(lbs) : Math.round(lbs * 10) / 10;
  }

  function fromInputWeight(val) {
    const num = parseFloat(val);
    if (isNaN(num) || num <= 0) return null;
    const u = getActiveUser().profile.unit || 'lbs';
    return u === 'kg' ? Data.kgToLbs(num) : num;
  }

  function getTotalHeightInches(user = getActiveUser()) {
    return (Number(user.profile.heightFeet) || 0) * 12 + (Number(user.profile.heightInches) || 0);
  }

  function getLatestStat(user, predicate = () => true) {
    const sorted = [...(user.stats || [])]
      .filter(predicate)
      .sort((a, b) => b.date.localeCompare(a.date));
    return sorted[0] || null;
  }

  function getCurrentWeightLbs(user = getActiveUser()) {
    const latestW = getLatestStat(user, (s) => s.weight != null && !isNaN(s.weight));
    return latestW ? latestW.weight : user.profile.currentWeight;
  }

  function eqLabel(id) {
    const all = Data.getAllEquipment(state.customEquipment);
    const found = all.find((e) => e.id === id);
    return found ? found.name : id;
  }

  // --- Theme Handling ---
  function applyTheme() {
    const theme = state.theme || 'light';
    document.documentElement.setAttribute('data-theme', theme);
    const deskBtn = document.getElementById('desktopThemeToggle');
    const mobBtn = document.getElementById('mobileThemeToggle');
    if (deskBtn) deskBtn.textContent = theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme';
    if (mobBtn) mobBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveState();
    applyTheme();
  }

  document.getElementById('desktopThemeToggle')?.addEventListener('click', toggleTheme);
  document.getElementById('mobileThemeToggle')?.addEventListener('click', toggleTheme);

  // --- View Routing ---
  let currentView = 'dashboard';
  function switchView(viewId) {
    currentView = viewId;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${viewId}`));
    document.querySelectorAll('[data-view]').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewId));
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderAll();
  }

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.jump));
  });

  // ========================================================================
  // MODALS: USER SWITCHER, ADD/EDIT MEMBER & VIEW MEMBER PROFILE
  // ========================================================================
  let selectedNewColor = Data.AVATAR_COLORS[1];
  let editingUserId = null;

  function openModal(id) {
    document.getElementById(id)?.classList.add('open');
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.remove('open');
  }

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  function resetUserFormToAddMode() {
    editingUserId = null;
    const form = document.getElementById('addUserForm');
    if (form) form.reset();
    document.getElementById('newUserSteps').value = 10000;
    document.getElementById('newUserAge').value = 35;
    document.getElementById('newUserFeet').value = 5;
    document.getElementById('newUserInches').value = 10;
    document.getElementById('newUserUnit').value = 'lbs';
    document.getElementById('newUserShareWeight').checked = true;
    selectedNewColor = Data.AVATAR_COLORS[state.users.length % Data.AVATAR_COLORS.length];
    document.getElementById('userFormHeading').textContent = 'Add New Competitor';
    document.getElementById('userFormSubmitBtn').textContent = '+ Add & Switch to Member';
    document.getElementById('cancelEditUserBtn').style.display = 'none';
    renderUserSwatches();
  }

  function startEditingUser(uid) {
    const u = state.users.find((x) => x.id === uid);
    if (!u) return;
    editingUserId = u.id;
    document.getElementById('newUserName').value = u.profile.name || '';
    document.getElementById('newUserGoal').value = u.profile.goal || 'weight_loss';
    document.getElementById('newUserSteps').value = u.profile.dailyStepGoal || 10000;
    document.getElementById('newUserAge').value = u.profile.age || 35;
    document.getElementById('newUserFeet').value = u.profile.heightFeet || 5;
    document.getElementById('newUserInches').value = u.profile.heightInches || 10;
    document.getElementById('newUserUnit').value = u.profile.unit || 'lbs';
    document.getElementById('newUserShareWeight').checked = u.profile.shareWeightPublicly !== false;
    selectedNewColor = u.profile.color || Data.AVATAR_COLORS[0];

    document.getElementById('userFormHeading').textContent = `Edit Member: ${u.profile.name}`;
    document.getElementById('userFormSubmitBtn').textContent = 'Save Member Changes';
    document.getElementById('cancelEditUserBtn').style.display = 'inline-flex';
    renderUserSwatches();
    document.getElementById('newUserName')?.focus();
  }

  function renderUserSwatches() {
    const swatches = document.getElementById('newUserSwatches');
    if (!swatches) return;
    swatches.innerHTML = Data.AVATAR_COLORS.map(
      (c) => `<button type="button" class="swatch-btn ${c === selectedNewColor ? 'selected' : ''}" data-swatch="${c}" style="background:${c};" aria-label="Color ${c}"></button>`
    ).join('');
    swatches.querySelectorAll('[data-swatch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedNewColor = btn.dataset.swatch;
        renderUserSwatches();
      });
    });
  }

  function renderUserModal() {
    const list = document.getElementById('userSwitcherList');
    if (list) {
      list.innerHTML = state.users
        .map((u) => {
          const isActive = u.id === state.activeUserId;
          const m = Data.computeUserMetrics(u, 7);
          const goalLbl = Data.GOALS[u.profile.goal]?.shortLabel || 'Fitness';
          return `
            <div class="user-list-item ${isActive ? 'active' : ''}" data-select-user="${u.id}">
              <div class="flex-row">
                <span class="avatar" style="background:${escapeHtml(u.profile.color || '#fc4c02')};">${escapeHtml(Data.getInitials(u.profile.name))}</span>
                <div>
                  <div style="font-weight:700;">${escapeHtml(u.profile.name)} ${isActive ? '<span class="badge badge-accent">Active</span>' : ''}</div>
                  <div class="text-xs text-muted num">${escapeHtml(goalLbl)} • ${m.workoutsCount} workouts (7d) • ${m.todaySteps.toLocaleString()} steps today</div>
                </div>
              </div>
              <div class="flex-row" style="gap:5px;">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-user="${u.id}" title="Edit member">Edit</button>
                ${state.users.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-delete-user="${u.id}" title="Remove member">&times;</button>` : ''}
              </div>
            </div>
          `;
        })
        .join('');

      list.querySelectorAll('[data-select-user]').forEach((row) => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('[data-delete-user]') || e.target.closest('[data-edit-user]')) return;
          const uid = row.dataset.selectUser;
          if (uid !== state.activeUserId) {
            state.activeUserId = uid;
            activeExercises = [];
            saveState();
            renderAll();
            showToast(`Switched to ${getActiveUser().profile.name}`);
          }
          closeModal('userModal');
        });
      });

      list.querySelectorAll('[data-edit-user]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          startEditingUser(btn.dataset.editUser);
        });
      });

      list.querySelectorAll('[data-delete-user]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const uid = btn.dataset.deleteUser;
          const target = state.users.find((u) => u.id === uid);
          if (!target || state.users.length <= 1) return;
          if (!confirm(`Remove ${target.profile.name} and their logged history?`)) return;
          state.users = state.users.filter((u) => u.id !== uid);
          state.deletedUserIds = Array.from(new Set([...(state.deletedUserIds || []), uid]));
          if (state.activeUserId === uid) state.activeUserId = state.users[0].id;
          if (editingUserId === uid) resetUserFormToAddMode();
          saveState();
          renderUserModal();
          renderAll();
          showToast(`Removed ${target.profile.name}.`);
        });
      });
    }

    renderUserSwatches();
  }

  function openUserSwitcher(editId = null) {
    resetUserFormToAddMode();
    renderUserModal();
    if (editId) startEditingUser(editId);
    openModal('userModal');
  }

  ['desktopUserSwitcher', 'mobileUserPill', 'dashAddMemberBtn', 'competeAddMemberBtn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => openUserSwitcher(null));
  });

  document.getElementById('cancelEditUserBtn')?.addEventListener('click', resetUserFormToAddMode);

  document.getElementById('addUserForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (document.getElementById('newUserName').value || '').trim();
    if (!name) return;
    const goal = document.getElementById('newUserGoal').value || 'weight_loss';
    const dailyStepGoal = parseInt(document.getElementById('newUserSteps').value, 10) || 10000;
    const age = parseInt(document.getElementById('newUserAge').value, 10) || 35;
    const heightFeet = parseInt(document.getElementById('newUserFeet').value, 10) || 5;
    const heightInches = parseInt(document.getElementById('newUserInches').value, 10) || 10;
    const unit = document.getElementById('newUserUnit').value || 'lbs';
    const shareWeightPublicly = Boolean(document.getElementById('newUserShareWeight').checked);

    if (editingUserId) {
      const target = state.users.find((u) => u.id === editingUserId);
      if (target) {
        const goalChanged = target.profile.goal !== goal;
        target.profile.name = name;
        target.profile.color = selectedNewColor;
        target.profile.goal = goal;
        target.profile.dailyStepGoal = dailyStepGoal;
        target.profile.age = age;
        target.profile.heightFeet = heightFeet;
        target.profile.heightInches = heightInches;
        target.profile.unit = unit;
        target.profile.shareWeightPublicly = shareWeightPublicly;
        target.updatedAt = Date.now();
        if (goalChanged) {
          target.program = Data.generateProgram(target.profile, state.ownedEquipment);
        }
        saveState();
        resetUserFormToAddMode();
        renderUserModal();
        renderAll();
        showToast(`Updated ${name}'s profile!`);
      }
      return;
    }

    const newUser = Data.createUser(
      {
        name,
        color: selectedNewColor,
        profile: { goal, dailyStepGoal, age, heightFeet, heightInches, unit, shareWeightPublicly }
      },
      state.ownedEquipment
    );

    state.users.push(newUser);
    state.activeUserId = newUser.id;
    activeExercises = [];
    saveState();

    resetUserFormToAddMode();
    closeModal('userModal');
    renderAll();
    showToast(`Added ${name} and switched active profile!`);
  });

  function openMemberDetail(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    const m = Data.computeUserMetrics(user, 7);
    const goalLbl = Data.GOALS[user.profile.goal]?.label || 'Fitness';
    const unit = user.profile.unit || 'lbs';

    const avatar = document.getElementById('mdAvatar');
    avatar.textContent = Data.getInitials(user.profile.name);
    avatar.style.background = user.profile.color || '#fc4c02';
    document.getElementById('memberDetailTitle').textContent = user.profile.name;
    document.getElementById('mdGoalSub').textContent = `${goalLbl} • ${m.streak} day streak`;

    Charts.renderActivityRings(document.getElementById('mdRings'), m.rings);

    const wtRow =
      user.profile.shareWeightPublicly !== false && m.currentWeight
        ? `${Data.formatWeight(m.currentWeight, unit)} (${m.goalPct}% to goal)`
        : `${m.goalPct}% toward goal`;

    document.getElementById('mdMetricsList').innerHTML = `
      <div class="ring-stat-row">
        <div><div class="ring-label">Today's Steps</div><div class="ring-val num">${m.todaySteps.toLocaleString()}</div></div>
        <span class="badge badge-info num">7d avg ${m.avgDailySteps.toLocaleString()}</span>
      </div>
      <div class="ring-stat-row">
        <div><div class="ring-label">Workouts (7d)</div><div class="ring-val num">${m.workoutsCount} (${m.totalMinutes} min)</div></div>
        <span class="badge badge-good num">${m.rings.workouts.pct}%</span>
      </div>
      <div class="ring-stat-row">
        <div><div class="ring-label">Goal Progress</div><div class="ring-val num" style="font-size:0.92rem;">${escapeHtml(wtRow)}</div></div>
      </div>
      <div class="ring-stat-row">
        <div><div class="ring-label">Resting HR / BP</div><div class="ring-val num" style="font-size:0.92rem;">${m.latestRhr ? `${m.latestRhr} bpm` : '—'} • ${m.latestBP ? `${m.latestBP.systolic}/${m.latestBP.diastolic}` : '—'}</div></div>
      </div>
    `;

    const recentEl = document.getElementById('mdRecentWorkouts');
    const recent = (user.workouts || []).slice(0, 4);
    if (recent.length === 0) {
      recentEl.innerHTML = `<div class="text-sm text-muted">No workouts logged yet.</div>`;
    } else {
      recentEl.innerHTML = recent
        .map(
          (w) => `
        <div class="feed-item" style="padding:9px 0;">
          <div class="feed-body">
            <div style="font-weight:700; font-size:0.9rem;">${escapeHtml(w.title)}</div>
            <div class="text-xs text-muted num">${escapeHtml(w.date)} • ${w.durationMinutes} min • ${(w.exercises || []).length} exercises${w.calories ? ` • ${w.calories} kcal` : ''}</div>
          </div>
        </div>
      `
        )
        .join('');
    }

    const editBtn = document.getElementById('mdEditBtn');
    if (editBtn) {
      editBtn.onclick = () => {
        closeModal('memberDetailModal');
        openUserSwitcher(user.id);
      };
    }

    const swBtn = document.getElementById('mdSwitchBtn');
    if (user.id === state.activeUserId) {
      swBtn.style.display = 'none';
    } else {
      swBtn.style.display = 'inline-flex';
      swBtn.onclick = () => {
        state.activeUserId = user.id;
        activeExercises = [];
        saveState();
        closeModal('memberDetailModal');
        renderAll();
        showToast(`Switched to ${user.profile.name}`);
      };
    }

    openModal('memberDetailModal');
  }

  // ========================================================================
  // LEADERBOARD STATE & CONTROLS
  // ========================================================================
  let lbMetric = 'steps';
  let lbWindow = 7;

  document.querySelectorAll('[data-lb-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      lbMetric = btn.dataset.lbMetric;
      document.querySelectorAll('[data-lb-metric]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCompeteView();
    });
  });

  document.querySelectorAll('[data-lb-window]').forEach((btn) => {
    btn.addEventListener('click', () => {
      lbWindow = Number(btn.dataset.lbWindow);
      document.querySelectorAll('[data-lb-window]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCompeteView();
    });
  });

  // ========================================================================
  // ACTIVE WORKOUT POP-OUT SESSION, TIMERS & SPORT LOGGER
  // ========================================================================
  let activeExercises = [];
  let workoutSessionActive = false;
  let selectedSportType = 'soccer';
  let timerInterval = null;
  let timerSeconds = 0;
  let timerRunning = false;
  let restInterval = null;
  let restRemaining = 0;

  function formatHMS(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function startSessionStopwatch() {
    if (timerRunning) return;
    timerRunning = true;
    timerInterval = setInterval(() => {
      timerSeconds += 1;
      updateTimerDisplay();
    }, 1000);
    updateTimerDisplay();
  }

  function pauseSessionStopwatch() {
    clearInterval(timerInterval);
    timerRunning = false;
    updateTimerDisplay();
  }

  function updateTimerDisplay() {
    const formatted = formatHMS(timerSeconds);
    const disp = document.getElementById('workoutTimerDisplay');
    const resumeTimer = document.getElementById('resumeBarTimer');
    const btn = document.getElementById('timerStartPauseBtn');
    if (disp) disp.textContent = formatted;
    if (resumeTimer) resumeTimer.textContent = formatted;
    if (btn) btn.textContent = timerRunning ? 'Pause' : timerSeconds > 0 ? 'Resume' : 'Start';
  }

  function openActiveWorkoutOverlay() {
    workoutSessionActive = true;
    document.getElementById('activeWorkoutOverlay')?.classList.add('open');
    document.getElementById('resumeWorkoutBar')?.classList.remove('visible');
    document.body.style.overflow = 'hidden';
    if (!timerRunning && timerSeconds === 0) startSessionStopwatch();
    renderActiveExercises();
  }

  function minimizeActiveWorkoutOverlay() {
    document.getElementById('activeWorkoutOverlay')?.classList.remove('open');
    document.body.style.overflow = '';
    if (workoutSessionActive) {
      const title = (document.getElementById('wkTitle')?.value || '').trim() || 'Active Workout';
      const barTitle = document.getElementById('resumeBarTitle');
      if (barTitle) barTitle.textContent = title;
      document.getElementById('resumeWorkoutBar')?.classList.add('visible');
    }
  }

  function resetActiveWorkoutSession() {
    clearInterval(timerInterval);
    clearInterval(restInterval);
    timerRunning = false;
    timerSeconds = 0;
    restRemaining = 0;
    workoutSessionActive = false;
    activeExercises = [];
    document.getElementById('activeWorkoutOverlay')?.classList.remove('open');
    document.getElementById('resumeWorkoutBar')?.classList.remove('visible');
    document.body.style.overflow = '';
    const pill = document.getElementById('restTimerPill');
    if (pill) {
      pill.textContent = 'Rest: Ready';
      pill.style.borderColor = '';
    }
    updateTimerDisplay();
    renderActiveExercises();
  }

  document.getElementById('timerStartPauseBtn')?.addEventListener('click', () => {
    if (timerRunning) pauseSessionStopwatch();
    else startSessionStopwatch();
  });

  document.getElementById('awMinimizeBtn')?.addEventListener('click', minimizeActiveWorkoutOverlay);
  document.getElementById('resumeWorkoutBar')?.addEventListener('click', openActiveWorkoutOverlay);

  document.getElementById('awDiscardBtn')?.addEventListener('click', () => {
    if (!confirm('Discard this workout in progress?')) return;
    resetActiveWorkoutSession();
    showToast('Workout discarded.');
  });

  function openFinishWorkoutModal() {
    if (activeExercises.length === 0) {
      showToast('Add at least one exercise before finishing.');
      return;
    }
    const completedSets = activeExercises.reduce((acc, ex) => acc + ex.sets.filter((s) => s.done).length, 0);
    const totalSets = activeExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
    const minsFromTimer = Math.max(1, Math.round(timerSeconds / 60));
    const title = (document.getElementById('wkTitle')?.value || '').trim() || 'Home Gym Workout';

    document.getElementById('finishModalTitle').textContent = title;
    document.getElementById('finishSummaryBanner').textContent = `${activeExercises.length} exercises • ${completedSets}/${totalSets} sets checked • ${formatHMS(timerSeconds)} elapsed`;
    document.getElementById('wkDate').value = todayISO();
    const durEl = document.getElementById('wkDuration');
    if (durEl) durEl.value = timerSeconds >= 60 ? minsFromTimer : Number(durEl.value) || 45;
    openModal('finishWorkoutModal');
  }

  document.getElementById('awFinishBtn')?.addEventListener('click', openFinishWorkoutModal);
  document.getElementById('awFinishBottomBtn')?.addEventListener('click', openFinishWorkoutModal);

  document.getElementById('startEmptyWorkoutBtn')?.addEventListener('click', () => {
    document.getElementById('wkTitle').value = 'Freestyle Home Gym Session';
    document.getElementById('wkDuration').value = 45;
    activeExercises = [];
    openActiveWorkoutOverlay();
  });

  // Sport / Standalone Activity Quick Logger (Soccer, Running, Cycling, etc.)
  function renderSportChips() {
    const grid = document.getElementById('sportChipGrid');
    if (!grid) return;
    const sports = Data.ACTIVITY_TYPES.filter((a) => a.id !== 'strength');
    grid.innerHTML = sports
      .map(
        (s) =>
          `<button type="button" class="sport-chip ${s.id === selectedSportType ? 'active' : ''}" data-sport-chip="${s.id}">${s.emoji} ${escapeHtml(s.label)}</button>`
      )
      .join('');
    grid.querySelectorAll('[data-sport-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSportType = btn.dataset.sportChip;
        const meta = Data.getActivityMeta(selectedSportType);
        const titleEl = document.getElementById('actTitle');
        if (titleEl && meta) titleEl.value = meta.label;
        renderSportChips();
      });
    });
  }

  document.getElementById('quickActivityForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const user = getActiveUser();
    const title = (document.getElementById('actTitle').value || '').trim() || Data.getActivityMeta(selectedSportType).label;
    const date = document.getElementById('actDate').value || todayISO();
    const durationMinutes = parseInt(document.getElementById('actDuration').value, 10) || 45;
    const distance = (document.getElementById('actDistance').value || '').trim() || null;
    const calories = parseInt(document.getElementById('actCalories').value, 10) || null;
    const avgHr = parseInt(document.getElementById('actAvgHr').value, 10) || null;
    const maxHr = parseInt(document.getElementById('actMaxHr').value, 10) || null;
    const rpe = parseInt(document.getElementById('actRpe').value, 10) || 7;
    const notes = (document.getElementById('actNotes').value || '').trim();

    user.workouts.unshift({
      id: `wk_${Date.now()}`,
      date,
      title,
      activityType: selectedSportType,
      durationMinutes,
      distance,
      rpe,
      calories,
      avgHr,
      maxHr,
      notes,
      exercises: []
    });
    saveState();

    document.getElementById('actDistance').value = '';
    document.getElementById('actCalories').value = '';
    document.getElementById('actAvgHr').value = '';
    document.getElementById('actMaxHr').value = '';
    document.getElementById('actNotes').value = '';
    renderAll();
    showToast(`Logged ${Data.getActivityMeta(selectedSportType).emoji} "${title}" (${durationMinutes} min)!`);
    switchView('dashboard');
  });

  function renderWorkoutLauncher() {
    const user = getActiveUser();
    const days = user.program?.days || [];
    const goalMeta = Data.GOALS[user.profile.goal] || Data.GOALS.weight_loss;

    const actDateEl = document.getElementById('actDate');
    if (actDateEl && !actDateEl.value) actDateEl.value = todayISO();
    renderSportChips();

    if (days.length > 0) {
      const nextIdx = user.workouts.length % days.length;
      const nextDay = days[nextIdx];
      const titleEl = document.getElementById('launcherNextTitle');
      const metaEl = document.getElementById('launcherNextMeta');
      const chipsEl = document.getElementById('launcherNextChips');
      const startBtn = document.getElementById('launcherStartNextBtn');
      if (titleEl) titleEl.textContent = `${nextDay.dayLabel}: ${nextDay.title}`;
      if (metaEl) metaEl.textContent = `~${nextDay.estMinutes} min • ${nextDay.exercises.length} exercises • ${goalMeta.repScheme}`;
      if (chipsEl) {
        chipsEl.innerHTML = nextDay.exercises.map((ex) => `<span class="eq-pill">${escapeHtml(ex.name)}</span>`).join('');
      }
      if (startBtn) startBtn.onclick = () => loadProgramDayIntoLogger(nextIdx);
    }

    const listEl = document.getElementById('launcherProgramDays');
    if (listEl) {
      listEl.innerHTML = days
        .map(
          (d, idx) => `
        <div class="ring-stat-row" style="padding:11px 13px;">
          <div style="min-width:0; flex:1;">
            <div style="font-weight:700; font-size:0.9rem;">${escapeHtml(d.dayLabel)}: ${escapeHtml(d.title)}</div>
            <div class="text-xs text-muted">${d.exercises.length} exercises • ~${d.estMinutes} min</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-launch-day="${idx}">▶ Start</button>
        </div>
      `
        )
        .join('');
      listEl.querySelectorAll('[data-launch-day]').forEach((btn) => {
        btn.addEventListener('click', () => loadProgramDayIntoLogger(Number(btn.dataset.launchDay)));
      });
    }
  }

  function startRestTimer(seconds) {
    clearInterval(restInterval);
    restRemaining = seconds;
    const pill = document.getElementById('restTimerPill');
    const renderRest = () => {
      if (!pill) return;
      if (restRemaining <= 0) {
        clearInterval(restInterval);
        pill.textContent = 'Rest: Done!';
        pill.style.borderColor = 'var(--ring-ex)';
        showToast('Rest complete — time for your next set!');
      } else {
        const m = Math.floor(restRemaining / 60);
        const s = restRemaining % 60;
        pill.textContent = `Rest: ${m}:${String(s).padStart(2, '0')}`;
        pill.style.borderColor = 'var(--accent)';
      }
    };
    renderRest();
    restInterval = setInterval(() => {
      restRemaining -= 1;
      renderRest();
    }, 1000);
  }

  document.querySelectorAll('.rest-trigger').forEach((btn) => {
    btn.addEventListener('click', () => startRestTimer(Number(btn.dataset.seconds) || 60));
  });

  function populateExercisePicker() {
    const picker = document.getElementById('exercisePicker');
    if (!picker) return;
    const owned = state.ownedEquipment;
    const allEx = Data.getAllExercises(state.customExercises);
    const matched = allEx.filter((ex) => ex.equipment.every((e) => owned.includes(e)));
    const others = allEx.filter((ex) => !ex.equipment.every((e) => owned.includes(e)));

    let html = '<optgroup label="Matches Your Home Gym">';
    matched.forEach((ex) => {
      html += `<option value="${ex.id}">${escapeHtml(ex.name)} (${escapeHtml(ex.muscle)})</option>`;
    });
    html += '</optgroup>';

    if (others.length > 0) {
      html += '<optgroup label="Other Equipment">';
      others.forEach((ex) => {
        html += `<option value="${ex.id}">${escapeHtml(ex.name)} (${escapeHtml(ex.muscle)})</option>`;
      });
      html += '</optgroup>';
    }
    picker.innerHTML = html;
  }

  function loadProgramDayIntoLogger(dayIndex) {
    const day = getActiveUser().program?.days?.[dayIndex];
    if (!day) return;
    document.getElementById('wkTitle').value = day.title;
    document.getElementById('wkDuration').value = day.estMinutes || 45;
    document.getElementById('wkDate').value = todayISO();

    activeExercises = day.exercises.map((ex) => {
      const numSets = Math.max(1, Number(ex.sets) || 3);
      const sets = [];
      for (let i = 0; i < numSets; i++) {
        sets.push({
          reps: ex.type === 'cardio' ? `${ex.targetMinutes || 20} min` : String(ex.reps || '10'),
          weight: '',
          done: false
        });
      }
      return {
        exerciseId: ex.exerciseId || ex.id || '',
        name: ex.name,
        equipment: ex.equipment || [],
        type: ex.type || 'strength',
        cue: ex.cue || '',
        sets
      };
    });

    openActiveWorkoutOverlay();
    showToast(`Started "${day.title}"!`);
  }

  document.getElementById('addLibraryExBtn')?.addEventListener('click', () => {
    const id = document.getElementById('exercisePicker')?.value;
    const ex = Data.getAllExercises(state.customExercises).find((e) => e.id === id);
    if (!ex) return;
    activeExercises.push({
      exerciseId: ex.id,
      name: ex.name,
      pattern: ex.pattern,
      equipment: ex.equipment,
      type: ex.type,
      cue: ex.cue,
      sets:
        ex.type === 'cardio'
          ? [{ reps: '20 min', weight: '', done: false }]
          : [
              { reps: '10', weight: '', done: false },
              { reps: '10', weight: '', done: false },
              { reps: '10', weight: '', done: false }
            ]
    });
    renderActiveExercises();
  });

  function openExerciseDemo(exerciseObj) {
    if (!Demos) return;
    const allEx = Data.getAllExercises(state.customExercises);
    const libMatch =
      allEx.find((e) => e.id === (exerciseObj.exerciseId || exerciseObj.id)) ||
      allEx.find((e) => e.name.toLowerCase() === (exerciseObj.name || '').toLowerCase());
    const merged = { ...(libMatch || {}), ...(exerciseObj || {}) };
    const info = Demos.getDemoData(merged);

    document.getElementById('demoExTitle').textContent = info.name;
    document.getElementById('demoExPattern').textContent = info.label;
    document.getElementById('demoExTempo').textContent = info.tempo;
    document.getElementById('demoSvgMount').innerHTML = info.svg;

    const stage = document.getElementById('demoStage');
    const pauseBtn = document.getElementById('demoPauseBtn');
    if (stage) stage.classList.remove('paused');
    if (pauseBtn) pauseBtn.textContent = 'Pause Animation';

    const cueBox = document.getElementById('demoExCueBox');
    if (cueBox) {
      if (info.cue) {
        cueBox.style.display = 'block';
        cueBox.innerHTML = `<strong>Coach Cue:</strong> ${escapeHtml(info.cue)}`;
      } else {
        cueBox.style.display = 'none';
      }
    }

    document.getElementById('demoStepsList').innerHTML = info.steps
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join('');
    document.getElementById('demoAvoidText').textContent = info.avoid;

    const ytLink = document.getElementById('demoYoutubeLink');
    if (ytLink) ytLink.href = info.youtubeUrl;

    openModal('exerciseDemoModal');
  }

  document.getElementById('demoPauseBtn')?.addEventListener('click', () => {
    const stage = document.getElementById('demoStage');
    const btn = document.getElementById('demoPauseBtn');
    if (!stage || !btn) return;
    const isPaused = stage.classList.toggle('paused');
    btn.textContent = isPaused ? 'Resume Animation' : 'Pause Animation';
  });

  document.getElementById('previewLibraryExBtn')?.addEventListener('click', () => {
    const id = document.getElementById('exercisePicker')?.value;
    const ex = Data.getAllExercises(state.customExercises).find((e) => e.id === id);
    if (ex) openExerciseDemo(ex);
  });

  document.getElementById('addCustomExBtn')?.addEventListener('click', () => {
    const input = document.getElementById('customExName');
    const name = (input?.value || '').trim();
    if (!name) {
      showToast('Enter a custom exercise name first.');
      return;
    }
    activeExercises.push({
      name,
      equipment: [],
      type: 'strength',
      cue: '',
      sets: [
        { reps: '10', weight: '', done: false },
        { reps: '10', weight: '', done: false },
        { reps: '10', weight: '', done: false }
      ]
    });
    input.value = '';
    renderActiveExercises();
  });

  function updateActiveWorkoutProgress() {
    const meta = document.getElementById('wkSummaryMeta');
    const fill = document.getElementById('awProgressFill');
    const completed = activeExercises.reduce((acc, ex) => acc + ex.sets.filter((s) => s.done).length, 0);
    const total = activeExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
    if (meta) meta.textContent = `${activeExercises.length} exercises • ${completed}/${total} sets completed`;
    if (fill) fill.style.width = `${total > 0 ? Math.round((completed / total) * 100) : 0}%`;
  }

  function renderActiveExercises() {
    const container = document.getElementById('activeExercisesContainer');
    if (!container) return;

    updateActiveWorkoutProgress();

    if (activeExercises.length === 0) {
      container.innerHTML = `<div class="chart-empty">Empty session — add exercises from your Home Gym Library below to begin!</div>`;
      return;
    }

    const unit = getActiveUser().profile.unit || 'lbs';

    container.innerHTML = activeExercises
      .map((ex, exIdx) => {
        const isCardio = ex.type === 'cardio';
        const isTimed = ex.type === 'timed';
        const col1 = isCardio ? 'Duration / Pace' : isTimed ? 'Work / Round' : 'Reps';
        const col2 = isCardio ? 'Incline % / Speed' : `Weight (${unit})`;

        const rows = ex.sets
          .map(
            (set, sIdx) => `
          <tr class="${set.done ? 'set-row-done' : ''}">
            <td class="num text-muted" style="width:42px; font-weight:700;">#${sIdx + 1}</td>
            <td><input type="text" class="set-input num" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${escapeHtml(set.reps)}" placeholder="${isCardio ? '20 min' : '10'}" /></td>
            <td><input type="text" class="set-input num" data-ex="${exIdx}" data-set="${sIdx}" data-field="weight" value="${escapeHtml(set.weight)}" placeholder="${isCardio ? '10%' : '0'}" /></td>
            <td style="width:46px; text-align:center;"><input type="checkbox" class="set-check" data-ex="${exIdx}" data-set="${sIdx}" data-field="done" ${set.done ? 'checked' : ''} aria-label="Mark set complete" /></td>
            <td style="width:36px;"><button type="button" class="btn btn-ghost btn-sm" data-remove-set="${exIdx}:${sIdx}" title="Remove set">&times;</button></td>
          </tr>
        `
          )
          .join('');

        return `
          <div class="exercise-log-card">
            <div class="exercise-log-head">
              <div>
                <div style="font-weight:700; font-size:0.96rem;">${escapeHtml(ex.name)}</div>
                ${ex.cue ? `<div class="text-xs text-muted">${escapeHtml(ex.cue)}</div>` : ''}
                ${ex.equipment?.length ? `<div class="flex-row" style="gap:5px; margin-top:6px;">${ex.equipment.map((e) => `<span class="eq-pill">${escapeHtml(eqLabel(e))}</span>`).join('')}</div>` : ''}
              </div>
              <div class="flex-row" style="gap:6px;">
                <button type="button" class="demo-btn" data-demo-active="${exIdx}">Demo ▶</button>
                <button type="button" class="btn btn-ghost btn-sm" data-remove-ex="${exIdx}">Remove</button>
              </div>
            </div>
            <table class="set-table">
              <thead>
                <tr>
                  <th>Set</th>
                  <th>${col1}</th>
                  <th>${col2}</th>
                  <th style="text-align:center;">Done</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
            <div class="mt-12">
              <button type="button" class="btn btn-secondary btn-sm" data-add-set="${exIdx}">+ Add Set</button>
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('[data-field]').forEach((inp) => {
      const evt = inp.type === 'checkbox' ? 'change' : 'input';
      inp.addEventListener(evt, (e) => {
        const exIdx = Number(e.target.dataset.ex);
        const sIdx = Number(e.target.dataset.set);
        const field = e.target.dataset.field;
        if (!activeExercises[exIdx]?.sets[sIdx]) return;
        if (field === 'done') {
          activeExercises[exIdx].sets[sIdx].done = e.target.checked;
          e.target.closest('tr')?.classList.toggle('set-row-done', e.target.checked);
          updateActiveWorkoutProgress();
          const autoRest = document.getElementById('autoRestCheckbox')?.checked;
          if (e.target.checked && autoRest) startRestTimer(60);
        } else {
          activeExercises[exIdx].sets[sIdx][field] = e.target.value;
        }
      });
    });

    container.querySelectorAll('[data-add-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.addSet);
        const sets = activeExercises[idx].sets;
        const prev = sets[sets.length - 1] || { reps: '10', weight: '' };
        sets.push({ reps: prev.reps, weight: prev.weight, done: false });
        renderActiveExercises();
      });
    });

    container.querySelectorAll('[data-remove-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [exIdx, sIdx] = btn.dataset.removeSet.split(':').map(Number);
        activeExercises[exIdx].sets.splice(sIdx, 1);
        renderActiveExercises();
      });
    });

    container.querySelectorAll('[data-demo-active]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = activeExercises[Number(btn.dataset.demoActive)];
        if (ex) openExerciseDemo(ex);
      });
    });

    container.querySelectorAll('[data-remove-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeExercises.splice(Number(btn.dataset.removeEx), 1);
        renderActiveExercises();
      });
    });
  }

  document.getElementById('finishWorkoutForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const user = getActiveUser();
    const date = document.getElementById('wkDate').value || todayISO();
    const title = (document.getElementById('wkTitle').value || '').trim() || 'Home Gym Workout';
    const rawDur = parseInt(document.getElementById('wkDuration').value, 10);
    const durationMinutes = !isNaN(rawDur) && rawDur > 0 ? rawDur : Math.max(1, Math.round(timerSeconds / 60) || 30);
    const rpe = parseInt(document.getElementById('wkRpe').value, 10) || 7;
    const calories = parseInt(document.getElementById('wkCalories').value, 10) || null;
    const avgHr = parseInt(document.getElementById('wkAvgHr').value, 10) || null;
    const maxHr = parseInt(document.getElementById('wkMaxHr').value, 10) || null;
    const notes = (document.getElementById('wkNotes').value || '').trim();

    if (activeExercises.length === 0) {
      showToast('Add at least one exercise before saving your workout.');
      return;
    }

    user.workouts.unshift({
      id: `wk_${Date.now()}`,
      date,
      title,
      activityType: 'strength',
      durationMinutes,
      rpe,
      calories,
      avgHr,
      maxHr,
      notes,
      exercises: JSON.parse(JSON.stringify(activeExercises))
    });
    saveState();

    closeModal('finishWorkoutModal');
    resetActiveWorkoutSession();
    document.getElementById('wkTitle').value = '';
    document.getElementById('wkDuration').value = '';
    document.getElementById('wkCalories').value = '';
    document.getElementById('wkAvgHr').value = '';
    document.getElementById('wkMaxHr').value = '';
    document.getElementById('wkNotes').value = '';

    showToast(`Saved "${title}" (${durationMinutes} min) to ${user.profile.name}'s log!`);
    switchView('dashboard');
  });

  // ========================================================================
  // QUICK STEPS + SAMSUNG / GOOGLE HEALTH IMPORT
  // ========================================================================
  function upsertTodaySteps(newTotal) {
    const user = getActiveUser();
    const today = todayISO();
    const clean = Math.max(0, Math.round(Number(newTotal) || 0));
    const nowTs = Date.now();
    const todayEntries = user.stats.filter((s) => s.date === today);
    if (todayEntries.length > 0) {
      // Update all entries for today so manual steps override any earlier synced count consistently
      todayEntries.forEach((entry) => {
        entry.steps = clean;
        entry.source = 'manual';
        entry.manualStepsOverride = true;
        entry.updatedAt = nowTs;
      });
    } else {
      user.stats.push({
        id: `st_${nowTs}`,
        date: today,
        weight: null,
        steps: clean,
        systolic: null,
        diastolic: null,
        bmi: null,
        bmiManual: false,
        rhr: null,
        bodyFat: null,
        waist: null,
        sleep: null,
        water: null,
        energy: null,
        source: 'manual',
        manualStepsOverride: true,
        updatedAt: nowTs,
        notes: 'Quick step update'
      });
    }
    saveState();
    renderAll();
    showToast(`Today's steps set to ${clean.toLocaleString()} (manual override)!`);
  }

  document.getElementById('quickStepsSaveBtn')?.addEventListener('click', () => {
    const inp = document.getElementById('quickStepsInput');
    const val = parseInt(inp?.value, 10);
    if (isNaN(val) || val < 0) {
      showToast('Enter a valid step count.');
      return;
    }
    upsertTodaySteps(val);
    inp.value = '';
  });

  document.querySelectorAll('.quick-step-add').forEach((btn) => {
    btn.addEventListener('click', () => {
      const add = Number(btn.dataset.addSteps) || 1000;
      const m = Data.computeUserMetrics(getActiveUser(), 1);
      upsertTodaySteps((m.todaySteps || 0) + add);
    });
  });

  let pendingHealthImport = null;

  function showHealthImportPreview(result) {
    const preview = document.getElementById('healthImportPreview');
    const textEl = document.getElementById('healthImportPreviewText');
    if (!preview || !textEl) return;

    if (!result || result.records.length === 0) {
      pendingHealthImport = null;
      preview.style.display = 'none';
      showToast('No recognizable Steps, Heart Rate, Weight, or BP rows found in those files.');
      return;
    }

    pendingHealthImport = result.records;
    const stepDays = result.records.filter((r) => r.steps != null).length;
    const hrDays = result.records.filter((r) => r.rhr != null || r.avgHr != null).length;
    const wtDays = result.records.filter((r) => r.weight != null).length;
    const bpDays = result.records.filter((r) => r.systolic != null).length;

    const bits = [];
    if (stepDays) bits.push(`${stepDays} days of Steps`);
    if (hrDays) bits.push(`${hrDays} days of Heart Rate`);
    if (wtDays) bits.push(`${wtDays} Weigh-ins`);
    if (bpDays) bits.push(`${bpDays} BP readings`);

    const user = getActiveUser();
    textEl.innerHTML = `<strong>Ready to import for ${escapeHtml(user.profile.name)}:</strong> ${bits.join(' • ')} (${result.records[0].date} to ${result.records[result.records.length - 1].date})`;
    preview.style.display = 'block';
  }

  async function handleHealthFiles(fileList) {
    if (!fileList || fileList.length === 0 || !HealthImport) return;
    try {
      const result = await HealthImport.parseFiles(fileList);
      showHealthImportPreview(result);
    } catch (err) {
      console.error(err);
      showToast('Failed to parse health export file.');
    }
  }

  document.getElementById('healthImportInput')?.addEventListener('change', (e) => {
    handleHealthFiles(e.target.files);
    e.target.value = '';
  });

  const dropzone = document.getElementById('healthImportDropzone');
  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      handleHealthFiles(e.dataTransfer.files);
    });
  }

  document.getElementById('testSamsungImportBtn')?.addEventListener('click', () => {
    if (!HealthImport) return;
    const result = HealthImport.parseSampleSamsungCsv();
    showHealthImportPreview(result);
  });

  document.getElementById('cancelHealthImportBtn')?.addEventListener('click', () => {
    pendingHealthImport = null;
    const preview = document.getElementById('healthImportPreview');
    if (preview) preview.style.display = 'none';
  });

  document.getElementById('confirmHealthImportBtn')?.addEventListener('click', () => {
    if (!pendingHealthImport || !HealthImport) return;
    const user = getActiveUser();
    const { added, updated } = HealthImport.mergeIntoUser(
      user,
      pendingHealthImport,
      Data.calcBMI,
      getTotalHeightInches(user)
    );
    pendingHealthImport = null;
    const preview = document.getElementById('healthImportPreview');
    if (preview) preview.style.display = 'none';
    saveState();
    renderAll();
    showToast(`Imported health data: ${added} new days added, ${updated} updated!`);
  });

  // ========================================================================
  // BODY & VITALS STATS FORM
  // ========================================================================
  function updateLiveBmiHint() {
    const hint = document.getElementById('statsAutoBmiHint');
    const user = getActiveUser();
    if (!hint) return;
    const wtLbs = fromInputWeight(document.getElementById('stWeight')?.value);
    const ht = getTotalHeightInches(user);
    if (wtLbs && ht > 0) {
      const bmi = Data.calcBMI(wtLbs, ht);
      const cat = Data.getBMICategory(bmi);
      hint.textContent = `Auto BMI: ${bmi} (${cat.label})`;
    } else {
      hint.textContent = `Height: ${user.profile.heightFeet}'${user.profile.heightInches}" (edit in History)`;
    }
  }

  document.getElementById('stWeight')?.addEventListener('input', updateLiveBmiHint);

  document.getElementById('statsForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const user = getActiveUser();
    const date = document.getElementById('stDate').value || todayISO();
    const weightLbs = fromInputWeight(document.getElementById('stWeight').value);
    const stepsRaw = parseInt(document.getElementById('stSteps').value, 10);
    const steps = !isNaN(stepsRaw) && stepsRaw >= 0 ? stepsRaw : null;
    const systolic = parseInt(document.getElementById('stSys').value, 10) || null;
    const diastolic = parseInt(document.getElementById('stDia').value, 10) || null;
    const manualBmiVal = parseFloat(document.getElementById('stBmi').value);
    const hasManualBmi = !isNaN(manualBmiVal) && manualBmiVal > 0;
    const ht = getTotalHeightInches(user);
    const bmi = hasManualBmi ? manualBmiVal : weightLbs && ht > 0 ? Data.calcBMI(weightLbs, ht) : null;

    const rhr = parseInt(document.getElementById('stRhr').value, 10) || null;
    const bodyFat = parseFloat(document.getElementById('stBodyFat').value) || null;
    const waist = parseFloat(document.getElementById('stWaist').value) || null;
    const sleep = parseFloat(document.getElementById('stSleep').value) || null;
    const water = parseInt(document.getElementById('stWater').value, 10) || null;
    const energy = parseInt(document.getElementById('stEnergy').value, 10) || null;
    const notes = (document.getElementById('stNotes').value || '').trim();

    if (!weightLbs && steps == null && !systolic && !diastolic && !bmi && !rhr && !bodyFat && !waist) {
      showToast('Enter at least one metric to log.');
      return;
    }

    const nowTs = Date.now();
    // If manual steps were entered for this date, keep them authoritative over any earlier synced entry on the same date
    if (steps != null) {
      user.stats
        .filter((s) => s.date === date)
        .forEach((s) => {
          s.steps = steps;
          s.manualStepsOverride = true;
          s.updatedAt = nowTs;
        });
    }

    user.stats.push({
      id: `st_${nowTs}`,
      date,
      weight: weightLbs,
      steps,
      systolic,
      diastolic,
      bmi,
      bmiManual: hasManualBmi,
      rhr,
      bodyFat,
      waist,
      sleep,
      water,
      energy,
      source: 'manual',
      manualStepsOverride: steps != null,
      updatedAt: nowTs,
      notes
    });

    if (weightLbs) {
      if (!user.profile.startWeight) user.profile.startWeight = weightLbs;
      user.profile.currentWeight = weightLbs;
    }
    saveState();

    e.target.reset();
    document.getElementById('stDate').value = todayISO();
    showToast('Health check-in saved!');
    renderAll();
  });

  // ========================================================================
  // PROGRAM & EQUIPMENT BUILDER
  // ========================================================================
  function updateGoalPacePreview() {
    const curLbs = fromInputWeight(document.getElementById('pgCurrentWeight')?.value);
    const goalLbs = fromInputWeight(document.getElementById('pgGoalWeight')?.value);
    const weeks = parseInt(document.getElementById('pgWeeks')?.value, 10);
    const goalId = document.getElementById('pgGoal')?.value || 'weight_loss';
    const pace = Data.analyzeGoalPace(curLbs, goalLbs, weeks);

    const banner = document.getElementById('pgPaceBanner');
    const badge = document.getElementById('goalBadgePreview');
    if (badge) badge.textContent = Data.GOALS[goalId]?.shortLabel || 'Custom';
    if (banner) {
      banner.className = `pace-banner mt-16 ${pace.status}`;
      banner.textContent = pace.message;
    }
  }

  ['pgGoal', 'pgCurrentWeight', 'pgGoalWeight', 'pgWeeks'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', updateGoalPacePreview);
    document.getElementById(id)?.addEventListener('change', updateGoalPacePreview);
  });

  function syncProgramFormToProfile() {
    const user = getActiveUser();
    const curLbs = fromInputWeight(document.getElementById('pgCurrentWeight')?.value);
    const goalLbs = fromInputWeight(document.getElementById('pgGoalWeight')?.value);
    const weeks = parseInt(document.getElementById('pgWeeks')?.value, 10) || 12;

    if (curLbs) {
      if (!user.profile.startWeight) user.profile.startWeight = curLbs;
      user.profile.currentWeight = curLbs;
    }
    if (goalLbs) user.profile.goalWeight = goalLbs;
    user.profile.timeframeWeeks = weeks;
    user.profile.goal = document.getElementById('pgGoal')?.value || user.profile.goal;
    user.profile.daysPerWeek = parseInt(document.getElementById('pgDays')?.value, 10) || 4;
    user.profile.sessionMinutes = parseInt(document.getElementById('pgDuration')?.value, 10) || 45;
    user.profile.experience = document.getElementById('pgExperience')?.value || 'intermediate';
  }

  document.getElementById('generateProgramBtn')?.addEventListener('click', () => {
    const user = getActiveUser();
    syncProgramFormToProfile();
    user.program = Data.generateProgram(user.profile, state.ownedEquipment, state.customExercises);
    saveState();
    renderAll();
    showToast(`Generated ${user.program.daysPerWeek}-day ${Data.GOALS[user.profile.goal]?.shortLabel} plan for ${user.profile.name}!`);
  });

  // Add Custom Equipment As You Buy It
  document.getElementById('addEquipmentForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (document.getElementById('newEqName').value || '').trim();
    if (!name) return;
    const category = document.getElementById('newEqCategory').value || 'Strength';
    const exName = (document.getElementById('newEqExName').value || '').trim();
    const pattern = document.getElementById('newEqPattern').value || 'upper_push';
    const cue = (document.getElementById('newEqCue').value || '').trim();

    const eqId = `eq_custom_${Date.now()}`;
    state.customEquipment = state.customEquipment || [];
    state.customExercises = state.customExercises || [];

    state.customEquipment.push({
      id: eqId,
      name,
      category,
      description: cue || `Custom ${category.toLowerCase()} gear added to your home gym.`,
      isCustom: true
    });
    if (!state.ownedEquipment.includes(eqId)) state.ownedEquipment.push(eqId);

    const exTitle = exName || `${name} Training`;
    const muscleMap = {
      upper_push: 'Chest & Shoulders',
      upper_pull: 'Back & Rear Delts',
      lower_push: 'Quads & Glutes',
      lower_hinge: 'Hamstrings & Glutes',
      arms: 'Biceps & Triceps',
      core: 'Core & Abs',
      cardio: 'Aerobic Cardio',
      conditioning: 'Full Body Conditioning'
    };
    const exType = pattern === 'cardio' ? 'cardio' : pattern === 'conditioning' ? 'timed' : 'strength';
    state.customExercises.push({
      id: `ex_custom_${Date.now()}`,
      name: exTitle,
      muscle: muscleMap[pattern] || category,
      pattern,
      equipment: [eqId],
      type: exType,
      tier: 'primary',
      isCustom: true,
      cue: cue || `Controlled form using your ${name}.`
    });

    const user = getActiveUser();
    syncProgramFormToProfile();
    user.program = Data.generateProgram(user.profile, state.ownedEquipment, state.customExercises);
    saveState();

    e.target.reset();
    renderAll();
    showToast(`Added "${name}" + "${exTitle}" & refreshed your program!`);
  });

  // ========================================================================
  // PROFILE, DEMO DATA, BACKUP EXPORT/IMPORT
  // ========================================================================
  document.getElementById('profileForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const user = getActiveUser();
    user.profile.name = (document.getElementById('profName').value || '').trim() || 'You';
    user.profile.heightFeet = parseInt(document.getElementById('profFeet').value, 10) || 5;
    user.profile.heightInches = parseInt(document.getElementById('profInches').value, 10) || 10;
    user.profile.age = parseInt(document.getElementById('profAge').value, 10) || 35;
    user.profile.unit = document.getElementById('profUnit').value || 'lbs';
    user.profile.dailyStepGoal = parseInt(document.getElementById('profStepGoal').value, 10) || 10000;
    user.profile.shareWeightPublicly = Boolean(document.getElementById('profShareWeight').checked);
    user.updatedAt = Date.now();
    saveState();
    renderAll();
    showToast('Profile settings saved.');
  });

  // ========================================================================
  // SUPABASE CLOUD SYNC SETTINGS & NATIVE ANDROID HEALTH CONNECT
  // ========================================================================
  function populateCloudSyncForm() {
    if (!CloudSync) return;
    const cfg = CloudSync.loadConfig();
    const urlEl = document.getElementById('cloudUrl');
    const keyEl = document.getElementById('cloudAnonKey');
    const codeEl = document.getElementById('cloudClubCode');
    if (urlEl && !urlEl.value) urlEl.value = cfg.url || '';
    if (keyEl && !keyEl.value) keyEl.value = cfg.anonKey || '';
    if (codeEl) codeEl.value = cfg.clubCode || 'my-home-gym';
    updateCloudStatusUI(cfg.enabled ? (cloudStatus === 'local' ? 'synced' : cloudStatus) : 'local');
  }

  document.getElementById('cloudToggleKeyBtn')?.addEventListener('click', () => {
    const inp = document.getElementById('cloudAnonKey');
    const btn = document.getElementById('cloudToggleKeyBtn');
    if (!inp || !btn) return;
    const showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    btn.textContent = showing ? 'Show' : 'Hide';
  });

  document.getElementById('cloudTestBtn')?.addEventListener('click', async () => {
    if (!CloudSync) {
      showCloudFeedback('danger', 'cloud_sync.js is not loaded.');
      return;
    }
    const cfg = {
      url: document.getElementById('cloudUrl').value.trim(),
      anonKey: document.getElementById('cloudAnonKey').value.trim(),
      clubCode: document.getElementById('cloudClubCode').value.trim() || 'my-home-gym'
    };
    if (!cfg.url || !cfg.anonKey) {
      showCloudFeedback('warn', 'Enter both Supabase Project URL and Publishable / Anon Key first.');
      showToast('Enter both Supabase Project URL and Key first.');
      return;
    }
    updateCloudStatusUI('syncing', 'Testing connection...');
    showCloudFeedback('neutral', 'Testing connection to Supabase...');
    const res = await CloudSync.testConnection(cfg);
    updateCloudStatusUI(res.ok ? 'synced' : 'error', res.message);
    showCloudFeedback(res.ok ? 'good' : 'danger', res.message);
    showToast(res.message);
  });

  document.getElementById('cloudSyncForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!CloudSync) {
      showCloudFeedback('danger', 'cloud_sync.js is not loaded.');
      return;
    }
    const url = document.getElementById('cloudUrl').value.trim();
    const anonKey = document.getElementById('cloudAnonKey').value.trim();
    const clubCode = document.getElementById('cloudClubCode').value.trim() || 'my-home-gym';
    if (!url || !anonKey) {
      showCloudFeedback('warn', 'Please enter your Supabase Project URL and Publishable / Anon Key.');
      showToast('Please enter your Supabase Project URL and Key.');
      return;
    }
    const saved = CloudSync.saveConfig({ enabled: true, url, anonKey, clubCode });
    document.getElementById('cloudUrl').value = saved.url;
    document.getElementById('cloudClubCode').value = saved.clubCode;
    await runCloudSync(false);
  });

  document.getElementById('cloudDisconnectBtn')?.addEventListener('click', () => {
    if (!CloudSync) return;
    const cfg = CloudSync.loadConfig();
    CloudSync.saveConfig({ ...cfg, enabled: false });
    updateCloudStatusUI('local');
    showCloudFeedback('neutral', 'Cloud sync disabled — data stays local on this device.');
    showToast('Cloud sync disabled — staying local only.');
  });

  document.getElementById('cloudCopyCodeBtn')?.addEventListener('click', async () => {
    if (!CloudSync) {
      showCloudFeedback('danger', 'cloud_sync.js is not loaded.');
      return;
    }
    const stored = CloudSync.loadConfig();
    const url = (document.getElementById('cloudUrl')?.value || '').trim() || stored.url;
    const anonKey = (document.getElementById('cloudAnonKey')?.value || '').trim() || stored.anonKey;
    const clubCode = (document.getElementById('cloudClubCode')?.value || '').trim() || stored.clubCode || 'my-home-gym';
    if (!url || !anonKey) {
      showCloudFeedback('warn', 'Enter your Supabase URL & Key above first, then click Generate & Copy Setup Code.');
      showToast('Enter your Supabase URL & Key first.');
      return;
    }
    const cleanCfg = CloudSync.saveConfig({ enabled: stored.enabled, url, anonKey, clubCode });
    const code = CloudSync.encodeShareCode(cleanCfg);

    // Always display the selectable code box so copying works on Android WebView, file://, and Desktop
    const box = document.getElementById('cloudGeneratedCodeBox');
    if (box) {
      box.value = code;
      box.style.display = 'block';
      box.focus();
      box.select();
    }

    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      // Fallback below
    }
    if (!copied && box) {
      try {
        box.select();
        box.setSelectionRange(0, code.length);
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }

    showCloudFeedback(
      'good',
      copied
        ? 'Setup code copied to clipboard (also shown in the box below — send it to your other device and paste it into "Paste setup code").'
        : 'Setup code generated below! Long-press / select the box below to copy it.'
    );
    showToast(copied ? 'Setup code copied!' : 'Setup code ready in box below — copy & paste it!');
  });

  document.getElementById('cloudApplyCodeBtn')?.addEventListener('click', async () => {
    if (!CloudSync) return;
    const inp = document.getElementById('cloudPasteCodeInput');
    const decoded = CloudSync.decodeShareCode(inp?.value);
    if (!decoded) {
      showCloudFeedback('danger', 'Invalid setup code — make sure you copied the full code without extra words.');
      showToast('Invalid setup code.');
      return;
    }
    const saved = CloudSync.saveConfig(decoded);
    document.getElementById('cloudUrl').value = saved.url;
    document.getElementById('cloudAnonKey').value = saved.anonKey;
    document.getElementById('cloudClubCode').value = saved.clubCode;
    inp.value = '';

    // If this is a brand-new phone joining an existing club, pull remote members directly
    // so we don't push a blank "You" placeholder, then ask who is using this device!
    if (isFreshEmptyDevice(state)) {
      updateCloudStatusUI('syncing', 'Joining club...');
      showCloudFeedback('neutral', `Joining club "${saved.clubCode}"...`);
      const pulled = await CloudSync.pull(saved);
      if (pulled.ok && !pulled.empty && Array.isArray(pulled.data?.users) && pulled.data.users.length > 0) {
        state = {
          ...getDefaultState(),
          ...pulled.data,
          isDemoMode: false,
          activeUserId: pulled.data.users[0].id,
          lastCloudSyncAt: pulled.updatedAt
        };
        saveState(true);
        updateCloudStatusUI('synced');
        showCloudFeedback('good', `Joined club "${saved.clubCode}" (${state.users.length} members loaded)!`);
        renderAll();
        openUserSwitcher(null);
        showToast('Joined club! Select your profile (or add yourself below).');
        return;
      } else if (!pulled.ok) {
        updateCloudStatusUI('error', pulled.error || 'Could not reach Supabase');
        showCloudFeedback('danger', `Could not join club: ${pulled.error || 'Check Supabase connection.'}`);
        return;
      }
    }

    await runCloudSync(false);
  });

  async function syncFromAndroidHealthConnect(silent = false) {
    if (!NativeHealth || !NativeHealth.isNativeAndroid() || !HealthImport) return;
    const res = await NativeHealth.fetchRecentRecords(14);
    renderNativeHealthBanner();
    if (!res.ok) {
      if (!silent) showToast(res.message || 'Could not read Health Connect.');
      return;
    }
    const hcWorkouts = Array.isArray(res.workouts) ? res.workouts : [];
    if (res.records.length === 0 && hcWorkouts.length === 0) {
      if (!silent) showToast(res.diagnostic || 'Health Connect returned 0 records in the last 14 days.');
      return;
    }
    const hcUser = getHealthConnectOwner();
    const { added, updated } = HealthImport.mergeIntoUser(
      hcUser,
      res.records,
      Data.calcBMI,
      getTotalHeightInches(hcUser)
    );

    // Merge auto-synced sports/activities (Soccer, Runs, Rides, etc.) without duplicates
    let addedWorkouts = 0;
    hcWorkouts.forEach((hw) => {
      if (!hcUser.workouts.some((w) => w.id === hw.id)) {
        hcUser.workouts.push(hw);
        addedWorkouts++;
      }
    });
    if (addedWorkouts > 0) {
      hcUser.workouts.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }

    saveState();
    renderAll();
    if (!silent) {
      const wkMsg = addedWorkouts > 0 ? `, ${addedWorkouts} activities` : '';
      showToast(`Health Connect synced to ${hcUser.profile.name}! (${added} new, ${updated} updated${wkMsg})`);
    }
  }

  function renderNativeHealthBanner() {
    const titleEl = document.getElementById('hcBannerTitle');
    const descEl = document.getElementById('hcBannerDesc');
    const connBtn = document.getElementById('hcConnectBtn');
    const syncBtn = document.getElementById('hcSyncNowBtn');
    const srcSel = document.getElementById('hcSourceSelect');
    if (!titleEl || !descEl) return;

    if (NativeHealth && NativeHealth.isNativeAndroid()) {
      const linked = NativeHealth.isAutoSyncEnabled();
      const diag = NativeHealth.getLastDiagnostic ? NativeHealth.getLastDiagnostic() : '';
      const hcOwner = getHealthConnectOwner();
      titleEl.textContent = linked
        ? `Health Connect Active → Syncing to ${hcOwner.profile.name}`
        : 'Connect Android Health Connect (Samsung & Google)';
      descEl.textContent = linked
        ? diag || `Automatically pulls this phone's Steps, Heart Rate & Weight into ${hcOwner.profile.name}'s profile.`
        : `Grant one-time permission to sync this phone's steps & heart rate into ${hcOwner.profile.name}'s profile.`;
      if (connBtn) {
        connBtn.style.display = 'inline-flex';
        connBtn.textContent = linked ? 'Permissions' : 'Connect Health Connect';
      }
      if (syncBtn) syncBtn.style.display = linked ? 'inline-flex' : 'none';
      if (srcSel) {
        srcSel.style.display = linked ? 'inline-flex' : 'none';
        if (NativeHealth.getPreferredSource) srcSel.value = NativeHealth.getPreferredSource();
      }
    } else {
      titleEl.textContent = 'Automatic Health Connect Sync (Android App Feature)';
      descEl.textContent =
        'Running in web browser mode. Install the IronPulse Android APK (built automatically by GitHub Actions) for automatic Samsung & Google Health sync, or use the file importer below.';
      if (connBtn) connBtn.style.display = 'none';
      if (syncBtn) syncBtn.style.display = 'none';
      if (srcSel) srcSel.style.display = 'none';
    }
  }

  document.getElementById('hcSourceSelect')?.addEventListener('change', async (e) => {
    if (!NativeHealth || !NativeHealth.setPreferredSource) return;
    NativeHealth.setPreferredSource(e.target.value);
    showToast('Health Connect source updated — syncing...');
    await syncFromAndroidHealthConnect(false);
  });

  document.getElementById('hcConnectBtn')?.addEventListener('click', async () => {
    if (!NativeHealth) return;
    const active = getActiveUser();
    setHealthConnectOwner(active.id);
    const res = await NativeHealth.requestPermissions();
    showToast(res.message);
    renderNativeHealthBanner();
    if (res.ok) await syncFromAndroidHealthConnect(false);
  });

  document.getElementById('hcSyncNowBtn')?.addEventListener('click', () => {
    syncFromAndroidHealthConnect(false);
  });

  function loadDemoDataset() {
    // Save current real user data before switching into demo sandbox
    if (!isCurrentlyDemoState(state)) {
      try {
        localStorage.setItem(REAL_BACKUP_KEY, JSON.stringify(state));
      } catch (err) {
        console.warn('Could not back up real state before demo:', err);
      }
    }
    const demo = Data.createMultiUserDemo();
    state.isDemoMode = true;
    state.users = demo.users;
    state.activeUserId = demo.activeUserId;
    state.ownedEquipment = demo.ownedEquipment;
    activeExercises = [];
    saveState(true);
    renderAll();
    showToast('Demo Mode loaded — click "Exit Demo" at the top anytime to return to your real data.');
  }

  function exitDemoMode() {
    // 1. Restore saved real v2 snapshot if available
    try {
      const savedReal = localStorage.getItem(REAL_BACKUP_KEY);
      if (savedReal) {
        const parsed = JSON.parse(savedReal);
        if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0 && !isCurrentlyDemoState(parsed)) {
          state = { ...getDefaultState(), ...parsed, isDemoMode: false };
          localStorage.removeItem(REAL_BACKUP_KEY);
          activeExercises = [];
          saveState();
          renderAll();
          showToast('Switched back to your real user data!');
          return;
        }
      }
    } catch {
      // Fall through to v1 recovery or clean start
    }

    // 2. Fallback: recover original v1 data if still present in browser storage
    try {
      const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
      if (rawV1) {
        const old = JSON.parse(rawV1);
        const owned = Array.isArray(old.ownedEquipment)
          ? old.ownedEquipment
          : Data.EQUIPMENT_LIST.filter((e) => e.defaultOwned).map((e) => e.id);
        const restoredUser = Data.createUser(
          {
            id: 'usr_primary',
            name: old.profile?.name || 'You',
            color: '#fc4c02',
            profile: old.profile || {},
            stats: old.stats || [],
            workouts: old.workouts || [],
            program: old.program || null
          },
          owned
        );
        state = {
          ...getDefaultState(),
          ownedEquipment: owned,
          users: [restoredUser],
          activeUserId: restoredUser.id,
          isDemoMode: false
        };
        activeExercises = [];
        saveState();
        renderAll();
        showToast('Restored your saved profile data!');
        return;
      }
    } catch {
      // Fall through to fresh real profile
    }

    // 3. Otherwise clear demo users cleanly to a fresh real account
    state = getDefaultState();
    state.isDemoMode = false;
    activeExercises = [];
    saveState();
    renderAll();
    showToast('Exited Demo Mode — ready for your real profile!');
  }

  document.getElementById('exitDemoBtn')?.addEventListener('click', exitDemoMode);

  ['dashDemoBtn', 'competeDemoBtn', 'settingsDemoBtn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', loadDemoDataset);
  });

  document.getElementById('exportDataBtn')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ironpulse-club-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Club backup exported (.json)');
  });

  document.getElementById('importDataInput')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (Array.isArray(imported.users) && imported.users.length > 0) {
          state = { ...getDefaultState(), ...imported };
        } else if (imported.profile && Array.isArray(imported.stats)) {
          // Support importing v1 single-user backup as a member
          const u = Data.createUser(
            {
              name: imported.profile.name || 'Imported Member',
              profile: imported.profile,
              stats: imported.stats,
              workouts: imported.workouts || [],
              program: imported.program || null
            },
            state.ownedEquipment
          );
          state.users.push(u);
          state.activeUserId = u.id;
        } else {
          throw new Error('Invalid format');
        }
        saveState();
        renderAll();
        showToast('Backup imported successfully!');
      } catch {
        showToast('Could not read backup file — check JSON format.');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('clearAllDataBtn')?.addEventListener('click', () => {
    if (!confirm('Reset all members, workouts, health stats, and settings?')) return;
    localStorage.removeItem(STORAGE_KEY_V2);
    localStorage.removeItem(STORAGE_KEY_V1);
    state = getDefaultState();
    activeExercises = [];
    saveState();
    renderAll();
    showToast('All data reset.');
  });

  document.getElementById('historySearch')?.addEventListener('input', () => renderHistory());

  // ========================================================================
  // RENDER FUNCTIONS
  // ========================================================================
  function renderUserChrome() {
    const user = getActiveUser();
    const initials = Data.getInitials(user.profile.name);
    const color = user.profile.color || '#fc4c02';

    const sAv = document.getElementById('sidebarUserAvatar');
    const mAv = document.getElementById('mobileUserAvatar');
    if (sAv) { sAv.textContent = initials; sAv.style.background = color; }
    if (mAv) { mAv.textContent = initials; mAv.style.background = color; }

    const sName = document.getElementById('sidebarUserName');
    const mName = document.getElementById('mobileUserName');
    if (sName) sName.textContent = user.profile.name;
    if (mName) mName.textContent = user.profile.name.split(' ')[0];

    const sCnt = document.getElementById('sidebarUserCount');
    if (sCnt) sCnt.textContent = `${state.users.length} ${state.users.length === 1 ? 'member' : 'members'} • Switch / Add`;
  }

  function renderAllMembersCards(container) {
    if (!container) return;
    const cards = state.users
      .map((u) => {
        const isMe = u.id === state.activeUserId;
        const m = Data.computeUserMetrics(u, 7);
        const unit = u.profile.unit || 'lbs';
        const goalShort = Data.GOALS[u.profile.goal]?.shortLabel || 'Fitness';
        const weightDisplay =
          u.profile.shareWeightPublicly !== false && m.currentWeight
            ? Data.formatWeight(m.currentWeight, unit)
            : `${m.goalPct}% to goal`;
        const bpDisplay = m.latestBP ? `${m.latestBP.systolic}/${m.latestBP.diastolic}` : '—';
        const rhrDisplay = m.latestRhr ? `${m.latestRhr} bpm` : '—';

        return `
          <div class="member-stat-card ${isMe ? 'is-me' : ''}" data-open-member="${u.id}">
            <div class="flex-between">
              <div class="flex-row">
                <span class="avatar" style="background:${escapeHtml(u.profile.color || '#fc4c02')};">${escapeHtml(Data.getInitials(u.profile.name))}</span>
                <div>
                  <div style="font-weight:800; font-size:0.98rem;">
                    ${escapeHtml(u.profile.name)} ${isMe ? '<span class="badge badge-accent">You</span>' : ''}
                  </div>
                  <div class="text-xs text-muted">${escapeHtml(goalShort)} • ${m.streak}d streak</div>
                </div>
              </div>
              <span class="badge badge-good num">${m.goalPct}%</span>
            </div>
            <div class="member-mini-grid num">
              <div class="member-mini-cell">
                <div class="text-xs text-muted">Today's Steps</div>
                <div style="font-weight:800; color:var(--ring-step);">${m.todaySteps.toLocaleString()}</div>
              </div>
              <div class="member-mini-cell">
                <div class="text-xs text-muted">Workouts (7d)</div>
                <div style="font-weight:800; color:var(--ring-move);">${m.workoutsCount} (${m.totalMinutes}m)</div>
              </div>
              <div class="member-mini-cell">
                <div class="text-xs text-muted">Weight / Goal</div>
                <div style="font-weight:700;">${escapeHtml(weightDisplay)}</div>
              </div>
              <div class="member-mini-cell">
                <div class="text-xs text-muted">BP • RHR</div>
                <div style="font-weight:700;">${bpDisplay} • ${rhrDisplay}</div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = cards;
    container.querySelectorAll('[data-open-member]').forEach((el) => {
      el.addEventListener('click', () => openMemberDetail(el.dataset.openMember));
    });
  }

  function renderDashboard() {
    const user = getActiveUser();
    const unit = user.profile.unit || 'lbs';
    const m = Data.computeUserMetrics(user, 7);
    const curWeight = m.currentWeight;
    const goalWeight = user.profile.goalWeight;
    const startWeight = user.profile.startWeight || curWeight;
    const goalMeta = Data.GOALS[user.profile.goal] || Data.GOALS.weight_loss;

    const allPanel = document.getElementById('dashAllMembersPanel');
    const myPanel = document.getElementById('dashMyStatsPanel');
    if (allPanel && myPanel) {
      const showAll = viewScope === 'all';
      allPanel.style.display = showAll ? 'block' : 'none';
      myPanel.style.display = showAll ? 'none' : 'block';
      if (showAll) renderAllMembersCards(document.getElementById('dashAllMembersGrid'));
    }

    // Greeting
    document.getElementById('dashGreeting').textContent =
      viewScope === 'all' ? 'All Members Summary' : `${user.profile.name}'s Summary`;
    document.getElementById('dashSubtitle').textContent = `${goalMeta.label} • ${state.ownedEquipment.length} home-gym items active`;

    const hasAnyData = state.users.some((u) => u.stats.length > 0 || u.workouts.length > 0);
    const demoBtn = document.getElementById('dashDemoBtn');
    if (demoBtn) demoBtn.style.display = !hasAnyData ? 'inline-flex' : 'none';

    // Sidebar goal mini
    const mini = document.getElementById('sidebarGoalMini');
    if (mini) {
      mini.innerHTML = `
        <strong>${escapeHtml(goalMeta.shortLabel)}</strong>
        <span class="text-muted num">${curWeight ? Data.formatWeight(curWeight, unit) : '—'} → ${goalWeight ? Data.formatWeight(goalWeight, unit) : 'Set Goal'}</span>
      `;
    }

    // Activity Rings
    Charts.renderActivityRings(document.getElementById('dashRingsChart'), m.rings);
    document.getElementById('dashStreakBadge').textContent = `${m.streak} day streak`;
    document.getElementById('ringWorkoutsVal').textContent = `${m.rings.workouts.value} / ${m.rings.workouts.target}`;
    document.getElementById('ringWorkoutsPct').textContent = `${m.rings.workouts.pct}%`;
    document.getElementById('ringMinutesVal').textContent = `${m.rings.minutes.value} / ${m.rings.minutes.target} min`;
    document.getElementById('ringMinutesPct').textContent = `${m.rings.minutes.pct}%`;
    document.getElementById('ringStepsVal').textContent = `${m.rings.steps.value.toLocaleString()} / ${m.rings.steps.target.toLocaleString()}`;
    document.getElementById('ringStepsPct').textContent = `${m.rings.steps.pct}%`;

    // Mini Leaderboard (Top 3 by 7-day workouts + steps tiebreak)
    const miniLb = document.getElementById('dashMiniLeaderboard');
    if (miniLb) {
      const ranked = state.users
        .map((u) => ({ user: u, metrics: Data.computeUserMetrics(u, 7) }))
        .sort((a, b) => b.metrics.workoutsCount - a.metrics.workoutsCount || b.metrics.avgDailySteps - a.metrics.avgDailySteps);

      miniLb.innerHTML = ranked
        .slice(0, 4)
        .map((row, idx) => {
          const isMe = row.user.id === state.activeUserId;
          const medalCls = idx < 3 ? `rank-${idx + 1}` : '';
          return `
            <div class="leaderboard-row ${isMe ? 'is-me' : ''}" style="padding:10px 12px; margin-bottom:8px;" data-open-member="${row.user.id}">
              <span class="rank-medal ${medalCls}" style="width:26px; height:26px; font-size:0.76rem;">#${idx + 1}</span>
              <span class="avatar avatar-sm" style="background:${escapeHtml(row.user.profile.color || '#fc4c02')};">${escapeHtml(Data.getInitials(row.user.profile.name))}</span>
              <div class="lb-main">
                <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(row.user.profile.name)}</div>
                <div class="text-xs text-muted num">${row.metrics.todaySteps.toLocaleString()} steps today</div>
              </div>
              <div class="lb-score">
                <div class="lb-score-val num" style="font-size:1rem;">${row.metrics.workoutsCount}</div>
                <div class="lb-score-unit">wkts</div>
              </div>
            </div>
          `;
        })
        .join('');

      miniLb.querySelectorAll('[data-open-member]').forEach((el) => {
        el.addEventListener('click', () => openMemberDetail(el.dataset.openMember));
      });
    }

    // KPI 1: Weight
    document.getElementById('kpiWeight').textContent = curWeight ? Data.formatWeight(curWeight, unit) : '—';
    const kpiWeightSub = document.getElementById('kpiWeightSub');
    if (curWeight && goalWeight) {
      const rem = Math.abs(curWeight - goalWeight);
      const dispRem = unit === 'kg' ? Data.lbsToKg(rem) : Math.round(rem * 10) / 10;
      const verb = goalWeight < curWeight ? 'to lose' : goalWeight > curWeight ? 'to gain' : 'at goal';
      kpiWeightSub.innerHTML = `<span class="badge badge-info num">${dispRem} ${unit} ${verb}</span>`;
    } else {
      kpiWeightSub.textContent = 'Set goal weight in Program';
    }

    // KPI 2: BMI
    const latestBmiStat = getLatestStat(user, (s) => s.bmi != null && !isNaN(s.bmi));
    const ht = getTotalHeightInches(user);
    const bmiVal = latestBmiStat ? latestBmiStat.bmi : curWeight && ht > 0 ? Data.calcBMI(curWeight, ht) : null;
    const bmiCat = Data.getBMICategory(bmiVal);
    document.getElementById('kpiBMI').textContent = bmiVal != null ? bmiVal.toFixed(1) : '—';
    document.getElementById('kpiBMISub').innerHTML =
      bmiVal != null
        ? `<span class="badge badge-${bmiCat.tone}">${bmiCat.label}</span> <span>${latestBmiStat?.bmiManual ? 'Manual' : 'Auto'}</span>`
        : 'Log weight to calculate';

    // KPI 3: Blood Pressure
    if (m.latestBP) {
      const bpCat = Data.getBPCategory(m.latestBP.systolic, m.latestBP.diastolic);
      document.getElementById('kpiBP').textContent = `${m.latestBP.systolic}/${m.latestBP.diastolic}`;
      document.getElementById('kpiBPSub').innerHTML = `<span class="badge badge-${bpCat.tone}">${bpCat.label}</span> <span>${m.latestBP.date}</span>`;
    } else {
      document.getElementById('kpiBP').textContent = '—';
      document.getElementById('kpiBPSub').textContent = 'Optional — log in Stats';
    }

    // KPI 4: Resting Heart Rate
    document.getElementById('kpiRhr').textContent = m.latestRhr ? `${m.latestRhr} bpm` : '—';
    document.getElementById('kpiRhrSub').innerHTML = m.latestRhr
      ? `<span class="badge badge-good">Logged</span> <span>Latest resting HR</span>`
      : 'Optional — log in Stats';

    // Goal Progress Bar
    const pace = Data.analyzeGoalPace(curWeight, goalWeight, user.profile.timeframeWeeks);
    document.getElementById('dashGoalTitle').textContent = `${goalMeta.label} (${user.profile.timeframeWeeks || 12}-Week Target)`;
    document.getElementById('dashGoalPace').textContent = pace.message;
    document.getElementById('dashGoalBar').style.width = `${m.goalPct}%`;
    document.getElementById('dashStartLabel').textContent = `Start: ${startWeight ? Data.formatWeight(startWeight, unit) : '—'}`;
    document.getElementById('dashPctLabel').textContent = `${m.goalPct}% of target`;
    document.getElementById('dashTargetLabel').textContent = `Goal: ${goalWeight ? Data.formatWeight(goalWeight, unit) : '—'}`;

    // Charts
    Charts.renderWeightChart(document.getElementById('dashWeightChart'), user.stats, goalWeight, unit);
    Charts.renderWeeklyActivityChart(document.getElementById('dashActivityChart'), user.workouts);

    // Next Planned Workout
    const days = user.program?.days || [];
    if (days.length > 0) {
      const nextIdx = user.workouts.length % days.length;
      const nextDay = days[nextIdx];
      document.getElementById('dashNextTitle').textContent = `${nextDay.dayLabel}: ${nextDay.title}`;
      document.getElementById('dashNextMeta').textContent = `~${nextDay.estMinutes} min • ${nextDay.exercises.length} exercises • ${goalMeta.repScheme}`;
      document.getElementById('dashNextChips').innerHTML = nextDay.exercises
        .map((ex) => `<span class="eq-pill">${escapeHtml(ex.name)}</span>`)
        .join('');
      document.getElementById('dashStartNextBtn').onclick = () => loadProgramDayIntoLogger(nextIdx);
    }
  }

  function renderCompeteView() {
    const windowLabels = { 1: 'Today', 7: 'Last 7 Days', 30: 'Last 30 Days', 0: 'All-Time' };
    const metricInfo = {
      steps: {
        title: lbWindow === 1 ? 'Daily Steps (Today)' : `Daily Steps (${windowLabels[lbWindow]} Avg)`,
        unit: lbWindow === 1 ? 'steps' : 'avg / day',
        color: '#0ea5e9',
        getVal: (m) => (lbWindow === 1 ? m.todaySteps : m.avgDailySteps),
        fmt: (v) => v.toLocaleString()
      },
      workouts: {
        title: `Workouts Completed (${windowLabels[lbWindow]})`,
        unit: 'workouts',
        color: '#fa114f',
        getVal: (m) => m.workoutsCount,
        fmt: (v) => String(v)
      },
      minutes: {
        title: `Active Minutes (${windowLabels[lbWindow]})`,
        unit: 'minutes',
        color: '#22c55e',
        getVal: (m) => m.totalMinutes,
        fmt: (v) => `${v}m`
      },
      streak: {
        title: 'Active Streak (Consecutive Days)',
        unit: 'days',
        color: '#fc4c02',
        getVal: (m) => m.streak,
        fmt: (v) => `${v}d`
      }
    }[lbMetric];

    document.getElementById('lbTitle').textContent = `Leaderboard — ${metricInfo.title}`;
    document.getElementById('lbMemberCount').textContent = `${state.users.length} ${state.users.length === 1 ? 'member' : 'members'}`;

    const rows = state.users
      .map((u) => {
        const metrics = Data.computeUserMetrics(u, lbWindow);
        return { user: u, metrics, score: metricInfo.getVal(metrics) };
      })
      .sort((a, b) => b.score - a.score || b.metrics.workoutsCount - a.metrics.workoutsCount);

    const maxScore = Math.max(1, ...rows.map((r) => r.score));
    const lbContainer = document.getElementById('leaderboardContainer');
    lbContainer.innerHTML = rows
      .map((r, idx) => {
        const isMe = r.user.id === state.activeUserId;
        const pct = Math.round((r.score / maxScore) * 100);
        const medalCls = idx < 3 ? `rank-${idx + 1}` : '';
        const goalShort = Data.GOALS[r.user.profile.goal]?.shortLabel || 'Fitness';
        return `
          <div class="leaderboard-row ${isMe ? 'is-me' : ''}" data-open-member="${r.user.id}">
            <span class="rank-medal ${medalCls}">#${idx + 1}</span>
            <span class="avatar" style="background:${escapeHtml(r.user.profile.color || '#fc4c02')};">${escapeHtml(Data.getInitials(r.user.profile.name))}</span>
            <div class="lb-main">
              <div class="flex-between">
                <div style="font-weight:700;">
                  ${escapeHtml(r.user.profile.name)}
                  ${isMe ? '<span class="badge badge-accent" style="margin-left:5px;">You</span>' : ''}
                </div>
                <span class="text-xs text-muted">${escapeHtml(goalShort)} • ${r.metrics.goalPct}% to goal</span>
              </div>
              <div class="lb-bar-track">
                <div class="lb-bar-fill" style="width:${pct}%; background:${metricInfo.color};"></div>
              </div>
              <div class="text-xs text-muted num" style="margin-top:5px;">
                ${r.metrics.workoutsCount} workouts • ${r.metrics.totalMinutes} min • ${r.metrics.todaySteps.toLocaleString()} steps today • ${r.metrics.streak}d streak
              </div>
            </div>
            <div class="lb-score">
              <div class="lb-score-val num">${metricInfo.fmt(r.score)}</div>
              <div class="lb-score-unit">${metricInfo.unit}</div>
            </div>
          </div>
        `;
      })
      .join('');

    lbContainer.querySelectorAll('[data-open-member]').forEach((el) => {
      el.addEventListener('click', () => openMemberDetail(el.dataset.openMember));
    });

    // Club Activity Feed (all users' workouts combined, newest first)
    const feedItems = state.users
      .flatMap((u) => (u.workouts || []).map((w) => ({ user: u, workout: w })))
      .sort((a, b) => (b.workout.date || '').localeCompare(a.workout.date || ''));

    const feedEl = document.getElementById('clubFeedContainer');
    if (feedItems.length === 0) {
      feedEl.innerHTML = `<div class="chart-empty">No workouts recorded by any member yet. Log a workout or load the 3-Member Demo to see the live club feed!</div>`;
    } else {
      feedEl.innerHTML = feedItems
        .slice(0, 10)
        .map(
          ({ user, workout }) => `
        <div class="feed-item">
          <span class="avatar avatar-sm" style="background:${escapeHtml(user.profile.color || '#fc4c02')}; cursor:pointer;" data-open-member="${user.id}">${escapeHtml(Data.getInitials(user.profile.name))}</span>
          <div class="feed-body">
            <div class="flex-between">
              <strong style="font-size:0.88rem; cursor:pointer;" data-open-member="${user.id}">${escapeHtml(user.profile.name)}</strong>
              <span class="text-xs text-muted num">${escapeHtml(workout.date)}</span>
            </div>
            <div style="font-weight:700; margin-top:2px;">${Data.getActivityMeta(workout.activityType).emoji} ${escapeHtml(workout.title)}</div>
            <div class="feed-metrics num">
              <div><div class="feed-metric-lbl">Time</div><div class="feed-metric-val">${workout.durationMinutes} min</div></div>
              ${(workout.exercises || []).length > 0 ? `<div><div class="feed-metric-lbl">Exercises</div><div class="feed-metric-val">${workout.exercises.length}</div></div>` : ''}
              ${workout.distance ? `<div><div class="feed-metric-lbl">Distance</div><div class="feed-metric-val">${escapeHtml(workout.distance)}</div></div>` : ''}
              ${workout.calories ? `<div><div class="feed-metric-lbl">Burn</div><div class="feed-metric-val">${workout.calories} kcal</div></div>` : ''}
              ${workout.avgHr ? `<div><div class="feed-metric-lbl">Avg HR</div><div class="feed-metric-val">${workout.avgHr} bpm</div></div>` : ''}
              ${workout.rpe ? `<div><div class="feed-metric-lbl">Effort</div><div class="feed-metric-val">RPE ${workout.rpe}</div></div>` : ''}
            </div>
            ${workout.notes ? `<div class="text-xs text-muted" style="margin-top:6px;">${escapeHtml(workout.notes)}</div>` : ''}
          </div>
        </div>
      `
        )
        .join('');

      feedEl.querySelectorAll('[data-open-member]').forEach((el) => {
        el.addEventListener('click', () => openMemberDetail(el.dataset.openMember));
      });
    }
  }

  function renderStatsView() {
    const user = getActiveUser();
    const unit = user.profile.unit || 'lbs';
    const m = Data.computeUserMetrics(user, 7);
    const stepGoal = user.profile.dailyStepGoal || 10000;
    const showAll = viewScope === 'all';

    renderNativeHealthBanner();

    const allPanel = document.getElementById('statsAllMembersPanel');
    const myTools = document.getElementById('statsMyPersonalTools');
    const memberColHead = document.getElementById('statsMemberColHead');
    const tblTitle = document.getElementById('statsTableTitle');
    if (allPanel && myTools) {
      allPanel.style.display = showAll ? 'block' : 'none';
      myTools.style.display = showAll ? 'none' : 'block';
      if (showAll) renderAllMembersCards(document.getElementById('statsAllMembersGrid'));
    }
    if (memberColHead) memberColHead.style.display = showAll ? 'table-cell' : 'none';
    if (tblTitle) tblTitle.textContent = showAll ? 'All Members — Logged Measurements' : `${user.profile.name}'s Logged Measurements`;

    const qStatus = document.getElementById('quickStepsStatus');
    if (qStatus) qStatus.textContent = `${m.todaySteps.toLocaleString()} / ${stepGoal.toLocaleString()} steps (${m.rings.steps.pct}%)`;
    const avgBadge = document.getElementById('statsStepsAvgBadge');
    if (avgBadge) avgBadge.textContent = `7d Avg: ${m.avgDailySteps.toLocaleString()}`;

    const wtLbl = document.getElementById('stWeightLabel');
    if (wtLbl) wtLbl.textContent = `Weight (${unit})`;
    const dateInput = document.getElementById('stDate');
    if (dateInput && !dateInput.value) dateInput.value = todayISO();
    updateLiveBmiHint();

    Charts.renderStepsChart(document.getElementById('statsStepsChart'), user.stats, stepGoal);
    Charts.renderHeartRateChart(document.getElementById('statsHRChart'), user.stats);
    Charts.renderWeightChart(document.getElementById('statsWeightChart'), user.stats, user.profile.goalWeight, unit);
    Charts.renderBPChart(document.getElementById('statsBPChart'), user.stats);

    // Heart Rate Training Zones
    const hrData = Data.getHeartRateZones(user.profile.age || 35, m.latestRhr);
    const hrMeta = document.getElementById('hrZonesMeta');
    const hrMax = document.getElementById('hrMaxBadge');
    if (hrMeta) hrMeta.textContent = `Age ${user.profile.age || 35} • ${hrData.method}${m.latestRhr ? ` (RHR ${m.latestRhr} bpm)` : ' — log RHR for personalized reserve zones'}`;
    if (hrMax) hrMax.textContent = `Est. Max: ${hrData.maxHr} bpm`;
    const hrGrid = document.getElementById('hrZonesGrid');
    if (hrGrid) {
      hrGrid.innerHTML = hrData.zones
        .map(
          (z) => `
        <div class="hr-zone-card" style="border-top-color:${z.color};">
          <div class="hr-zone-title" style="color:${z.color};">Zone ${z.zone} • ${z.name}</div>
          <div class="hr-zone-bpm num">${z.range[0]}–${z.range[1]} bpm</div>
          <div class="hr-zone-use">${escapeHtml(z.use)}</div>
        </div>
      `
        )
        .join('');
    }

    const rows = showAll
      ? state.users
          .flatMap((u) => (u.stats || []).map((s) => ({ owner: u, stat: s })))
          .sort((a, b) => (b.stat.date || '').localeCompare(a.stat.date || ''))
      : [...user.stats]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((s) => ({ owner: user, stat: s }));

    document.getElementById('statsCountLabel').textContent = `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`;

    const tbody = document.getElementById('statsTableBody');
    if (!tbody) return;
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${showAll ? 9 : 8}" style="text-align:center; padding:26px; color:var(--text-muted);">No stats logged yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map(({ owner, stat: s }) => {
        const ownerUnit = owner.profile.unit || 'lbs';
        const canShowWt = owner.id === state.activeUserId || owner.profile.shareWeightPublicly !== false;
        const bpCat = Data.getBPCategory(s.systolic, s.diastolic);
        const bmiCat = Data.getBMICategory(s.bmi);
        const rhrBf = [s.rhr ? `${s.rhr} bpm` : null, s.bodyFat ? `${s.bodyFat}% BF` : null, s.waist ? `${s.waist}"` : null]
          .filter(Boolean)
          .join(' • ');

        return `
          <tr>
            ${
              showAll
                ? `<td style="white-space:nowrap;"><span class="flex-row" style="gap:6px;"><span class="avatar avatar-sm" style="width:22px;height:22px;font-size:0.65rem;background:${escapeHtml(owner.profile.color || '#fc4c02')};">${escapeHtml(Data.getInitials(owner.profile.name))}</span><strong class="text-xs">${escapeHtml(owner.profile.name)}</strong></span></td>`
                : ''
            }
            <td class="num" style="white-space:nowrap;">${escapeHtml(s.date)}</td>
            <td class="num" style="font-weight:700;">${s.weight != null ? (canShowWt ? Data.formatWeight(s.weight, ownerUnit) : '<span class="text-muted">Private</span>') : '—'}</td>
            <td class="num">${s.steps != null ? Number(s.steps).toLocaleString() : '<span class="text-muted">—</span>'}</td>
            <td class="num">${s.bmi != null ? `${s.bmi.toFixed(1)} <span class="badge badge-${bmiCat.tone}">${bmiCat.label}</span>` : '—'}</td>
            <td class="num">${s.systolic && s.diastolic ? `${s.systolic}/${s.diastolic} <span class="badge badge-${bpCat.tone}">${bpCat.label}</span>` : '<span class="text-muted">—</span>'}</td>
            <td class="num text-sm">${rhrBf || '<span class="text-muted">—</span>'}</td>
            <td class="text-xs text-muted" style="max-width:190px;">${escapeHtml(s.notes || '—')}</td>
            <td>${owner.id === state.activeUserId ? `<button type="button" class="btn btn-ghost btn-sm" data-delete-stat="${s.id}" title="Delete entry">&times;</button>` : ''}</td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('[data-delete-stat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        user.stats = user.stats.filter((x) => x.id !== btn.dataset.deleteStat);
        saveState();
        renderAll();
        showToast('Entry deleted.');
      });
    });
  }

  function renderProgramView() {
    const user = getActiveUser();
    const unit = user.profile.unit || 'lbs';
    document.getElementById('pgCurWtLabel').textContent = `Current Weight (${unit})`;
    document.getElementById('pgGoalWtLabel').textContent = `Goal Weight (${unit})`;

    const curLbs = getCurrentWeightLbs(user);
    document.getElementById('pgGoal').value = user.profile.goal || 'weight_loss';
    document.getElementById('pgCurrentWeight').value = curLbs ? toDisplayWeight(curLbs, unit) : '';
    document.getElementById('pgGoalWeight').value = user.profile.goalWeight ? toDisplayWeight(user.profile.goalWeight, unit) : '';
    document.getElementById('pgWeeks').value = user.profile.timeframeWeeks || 12;
    document.getElementById('pgDays').value = String(user.profile.daysPerWeek || 4);
    document.getElementById('pgDuration').value = String(user.profile.sessionMinutes || 45);
    document.getElementById('pgExperience').value = user.profile.experience || 'intermediate';
    updateGoalPacePreview();

    const eqGrid = document.getElementById('equipmentGrid');
    const eqCount = document.getElementById('eqCountBadge');
    const allEquipment = Data.getAllEquipment(state.customEquipment);
    if (eqCount) eqCount.textContent = `${state.ownedEquipment.length} active`;
    if (eqGrid) {
      eqGrid.innerHTML = allEquipment.map((eq) => {
        const owned = state.ownedEquipment.includes(eq.id);
        return `
          <label class="eq-card ${owned ? 'owned' : ''}">
            <input type="checkbox" class="eq-checkbox" data-eq-id="${eq.id}" ${owned ? 'checked' : ''} />
            <div style="flex:1; min-width:0;">
              <div class="flex-between" style="gap:6px;">
                <div class="eq-name">${escapeHtml(eq.name)}</div>
                ${eq.isCustom ? `<button type="button" class="btn btn-ghost btn-sm" style="min-height:24px; padding:0 6px;" data-remove-custom-eq="${eq.id}" title="Remove custom equipment">&times;</button>` : ''}
              </div>
              <div class="eq-desc">${escapeHtml(eq.description)}</div>
            </div>
          </label>
        `;
      }).join('');

      eqGrid.querySelectorAll('[data-eq-id]').forEach((cb) => {
        cb.addEventListener('change', (e) => {
          const id = e.target.dataset.eqId;
          syncProgramFormToProfile();
          if (e.target.checked) {
            if (!state.ownedEquipment.includes(id)) state.ownedEquipment.push(id);
          } else {
            if (state.ownedEquipment.length <= 1) {
              e.target.checked = true;
              showToast('Keep at least 1 equipment item selected.');
              return;
            }
            state.ownedEquipment = state.ownedEquipment.filter((x) => x !== id);
          }
          user.program = Data.generateProgram(user.profile, state.ownedEquipment, state.customExercises);
          saveState();
          renderAll();
          showToast('Shared gym equipment updated & plan refreshed.');
        });
      });

      eqGrid.querySelectorAll('[data-remove-custom-eq]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const eqId = btn.dataset.removeCustomEq;
          state.customEquipment = (state.customEquipment || []).filter((x) => x.id !== eqId);
          state.customExercises = (state.customExercises || []).filter((x) => !(x.equipment || []).includes(eqId));
          state.ownedEquipment = state.ownedEquipment.filter((x) => x !== eqId);
          user.program = Data.generateProgram(user.profile, state.ownedEquipment, state.customExercises);
          saveState();
          renderAll();
          showToast('Custom equipment removed & plan refreshed.');
        });
      });
    }

    // Quick-Add Preset Chips
    const presetContainer = document.getElementById('equipmentPresetChips');
    if (presetContainer) {
      const existingIds = new Set(allEquipment.map((e) => e.id));
      const remaining = (Data.EQUIPMENT_PRESETS || []).filter((p) => !existingIds.has(p.id));
      if (remaining.length === 0) {
        presetContainer.innerHTML = `<span class="text-xs text-muted">All quick-add presets are already in your gym! Use the custom form below to add anything else.</span>`;
      } else {
        presetContainer.innerHTML = remaining
          .map((p) => `<button type="button" class="sport-chip" data-add-preset="${p.id}">+ ${escapeHtml(p.name)}</button>`)
          .join('');
        presetContainer.querySelectorAll('[data-add-preset]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const preset = Data.EQUIPMENT_PRESETS.find((p) => p.id === btn.dataset.addPreset);
            if (!preset) return;
            state.customEquipment = state.customEquipment || [];
            state.customExercises = state.customExercises || [];
            state.customEquipment.push({
              id: preset.id,
              name: preset.name,
              category: preset.category,
              description: preset.description,
              isCustom: true
            });
            if (!state.ownedEquipment.includes(preset.id)) state.ownedEquipment.push(preset.id);
            (preset.exercises || []).forEach((ex) => {
              state.customExercises.push({
                ...ex,
                equipment: [preset.id],
                isCustom: true
              });
            });
            syncProgramFormToProfile();
            user.program = Data.generateProgram(user.profile, state.ownedEquipment, state.customExercises);
            saveState();
            renderAll();
            showToast(`Added ${preset.name} + ${preset.exercises.length} exercises & updated your program!`);
          });
        });
      }
    }

    const prog = user.program;
    if (!prog) return;
    document.getElementById('progHeaderTitle').textContent = `${user.profile.name}'s ${prog.daysPerWeek}-Day ${prog.goalLabel} Plan`;
    document.getElementById('progHeaderDesc').textContent = prog.summary;
    document.getElementById('progRepBadge').textContent = prog.repScheme;
    document.getElementById('progCardioBadge').textContent = prog.cardioFocus;

    const daysEl = document.getElementById('programDaysContainer');
    daysEl.innerHTML = prog.days
      .map(
        (day, idx) => `
      <div class="card program-day-card">
        <div class="flex-between">
          <div>
            <span class="badge badge-info">${escapeHtml(day.dayLabel)} • ~${day.estMinutes} min</span>
            <h3 class="card-title mt-12" style="margin-top:8px;">${escapeHtml(day.title)}</h3>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-start-day="${idx}">Start</button>
        </div>

        <div class="text-xs text-muted"><strong>Warm-up:</strong> ${escapeHtml(day.warmup)}</div>

        <div class="grid" style="gap:8px;">
          ${day.exercises
            .map(
              (ex, exIdx) => `
            <div class="program-ex-item">
              <div class="program-ex-top">
                <span class="program-ex-name">${escapeHtml(ex.name)}</span>
                <div class="flex-row" style="gap:6px;">
                  <span class="program-ex-rx num">${ex.type === 'cardio' ? escapeHtml(ex.reps) : `${ex.sets} × ${escapeHtml(ex.reps)}`}</span>
                  <button type="button" class="demo-btn" data-demo-prog="${idx}:${exIdx}">Demo ▶</button>
                </div>
              </div>
              <div class="flex-row" style="gap:5px; margin-top:5px;">
                ${ex.equipment.map((e) => `<span class="eq-pill">${escapeHtml(eqLabel(e))}</span>`).join('')}
                <span class="text-xs text-muted">Rest: ${escapeHtml(ex.rest)}</span>
              </div>
              <div class="program-ex-cue">${escapeHtml(ex.cue)}</div>
            </div>
          `
            )
            .join('')}
        </div>

        <div class="text-xs text-muted"><strong>Cool-down:</strong> ${escapeHtml(day.cooldown)}</div>
      </div>
    `
      )
      .join('');

    daysEl.querySelectorAll('[data-start-day]').forEach((btn) => {
      btn.addEventListener('click', () => loadProgramDayIntoLogger(Number(btn.dataset.startDay)));
    });

    daysEl.querySelectorAll('[data-demo-prog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [dIdx, eIdx] = btn.dataset.demoProg.split(':').map(Number);
        const ex = prog.days?.[dIdx]?.exercises?.[eIdx];
        if (ex) openExerciseDemo(ex);
      });
    });
  }

  function renderHistory() {
    const user = getActiveUser();
    const showAll = viewScope === 'all';
    populateCloudSyncForm();

    document.getElementById('profName').value = user.profile.name || '';
    document.getElementById('profFeet').value = user.profile.heightFeet || 5;
    document.getElementById('profInches').value = user.profile.heightInches || 10;
    document.getElementById('profAge').value = user.profile.age || 35;
    document.getElementById('profUnit').value = user.profile.unit || 'lbs';
    document.getElementById('profStepGoal').value = user.profile.dailyStepGoal || 10000;
    document.getElementById('profShareWeight').checked = user.profile.shareWeightPublicly !== false;

    const listTitle = document.getElementById('historyListTitle');
    if (listTitle) listTitle.textContent = showAll ? 'All Members — Completed Workouts' : `${user.profile.name}'s Completed Workouts`;

    const query = (document.getElementById('historySearch')?.value || '').trim().toLowerCase();
    const list = document.getElementById('workoutHistoryList');
    if (!list) return;

    const rawEntries = showAll
      ? state.users
          .flatMap((u) => (u.workouts || []).map((w) => ({ owner: u, workout: w })))
          .sort((a, b) => (b.workout.date || '').localeCompare(a.workout.date || ''))
      : (user.workouts || []).map((w) => ({ owner: user, workout: w }));

    const filtered = rawEntries.filter(({ owner, workout: w }) => {
      if (!query) return true;
      const inMember = (owner.profile.name || '').toLowerCase().includes(query);
      const inTitle = (w.title || '').toLowerCase().includes(query);
      const inEx = (w.exercises || []).some((e) => (e.name || '').toLowerCase().includes(query));
      return inMember || inTitle || inEx;
    });

    if (filtered.length === 0) {
      list.innerHTML = `<div class="chart-empty">No workouts logged yet.</div>`;
      return;
    }

    list.innerHTML = filtered
      .map(({ owner, workout: w }) => {
        const unit = owner.profile.unit || 'lbs';
        const totalSets = (w.exercises || []).reduce((sum, e) => sum + (e.sets?.length || 0), 0);
        const exSummary = (w.exercises || [])
          .map((e) => {
            const best = (e.sets || [])
              .map((s) => (s.weight ? `${s.reps}@${s.weight}${e.type === 'cardio' ? '%' : unit}` : `${s.reps}`))
              .join(', ');
            return `<div class="text-xs" style="margin-top:4px;"><strong>${escapeHtml(e.name)}:</strong> <span class="text-muted num">${escapeHtml(best)}</span></div>`;
          })
          .join('');

        return `
          <div class="workout-history-item">
            <div class="workout-history-top">
              <div>
                ${
                  showAll
                    ? `<div class="flex-row" style="gap:6px; margin-bottom:4px;"><span class="avatar avatar-sm" style="width:22px;height:22px;font-size:0.65rem;background:${escapeHtml(owner.profile.color || '#fc4c02')};">${escapeHtml(Data.getInitials(owner.profile.name))}</span><strong class="text-xs">${escapeHtml(owner.profile.name)}</strong></div>`
                    : ''
                }
                <div style="font-weight:700; font-size:1rem;">${Data.getActivityMeta(w.activityType).emoji} ${escapeHtml(w.title)}</div>
                <div class="text-xs text-muted num" style="margin-top:3px;">
                  ${escapeHtml(w.date)} • ${w.durationMinutes} min${totalSets > 0 ? ` • ${totalSets} sets` : ''}${w.distance ? ` • ${escapeHtml(w.distance)}` : ''}${w.rpe ? ` • RPE ${w.rpe}` : ''}${w.calories ? ` • ~${w.calories} kcal` : ''}${w.avgHr ? ` • HR ${w.avgHr}${w.maxHr ? `/${w.maxHr}` : ''} bpm` : ''}
                </div>
              </div>
              <div class="flex-row">
                ${(w.exercises || []).length > 0 ? `<button type="button" class="btn btn-secondary btn-sm" data-repeat-wk="${owner.id}:${w.id}">Repeat</button>` : ''}
                ${owner.id === state.activeUserId ? `<button type="button" class="btn btn-ghost btn-sm" data-delete-wk="${w.id}">Delete</button>` : ''}
              </div>
            </div>
            ${exSummary ? `<div class="mt-12">${exSummary}</div>` : ''}
            ${w.notes ? `<div class="text-xs text-muted mt-12"><em>Note: ${escapeHtml(w.notes)}</em></div>` : ''}
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-repeat-wk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [ownerId, wkId] = btn.dataset.repeatWk.split(':');
        const owner = state.users.find((u) => u.id === ownerId) || user;
        const found = (owner.workouts || []).find((w) => w.id === wkId);
        if (!found) return;
        document.getElementById('wkDate').value = todayISO();
        document.getElementById('wkTitle').value = found.title;
        document.getElementById('wkDuration').value = found.durationMinutes || 45;
        activeExercises = JSON.parse(JSON.stringify(found.exercises || [])).map((ex) => ({
          ...ex,
          sets: (ex.sets || []).map((s) => ({ ...s, done: false }))
        }));
        openActiveWorkoutOverlay();
        showToast(`Started "${found.title}"!`);
      });
    });

    list.querySelectorAll('[data-delete-wk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        user.workouts = user.workouts.filter((w) => w.id !== btn.dataset.deleteWk);
        saveState();
        renderAll();
        showToast('Workout removed from history.');
      });
    });
  }

  function renderAll() {
    const demoBanner = document.getElementById('demoModeBanner');
    if (demoBanner) demoBanner.classList.toggle('visible', isCurrentlyDemoState(state));
    applyTheme();
    renderUserChrome();
    populateExercisePicker();
    renderWorkoutLauncher();
    renderDashboard();
    renderCompeteView();
    renderStatsView();
    renderProgramView();
    renderHistory();
    renderActiveExercises();
  }

  // Initial defaults
  const wkDateEl = document.getElementById('wkDate');
  if (wkDateEl) wkDateEl.value = todayISO();
  const stDateEl = document.getElementById('stDate');
  if (stDateEl) stDateEl.value = todayISO();

  renderAll();

  // Auto-sync on launch & resume (Cloud + Native Android Health Connect)
  if (CloudSync && CloudSync.loadConfig().enabled) {
    runCloudSync(true);
  }
  if (NativeHealth && NativeHealth.isNativeAndroid() && NativeHealth.isAutoSyncEnabled()) {
    syncFromAndroidHealthConnect(true);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (NativeHealth && NativeHealth.isNativeAndroid() && NativeHealth.isAutoSyncEnabled()) {
        syncFromAndroidHealthConnect(true);
      }
      if (CloudSync && CloudSync.loadConfig().enabled) {
        runCloudSync(true);
      }
    }
  });

  setInterval(() => {
    if (document.visibilityState === 'visible' && CloudSync && CloudSync.loadConfig().enabled) {
      runCloudSync(true);
    }
  }, 60000);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
