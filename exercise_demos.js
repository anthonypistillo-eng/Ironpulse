/* ==========================================================================
   IronPulse — Animated SVG Exercise Demonstrator & Form Coach
   Works 100% offline on Desktop & Android + optional YouTube video guide link
   ========================================================================== */

window.IronPulseDemos = (() => {
  // Map every exercise ID (or fallback by name/pattern) to a clean biomechanical animation preset + form steps
  const PRESETS = {
    squat: {
      label: 'Lower Body Squat Pattern',
      tempo: '2s down • 1s pause • 1s up',
      steps: [
        'Set feet shoulder-width apart with toes slightly turned out; brace your core before descending.',
        'Sit hips back and down while tracking knees over mid-foot until thighs reach parallel.',
        'Drive firmly through the middle of your feet to stand tall without letting knees cave inward.'
      ],
      avoid: 'Rounding your lower back or lifting heels off the floor at the bottom.'
    },
    hinge: {
      label: 'Hip Hinge / Posterior Chain',
      tempo: '3s lower • squeeze glutes at top',
      steps: [
        'Hold weight close to thighs with a slight, fixed bend in your knees and chest proud.',
        'Push hips straight backward (like closing a car door) until you feel a strong hamstring stretch.',
        'Keep spine neutral, then drive hips forward forcefully to lock out tall without over-arching.'
      ],
      avoid: 'Turning the hinge into a squat or letting the weight drift away from your legs.'
    },
    press_horiz: {
      label: 'Horizontal Press (Chest & Triceps)',
      tempo: '2s lower • crisp press',
      steps: [
        'Pull shoulder blades back and down into the bench or floor mat; keep wrists stacked over elbows.',
        'Lower the bar or dumbbells under control at roughly a 45° elbow angle.',
        'Press smoothly back to lockout while keeping glutes and core engaged.'
      ],
      avoid: 'Flaring elbows straight out to 90° or bouncing the weight at the bottom.'
    },
    press_vert: {
      label: 'Overhead Press / Shoulder Raise',
      tempo: '1s up • 2s controlled lower',
      steps: [
        'Stand tall with ribs stacked over hips and glutes squeezed tight.',
        'Press weight straight upward (or raise smoothly to shoulder height for lateral raises).',
        'Lower slowly with full control back to the starting position.'
      ],
      avoid: 'Leaning back excessively or shrugging shoulders up toward your ears.'
    },
    pull_vert: {
      label: 'Vertical Pull (Lats & Upper Back)',
      tempo: '1s pull • 1s squeeze • 2s stretch',
      steps: [
        'Grip the bar just outside shoulder width and depress shoulders away from your ears.',
        'Lead with your elbows—pull them down toward your ribs until the bar reaches upper chest.',
        'Control the return all the way up for a full lat stretch.'
      ],
      avoid: 'Swinging your torso backward using momentum instead of your back muscles.'
    },
    pull_horiz: {
      label: 'Horizontal Row / Rear Delt Pull',
      tempo: '1s pull • 1s pause • 2s return',
      steps: [
        'Keep torso braced and neutral (hinged for barbell/DB rows, upright for seated cable/band pulls).',
        'Pull elbows back toward your hips or ears (for face pulls) and squeeze shoulder blades together.',
        'Extend arms smoothly without letting your shoulders round forward.'
      ],
      avoid: 'Jerking the weight with your lower back or rushing the lowering phase.'
    },
    arms: {
      label: 'Arm Isolation (Biceps / Triceps)',
      tempo: '1s squeeze • 2s lower',
      steps: [
        'Pin your upper arms and elbows firmly by your sides.',
        'Move only at the elbow joint through a full, controlled range of motion.',
        'Pause briefly at peak contraction before returning slowly.'
      ],
      avoid: 'Swinging your shoulders or torso to cheat the weight up.'
    },
    treadmill: {
      label: 'iFit Treadmill Conditioning',
      tempo: 'Steady athletic cadence',
      steps: [
        'Stand tall with a slight forward lean from the ankles—avoid holding onto the handrails.',
        'Pump bent arms naturally at 90° and land softly under your center of mass.',
        'Adjust incline (8–12% for fat-burn walks) or speed intervals to stay in your target HR zone.'
      ],
      avoid: 'Over-striding ahead of your hips or leaning heavily on the console.'
    },
    boxing: {
      label: 'Everlast Heavy Bag Boxing / Kickboxing',
      tempo: 'Crisp combos • light feet',
      steps: [
        'Take an athletic staggered stance with hands high protecting your chin and elbows tucked.',
        'Rotate your hips and pivot your rear foot on crosses and hooks; snap punches right back to guard.',
        'Stay light on the balls of your feet and exhale sharply on every strike.'
      ],
      avoid: 'Pushing the bag instead of snapping punches, or dropping your non-punching hand.'
    },
    core_mat: {
      label: 'Floor Mat Core & Glute Stability',
      tempo: 'Slow, braced control',
      steps: [
        'Press lower back gently into the floor mat (or maintain a straight head-to-heel line on planks).',
        'Exhale as you brace your abs and execute each rep with slow, deliberate tension.',
        'Keep ankle weights or plate under complete control—zero swinging.'
      ],
      avoid: 'Arching your lower back off the mat or holding your breath.'
    }
  };

  function resolveCategory(exercise) {
    const id = (exercise?.id || exercise?.exerciseId || '').toLowerCase();
    const name = (exercise?.name || '').toLowerCase();
    const pat = (exercise?.pattern || '').toLowerCase();

    if (id.includes('treadmill') || name.includes('treadmill') || name.includes('incline') || name.includes('run') || name.includes('walk')) return 'treadmill';
    if (id.includes('bag') || name.includes('bag') || name.includes('boxing') || name.includes('kickbox')) return 'boxing';
    if (id.includes('squat') || id.includes('lunge') || id.includes('thruster') || name.includes('squat') || name.includes('lunge')) return 'squat';
    if (id.includes('rdl') || id.includes('rack_pull') || id.includes('deadlift') || name.includes('deadlift') || name.includes('rack pull')) return 'hinge';
    if (id.includes('lat_pulldown') || id.includes('pull_up') || name.includes('pulldown') || name.includes('pull-up') || name.includes('chin-up')) return 'pull_vert';
    if (id.includes('row') || id.includes('face_pull') || id.includes('pull_apart') || name.includes('row') || name.includes('face pull') || name.includes('pull-apart')) return 'pull_horiz';
    if (id.includes('ohp') || id.includes('arnold') || id.includes('lateral') || name.includes('overhead') || name.includes('shoulder') || name.includes('lateral') || name.includes('halo')) return 'press_vert';
    if (id.includes('press') || id.includes('pushup') || name.includes('press') || name.includes('push-up') || name.includes('pushup')) return 'press_horiz';
    if (id.includes('curl') || id.includes('tricep') || name.includes('curl') || name.includes('tricep') || pat === 'arms') return 'arms';
    if (pat === 'core' || id.includes('ankle') || id.includes('plank') || id.includes('twist') || id.includes('bridge') || id.includes('climber')) return 'core_mat';
    if (pat === 'lower_push') return 'squat';
    if (pat === 'lower_hinge') return 'hinge';
    if (pat === 'upper_push') return 'press_horiz';
    if (pat === 'upper_pull') return 'pull_horiz';
    return 'core_mat';
  }

  function renderAnimatedSvg(category) {
    // Crisp Apple Fitness / Strava athletic vector figures with smooth CSS keyframe motion
    const floor = `<line x1="24" y1="168" x2="296" y2="168" stroke="var(--border-strong)" stroke-width="3" stroke-linecap="round" />`;

    switch (category) {
      case 'squat':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Squat form animation">
            ${floor}
            <!-- Power rack upright hint -->
            <line x1="78" y1="24" x2="78" y2="168" stroke="var(--border-strong)" stroke-width="5" stroke-linecap="round" />
            <line x1="242" y1="24" x2="242" y2="168" stroke="var(--border-strong)" stroke-width="5" stroke-linecap="round" />
            <g class="anim-squat">
              <!-- Barbell + Plates -->
              <line x1="92" y1="58" x2="228" y2="58" stroke="var(--text)" stroke-width="5" stroke-linecap="round" />
              <rect x="96" y="42" width="11" height="32" rx="3" fill="#fc4c02" />
              <rect x="213" y="42" width="11" height="32" rx="3" fill="#fc4c02" />
              <!-- Head & Torso -->
              <circle cx="160" cy="40" r="13" fill="var(--text)" />
              <line x1="160" y1="54" x2="160" y2="104" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
              <!-- Arms gripping bar -->
              <path d="M160 64 L132 72 L124 58 M160 64 L188 72 L196 58" fill="none" stroke="var(--text)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
            </g>
            <!-- Legs flexing -->
            <path class="anim-squat-legs" d="M160 104 L138 136 L142 165 M160 104 L182 136 L178 165" fill="none" stroke="#fc4c02" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Keep chest tall • Track knees over mid-foot</text>
          </svg>`;

      case 'hinge':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Hip hinge form animation">
            ${floor}
            <!-- Fixed lower legs -->
            <path d="M150 112 L156 142 L152 165" fill="none" stroke="var(--text)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" />
            <!-- Hinged upper body + barbell -->
            <g class="anim-hinge" style="transform-origin: 150px 112px;">
              <line x1="150" y1="112" x2="152" y2="56" stroke="#fc4c02" stroke-width="11" stroke-linecap="round" />
              <circle cx="152" cy="40" r="13" fill="var(--text)" />
              <line x1="154" y1="66" x2="176" y2="112" stroke="var(--text)" stroke-width="8" stroke-linecap="round" />
              <circle cx="178" cy="118" r="14" fill="#fc4c02" opacity="0.92" />
              <circle cx="178" cy="118" r="5" fill="var(--bg-card)" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Push hips back • Keep back flat &amp; bar close</text>
          </svg>`;

      case 'press_horiz':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Horizontal press animation">
            ${floor}
            <!-- Bench / Floor mat -->
            <rect x="76" y="138" width="168" height="12" rx="6" fill="var(--border-strong)" />
            <!-- Lying torso & legs -->
            <circle cx="102" cy="126" r="12" fill="var(--text)" />
            <line x1="116" y1="130" x2="196" y2="130" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <path d="M196 130 L226 132 L232 164" fill="none" stroke="var(--text)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
            <!-- Pressing arms & bar -->
            <g class="anim-press-up">
              <line x1="138" y1="128" x2="138" y2="76" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" />
              <line x1="152" y1="128" x2="152" y2="76" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" />
              <rect x="116" y="64" width="58" height="12" rx="4" fill="#fc4c02" />
              <circle cx="122" cy="70" r="11" fill="var(--text)" />
              <circle cx="168" cy="70" r="11" fill="var(--text)" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">45° elbow angle • Controlled lower, strong press</text>
          </svg>`;

      case 'press_vert':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Overhead press animation">
            ${floor}
            <circle cx="160" cy="64" r="13" fill="var(--text)" />
            <line x1="160" y1="78" x2="160" y2="126" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <path d="M160 126 L146 165 M160 126 L174 165" fill="none" stroke="var(--text)" stroke-width="9" stroke-linecap="round" />
            <g class="anim-ohp">
              <path d="M160 88 L130 84 L126 52 M160 88 L190 84 L194 52" fill="none" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
              <rect x="112" y="42" width="28" height="11" rx="4" fill="#fc4c02" />
              <rect x="180" y="42" width="28" height="11" rx="4" fill="#fc4c02" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Brace core &amp; glutes • Press straight overhead</text>
          </svg>`;

      case 'pull_vert':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Lat pulldown / pull-up animation">
            ${floor}
            <!-- Lat machine top pulley -->
            <line x1="90" y1="20" x2="230" y2="20" stroke="var(--border-strong)" stroke-width="6" stroke-linecap="round" />
            <line x1="160" y1="20" x2="160" y2="56" stroke="#0ea5e9" stroke-width="3" stroke-dasharray="4 3" />
            <!-- Seated athlete -->
            <rect x="132" y="138" width="56" height="10" rx="5" fill="var(--border-strong)" />
            <circle cx="160" cy="84" r="12" fill="var(--text)" />
            <line x1="160" y1="98" x2="160" y2="138" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <path d="M160 138 L142 165 M160 138 L178 165" fill="none" stroke="var(--text)" stroke-width="8" stroke-linecap="round" />
            <!-- Moving bar & arms -->
            <g class="anim-pulldown">
              <line x1="108" y1="54" x2="212" y2="54" stroke="#fc4c02" stroke-width="6" stroke-linecap="round" />
              <path d="M160 104 L124 84 L116 56 M160 104 L196 84 L204 56" fill="none" stroke="#fc4c02" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Drive elbows to ribs • Squeeze lats at chest</text>
          </svg>`;

      case 'pull_horiz':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Horizontal row animation">
            ${floor}
            <!-- Cable / Anchor upright -->
            <line x1="56" y1="28" x2="56" y2="168" stroke="var(--border-strong)" stroke-width="6" stroke-linecap="round" />
            <!-- Seated athlete -->
            <circle cx="212" cy="74" r="12" fill="var(--text)" />
            <line x1="212" y1="88" x2="212" y2="138" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <path d="M212 138 L156 150 L114 162" fill="none" stroke="var(--text)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
            <!-- Pulling arm + cable -->
            <g class="anim-row">
              <line x1="56" y1="108" x2="162" y2="108" stroke="#0ea5e9" stroke-width="3" />
              <path d="M212 96 L186 116 L160 108" fill="none" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
              <circle cx="158" cy="108" r="6" fill="#fc4c02" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Keep torso tall • Pull elbows back &amp; squeeze</text>
          </svg>`;

      case 'arms':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Arm curl / extension animation">
            ${floor}
            <circle cx="154" cy="48" r="13" fill="var(--text)" />
            <line x1="154" y1="62" x2="154" y2="116" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <path d="M154 116 L144 165 M154 116 L166 165" fill="none" stroke="var(--text)" stroke-width="9" stroke-linecap="round" />
            <!-- Pinned upper arm -->
            <line x1="156" y1="74" x2="162" y2="108" stroke="var(--text)" stroke-width="8" stroke-linecap="round" />
            <!-- Moving forearm + dumbbell -->
            <g class="anim-curl" style="transform-origin: 162px 108px;">
              <line x1="162" y1="108" x2="196" y2="96" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" />
              <rect x="190" y="84" width="16" height="22" rx="4" fill="#fc4c02" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Pin elbows to sides • Smooth controlled squeeze</text>
          </svg>`;

      case 'treadmill':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Treadmill stride animation">
            ${floor}
            <!-- iFit Treadmill deck & console -->
            <path d="M74 156 L224 134" stroke="var(--text)" stroke-width="10" stroke-linecap="round" />
            <path d="M224 134 L244 64 L216 56" fill="none" stroke="var(--border-strong)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
            <rect x="210" y="44" width="28" height="16" rx="4" fill="#0ea5e9" />
            <!-- Striding athlete -->
            <g class="anim-stride">
              <circle cx="154" cy="54" r="12" fill="var(--text)" />
              <line x1="152" y1="68" x2="146" y2="108" stroke="var(--text)" stroke-width="10" stroke-linecap="round" />
              <path d="M150 78 L174 88 L184 74" fill="none" stroke="#fc4c02" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M146 108 L170 124 L176 140" fill="none" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M146 108 L126 128 L112 146" fill="none" stroke="var(--text)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Hands off rails • Drive arms &amp; stay tall on incline</text>
          </svg>`;

      case 'boxing':
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Heavy bag boxing animation">
            ${floor}
            <!-- Everlast freestanding punching bag -->
            <rect x="196" y="146" width="52" height="22" rx="8" fill="var(--border-strong)" />
            <g class="anim-bag" style="transform-origin: 222px 150px;">
              <rect x="206" y="34" width="32" height="114" rx="14" fill="#111827" stroke="#fc4c02" stroke-width="3" />
              <line x1="208" y1="66" x2="236" y2="66" stroke="#fc4c02" stroke-width="3" />
            </g>
            <!-- Boxer -->
            <circle cx="122" cy="54" r="12" fill="var(--text)" />
            <line x1="122" y1="68" x2="120" y2="116" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <path d="M120 116 L102 165 M120 116 L142 165" fill="none" stroke="var(--text)" stroke-width="9" stroke-linecap="round" />
            <!-- Guard hand + Punching hand -->
            <path d="M122 80 L138 74 L144 62" fill="none" stroke="var(--text)" stroke-width="7" stroke-linecap="round" />
            <g class="anim-punch">
              <line x1="124" y1="78" x2="196" y2="74" stroke="#fc4c02" stroke-width="8" stroke-linecap="round" />
              <circle cx="200" cy="74" r="9" fill="#fa114f" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Snap punches from hips • Keep guard high</text>
          </svg>`;

      case 'core_mat':
      default:
        return `
          <svg viewBox="0 0 320 190" class="demo-svg" role="img" aria-label="Floor mat core animation">
            ${floor}
            <!-- Floor mat -->
            <rect x="56" y="158" width="208" height="10" rx="5" fill="#0ea5e9" opacity="0.35" />
            <!-- Athlete lying on mat -->
            <circle cx="94" cy="144" r="12" fill="var(--text)" />
            <line x1="108" y1="148" x2="174" y2="148" stroke="var(--text)" stroke-width="11" stroke-linecap="round" />
            <!-- Animated leg raise with ankle weight highlight -->
            <g class="anim-legraise" style="transform-origin: 174px 148px;">
              <line x1="174" y1="148" x2="236" y2="132" stroke="#fc4c02" stroke-width="9" stroke-linecap="round" />
              <rect x="224" y="124" width="14" height="14" rx="4" fill="#fa114f" />
            </g>
            <text x="160" y="185" text-anchor="middle" class="demo-svg-caption">Press lower back to mat • Slow, braced control</text>
          </svg>`;
    }
  }

  function getDemoData(exercise) {
    const category = resolveCategory(exercise);
    const preset = PRESETS[category] || PRESETS.core_mat;
    const name = exercise?.name || 'Exercise';
    const youtubeQuery = encodeURIComponent(`${name} proper form tutorial`);
    return {
      name,
      category,
      label: preset.label,
      tempo: preset.tempo,
      cue: exercise?.cue || '',
      steps: preset.steps,
      avoid: preset.avoid,
      svg: renderAnimatedSvg(category),
      youtubeUrl: `https://www.youtube.com/results?search_query=${youtubeQuery}`
    };
  }

  return {
    getDemoData
  };
})();
