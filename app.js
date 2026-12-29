/* ==========================================================================
   IronPulse — Multi-User Application Controller, Activity Rings & Leaderboard
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const Data = window.IronPulseData;
  const Charts = window.IronPulseCharts;
  const HealthImport = window.IronPulseHealthImport;
  const STORAGE_KEY_V2 = 'ironpulse_state_v2';
  const STORAGE_KEY_V1 = 'ironpulse_state_v1';

  const todayISO = () => Data.localISO();

  function getDefaultState() {
    const ownedEquipment = Data.EQUIPMENT_LIST.filter((e) => e.defaultOwned).map((e) => e.id);
    const defaultUser = Data.createUser({ id: 'usr_primary', name: 'You', color: '#fc4c02' }, ownedEquipment);
    return {
      version: 2,
      theme: 'light',
      ownedEquipment,
      users: [defaultUser],
      activeUserId: defaultUser.id
    };
  }

  function loadState() {
    try {
      const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        const def = getDefaultState();
        const users = Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : def.users;
        const owned = Array.isArray(parsed.ownedEquipment) ? parsed.ownedEquipment : def.ownedEquipment;
        const activeUserId = users.some((u) => u.id === parsed.activeUserId) ? parsed.activeUserId : users[0].id;
        return {
          ...def,
          ...parsed,
          ownedEquipment: owned,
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

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to save state:', err);
    }
  }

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
    const found = Data.EQUIPMENT_LIST.find((e) => e.id === id);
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
  // ACTIVE WORKOUT SESSION & TIMERS
  // ========================================================================
  let activeExercises = [];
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

  function updateTimerDisplay() {
    const disp = document.getElementById('workoutTimerDisplay');
    const btn = document.getElementById('timerStartPauseBtn');
    if (disp) disp.textContent = formatHMS(timerSeconds);
    if (btn) btn.textContent = timerRunning ? 'Pause Timer' : timerSeconds > 0 ? 'Resume Timer' : 'Start Timer';
  }

  document.getElementById('timerStartPauseBtn')?.addEventListener('click', () => {
    if (timerRunning) {
      clearInterval(timerInterval);
      timerRunning = false;
    } else {
      timerRunning = true;
      timerInterval = setInterval(() => {
        timerSeconds += 1;
        updateTimerDisplay();
        const mins = Math.max(1, Math.round(timerSeconds / 60));
        const durInput = document.getElementById('wkDuration');
        if (durInput && timerSeconds % 60 === 0) durInput.value = mins;
      }, 1000);
    }
    updateTimerDisplay();
  });

  document.getElementById('timerResetBtn')?.addEventListener('click', () => {
    clearInterval(timerInterval);
    timerRunning = false;
    timerSeconds = 0;
    updateTimerDisplay();
  });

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
    const matched = Data.EXERCISE_LIBRARY.filter((ex) => ex.equipment.every((e) => owned.includes(e)));
    const others = Data.EXERCISE_LIBRARY.filter((ex) => !ex.equipment.every((e) => owned.includes(e)));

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

  function populateProgramDayDropdown() {
    const sel = document.getElementById('loadProgramDaySelect');
    const user = getActiveUser();
    if (!sel || !user.program) return;
    let html = '<option value="">Load from Program Day...</option>';
    user.program.days.forEach((d, i) => {
      html += `<option value="${i}">${escapeHtml(d.dayLabel)}: ${escapeHtml(d.title)}</option>`;
    });
    sel.innerHTML = html;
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
        name: ex.name,
        equipment: ex.equipment || [],
        type: ex.type || 'strength',
        cue: ex.cue || '',
        sets
      };
    });

    renderActiveExercises();
    switchView('workout');
    showToast(`Loaded "${day.title}" into your workout logger.`);
  }

  document.getElementById('loadProgramDaySelect')?.addEventListener('change', (e) => {
    if (e.target.value !== '') {
      loadProgramDayIntoLogger(Number(e.target.value));
      e.target.value = '';
    }
  });

  document.getElementById('addLibraryExBtn')?.addEventListener('click', () => {
    const id = document.getElementById('exercisePicker')?.value;
    const ex = Data.EXERCISE_LIBRARY.find((e) => e.id === id);
    if (!ex) return;
    activeExercises.push({
      name: ex.name,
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

  document.getElementById('clearWorkoutDraftBtn')?.addEventListener('click', () => {
    activeExercises = [];
    renderActiveExercises();
  });

  function renderActiveExercises() {
    const container = document.getElementById('activeExercisesContainer');
    const meta = document.getElementById('wkSummaryMeta');
    if (!container) return;

    const completedSets = activeExercises.reduce((acc, ex) => acc + ex.sets.filter((s) => s.done).length, 0);
    const totalSets = activeExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
    if (meta) meta.textContent = `${activeExercises.length} exercises • ${completedSets}/${totalSets} sets completed`;

    if (activeExercises.length === 0) {
      container.innerHTML = `<div class="chart-empty">No exercises added yet. Load a day from your program above or pick from your equipment library.</div>`;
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
              <button type="button" class="btn btn-ghost btn-sm" data-remove-ex="${exIdx}">Remove</button>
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
          const completed = activeExercises.reduce((acc, ex) => acc + ex.sets.filter((s) => s.done).length, 0);
          const total = activeExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
          if (meta) meta.textContent = `${activeExercises.length} exercises • ${completed}/${total} sets completed`;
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

    container.querySelectorAll('[data-remove-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeExercises.splice(Number(btn.dataset.removeEx), 1);
        renderActiveExercises();
      });
    });
  }

  document.getElementById('saveWorkoutBtn')?.addEventListener('click', () => {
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
      durationMinutes,
      rpe,
      calories,
      avgHr,
      maxHr,
      notes,
      exercises: JSON.parse(JSON.stringify(activeExercises))
    });
    saveState();

    clearInterval(timerInterval);
    timerRunning = false;
    timerSeconds = 0;
    updateTimerDisplay();
    activeExercises = [];
    document.getElementById('wkTitle').value = '';
    document.getElementById('wkDuration').value = '';
    document.getElementById('wkCalories').value = '';
    document.getElementById('wkAvgHr').value = '';
    document.getElementById('wkMaxHr').value = '';
    document.getElementById('wkNotes').value = '';
    renderActiveExercises();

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
    const existing = user.stats.find((s) => s.date === today);
    if (existing) {
      existing.steps = clean;
    } else {
      user.stats.push({
        id: `st_${Date.now()}`,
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
        notes: 'Quick step update'
      });
    }
    saveState();
    renderAll();
    showToast(`Today's steps updated to ${clean.toLocaleString()}!`);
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

    user.stats.push({
      id: `st_${Date.now()}`,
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
    user.program = Data.generateProgram(user.profile, state.ownedEquipment);
    saveState();
    renderAll();
    showToast(`Generated ${user.program.daysPerWeek}-day ${Data.GOALS[user.profile.goal]?.shortLabel} plan for ${user.profile.name}!`);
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
    saveState();
    renderAll();
    showToast('Profile settings saved.');
  });

  function loadDemoDataset() {
    const demo = Data.createMultiUserDemo();
    state.users = demo.users;
    state.activeUserId = demo.activeUserId;
    state.ownedEquipment = demo.ownedEquipment;
    activeExercises = [];
    saveState();
    renderAll();
    showToast('Loaded 3-member Club demo — check out the Leaderboard & Rings!');
  }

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

  function renderDashboard() {
    const user = getActiveUser();
    const unit = user.profile.unit || 'lbs';
    const m = Data.computeUserMetrics(user, 7);
    const curWeight = m.currentWeight;
    const goalWeight = user.profile.goalWeight;
    const startWeight = user.profile.startWeight || curWeight;
    const goalMeta = Data.GOALS[user.profile.goal] || Data.GOALS.weight_loss;

    // Greeting
    document.getElementById('dashGreeting').textContent = `${user.profile.name}'s Summary`;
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
            <div style="font-weight:700; margin-top:2px;">${escapeHtml(workout.title)}</div>
            <div class="feed-metrics num">
              <div><div class="feed-metric-lbl">Time</div><div class="feed-metric-val">${workout.durationMinutes} min</div></div>
              <div><div class="feed-metric-lbl">Exercises</div><div class="feed-metric-val">${(workout.exercises || []).length}</div></div>
              ${workout.calories ? `<div><div class="feed-metric-lbl">Burn</div><div class="feed-metric-val">${workout.calories} kcal</div></div>` : ''}
              ${workout.avgHr ? `<div><div class="feed-metric-lbl">Avg HR</div><div class="feed-metric-val">${workout.avgHr} bpm</div></div>` : ''}
              <div><div class="feed-metric-lbl">Effort</div><div class="feed-metric-val">RPE ${workout.rpe || '—'}</div></div>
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

    const sorted = [...user.stats].sort((a, b) => b.date.localeCompare(a.date));
    document.getElementById('statsCountLabel').textContent = `${sorted.length} ${sorted.length === 1 ? 'entry' : 'entries'}`;

    const tbody = document.getElementById('statsTableBody');
    if (!tbody) return;
    if (sorted.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:26px; color:var(--text-muted);">No stats logged yet for ${escapeHtml(user.profile.name)}.</td></tr>`;
      return;
    }

    tbody.innerHTML = sorted
      .map((s) => {
        const bpCat = Data.getBPCategory(s.systolic, s.diastolic);
        const bmiCat = Data.getBMICategory(s.bmi);
        const rhrBf = [s.rhr ? `${s.rhr} bpm` : null, s.bodyFat ? `${s.bodyFat}% BF` : null, s.waist ? `${s.waist}"` : null]
          .filter(Boolean)
          .join(' • ');

        return `
          <tr>
            <td class="num" style="white-space:nowrap;">${escapeHtml(s.date)}</td>
            <td class="num" style="font-weight:700;">${s.weight != null ? Data.formatWeight(s.weight, unit) : '—'}</td>
            <td class="num">${s.steps != null ? Number(s.steps).toLocaleString() : '<span class="text-muted">—</span>'}</td>
            <td class="num">${s.bmi != null ? `${s.bmi.toFixed(1)} <span class="badge badge-${bmiCat.tone}">${bmiCat.label}</span>` : '—'}</td>
            <td class="num">${s.systolic && s.diastolic ? `${s.systolic}/${s.diastolic} <span class="badge badge-${bpCat.tone}">${bpCat.label}</span>` : '<span class="text-muted">—</span>'}</td>
            <td class="num text-sm">${rhrBf || '<span class="text-muted">—</span>'}</td>
            <td class="text-xs text-muted" style="max-width:190px;">${escapeHtml(s.notes || '—')}</td>
            <td><button type="button" class="btn btn-ghost btn-sm" data-delete-stat="${s.id}" title="Delete entry">&times;</button></td>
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
    if (eqCount) eqCount.textContent = `${state.ownedEquipment.length} active`;
    if (eqGrid) {
      eqGrid.innerHTML = Data.EQUIPMENT_LIST.map((eq) => {
        const owned = state.ownedEquipment.includes(eq.id);
        return `
          <label class="eq-card ${owned ? 'owned' : ''}">
            <input type="checkbox" class="eq-checkbox" data-eq-id="${eq.id}" ${owned ? 'checked' : ''} />
            <div>
              <div class="eq-name">${escapeHtml(eq.name)}</div>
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
          user.program = Data.generateProgram(user.profile, state.ownedEquipment);
          saveState();
          renderAll();
          showToast('Shared gym equipment updated & plan refreshed.');
        });
      });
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
              (ex) => `
            <div class="program-ex-item">
              <div class="program-ex-top">
                <span class="program-ex-name">${escapeHtml(ex.name)}</span>
                <span class="program-ex-rx num">${ex.type === 'cardio' ? escapeHtml(ex.reps) : `${ex.sets} × ${escapeHtml(ex.reps)}`}</span>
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
  }

  function renderHistory() {
    const user = getActiveUser();
    document.getElementById('profName').value = user.profile.name || '';
    document.getElementById('profFeet').value = user.profile.heightFeet || 5;
    document.getElementById('profInches').value = user.profile.heightInches || 10;
    document.getElementById('profAge').value = user.profile.age || 35;
    document.getElementById('profUnit').value = user.profile.unit || 'lbs';
    document.getElementById('profStepGoal').value = user.profile.dailyStepGoal || 10000;
    document.getElementById('profShareWeight').checked = user.profile.shareWeightPublicly !== false;

    const query = (document.getElementById('historySearch')?.value || '').trim().toLowerCase();
    const list = document.getElementById('workoutHistoryList');
    if (!list) return;

    const filtered = (user.workouts || []).filter((w) => {
      if (!query) return true;
      const inTitle = (w.title || '').toLowerCase().includes(query);
      const inEx = (w.exercises || []).some((e) => (e.name || '').toLowerCase().includes(query));
      return inTitle || inEx;
    });

    if (filtered.length === 0) {
      list.innerHTML = `<div class="chart-empty">No workouts logged yet for ${escapeHtml(user.profile.name)}.</div>`;
      return;
    }

    const unit = user.profile.unit || 'lbs';

    list.innerHTML = filtered
      .map((w) => {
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
                <div style="font-weight:700; font-size:1rem;">${escapeHtml(w.title)}</div>
                <div class="text-xs text-muted num" style="margin-top:3px;">
                  ${escapeHtml(w.date)} • ${w.durationMinutes} min • ${totalSets} sets • RPE ${w.rpe || '—'}${w.calories ? ` • ~${w.calories} kcal` : ''}${w.avgHr ? ` • HR ${w.avgHr}${w.maxHr ? `/${w.maxHr}` : ''} bpm` : ''}
                </div>
              </div>
              <div class="flex-row">
                <button type="button" class="btn btn-secondary btn-sm" data-repeat-wk="${w.id}">Repeat</button>
                <button type="button" class="btn btn-ghost btn-sm" data-delete-wk="${w.id}">Delete</button>
              </div>
            </div>
            <div class="mt-12">${exSummary}</div>
            ${w.notes ? `<div class="text-xs text-muted mt-12"><em>Note: ${escapeHtml(w.notes)}</em></div>` : ''}
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-repeat-wk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = user.workouts.find((w) => w.id === btn.dataset.repeatWk);
        if (!found) return;
        document.getElementById('wkDate').value = todayISO();
        document.getElementById('wkTitle').value = found.title;
        document.getElementById('wkDuration').value = found.durationMinutes || 45;
        activeExercises = JSON.parse(JSON.stringify(found.exercises || [])).map((ex) => ({
          ...ex,
          sets: (ex.sets || []).map((s) => ({ ...s, done: false }))
        }));
        renderActiveExercises();
        switchView('workout');
        showToast(`Loaded "${found.title}" to repeat today.`);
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
    applyTheme();
    renderUserChrome();
    populateExercisePicker();
    populateProgramDayDropdown();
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

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
