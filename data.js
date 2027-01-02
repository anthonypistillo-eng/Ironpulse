/* ==========================================================================
   IronPulse — Equipment Registry, Exercise Library, Program Generator,
   Multi-User Schema & Competition Metrics
   ========================================================================== */

window.IronPulseData = (() => {
  const AVATAR_COLORS = [
    '#fc4c02', // Strava Flame
    '#0ea5e9', // Electric Blue
    '#16a34a', // Fitness Green
    '#8b5cf6', // Violet
    '#fa114f', // Apple Move Pink-Red
    '#f59e0b', // Amber Gold
    '#0d9488', // Teal
    '#ec4899'  // Rose
  ];

  const EQUIPMENT_LIST = [
    {
      id: 'power_rack',
      name: 'Leap Sports Power Rack (1 Barbell: Squat & Bench)',
      category: 'Strength',
      icon: 'rack',
      description: 'Power rack, pull-up bar, safety pins, and 1 barbell used strictly for squats & bench press.',
      defaultOwned: true
    },
    {
      id: 'weight_bench',
      name: 'Weight Bench (for Power Rack)',
      category: 'Strength',
      icon: 'bench',
      description: 'Flat/adjustable weight bench for barbell bench press, dumbbell presses, rows, flyes & split squats.',
      defaultOwned: true
    },
    {
      id: 'lat_pulldown',
      name: 'Lat Pulldown / Cable Machine',
      category: 'Strength',
      icon: 'cable',
      description: 'Integrated high/low pulley on the Leap Sports rack for back, arms, and core.',
      defaultOwned: true
    },
    {
      id: 'plates',
      name: 'Weight Plates',
      category: 'Strength',
      icon: 'plate',
      description: 'Assorted weight plates for rack loading, plate carries, halos, and core work.',
      defaultOwned: true
    },
    {
      id: 'bowflex_db',
      name: 'Bowflex Adjustable Dumbbells',
      category: 'Strength',
      icon: 'dumbbell',
      description: 'Quick-dial adjustable dumbbells for unilateral, hypertrophy, and supersets.',
      defaultOwned: true
    },
    {
      id: 'treadmill',
      name: 'iFit Treadmill',
      category: 'Cardio',
      icon: 'treadmill',
      description: 'Incline walking, tempo runs, HIIT sprint intervals, and active recovery.',
      defaultOwned: true
    },
    {
      id: 'punching_bag',
      name: 'Everlast Core Punching Bag',
      category: 'Conditioning',
      icon: 'bag',
      description: 'Freestanding heavy bag for boxing rounds, cardio finishers, and stress relief.',
      defaultOwned: true
    },
    {
      id: 'bands',
      name: 'Resistance Bands',
      category: 'Mobility & Assistance',
      icon: 'band',
      description: 'Warm-ups, pull-up assistance, face pulls, glute activation, and constant tension.',
      defaultOwned: true
    },
    {
      id: 'ankle_weights',
      name: 'Ankle Weights',
      category: 'Core & Glutes',
      icon: 'ankle',
      description: 'Added load for leg raises, donkey kicks, hip flexors, and floor conditioning.',
      defaultOwned: true
    },
    {
      id: 'floor_mats',
      name: 'Floor Mats',
      category: 'Bodyweight & Recovery',
      icon: 'mat',
      description: 'Core circuits, push-ups, stretching, foam rolling, and mobility work.',
      defaultOwned: true
    }
  ];

  // Popular Home Gym Expansion Presets (for "Add Equipment As You Buy It")
  const EQUIPMENT_PRESETS = [
    {
      id: 'kettlebell',
      name: 'Kettlebell(s)',
      category: 'Strength & Conditioning',
      description: 'Explosive hip-hinge conditioning, goblet work, and full-body swings.',
      exercises: [
        { id: 'kb_swing', name: 'Kettlebell Swings', muscle: 'Glutes, Hamstrings & Cardio', pattern: 'lower_hinge', type: 'strength', tier: 'conditioning', cue: 'Snap hips forward forcefully; arms act as straps—float bell to chest height.' },
        { id: 'kb_clean_press', name: 'Kettlebell Clean & Press', muscle: 'Shoulders & Full Body', pattern: 'upper_push', type: 'strength', tier: 'secondary', cue: 'Rack bell softly on forearm, brace abs, and press straight overhead.' }
      ]
    },
    {
      id: 'rowing_machine',
      name: 'Rowing Machine',
      category: 'Cardio',
      description: 'Low-impact full-body aerobic and HIIT conditioning.',
      exercises: [
        { id: 'rower_steady', name: 'Rowing Machine Endurance Session', muscle: 'Full Body Cardio', pattern: 'cardio', type: 'cardio', tier: 'cardio', cue: 'Order of drive: legs → lean back → pull arms; reverse smoothly on return.' },
        { id: 'rower_intervals', name: 'Rowing Machine 500m / 1-Min Intervals', muscle: 'VO2 Max & Back', pattern: 'conditioning', type: 'timed', tier: 'conditioning', cue: 'Strong leg drive at 24–28 spm; focus on crisp splits and controlled recovery.' }
      ]
    },
    {
      id: 'spin_bike',
      name: 'Stationary / Spin Bike',
      category: 'Cardio',
      description: 'Joint-friendly Zone 2 endurance rides and sprint intervals.',
      exercises: [
        { id: 'bike_zone2', name: 'Stationary Bike Zone 2 Ride', muscle: 'Legs & Cardio', pattern: 'cardio', type: 'cardio', tier: 'cardio', cue: 'Steady 75–90 RPM cadence with moderate resistance; stay in Zone 2 HR.' },
        { id: 'bike_hiit', name: 'Spin Bike HIIT Sprints', muscle: 'Quads & Conditioning', pattern: 'cardio', type: 'cardio', tier: 'conditioning', cue: '30s high-resistance push followed by 60s easy spin recovery.' }
      ]
    },
    {
      id: 'dip_bars',
      name: 'Dip Station / Rack Dip Attachment',
      category: 'Strength',
      description: 'Bodyweight and weighted dips plus hanging core raises.',
      exercises: [
        { id: 'parallel_dips', name: 'Chest / Tricep Parallel Bar Dips', muscle: 'Chest, Triceps & Delts', pattern: 'upper_push', type: 'strength', tier: 'secondary', cue: 'Slight forward lean for chest, upright for triceps; lower to 90° elbows.' },
        { id: 'dip_knee_raises', name: 'Captains Chair / Dip Bar Knee Raises', muscle: 'Lower Abs', pattern: 'core', type: 'strength', tier: 'core', cue: 'Curl pelvis up slightly at the top; avoid swinging legs.' }
      ]
    },
    {
      id: 'ez_curl_bar',
      name: 'EZ-Curl Bar',
      category: 'Strength',
      description: 'Wrist-friendly arm isolation for curls and skull crushers.',
      exercises: [
        { id: 'ez_bicep_curl', name: 'EZ-Bar Bicep Curl', muscle: 'Biceps', pattern: 'arms', type: 'strength', tier: 'accessory', cue: 'Grip angled handles, keep elbows pinned at sides, squeeze at top.' },
        { id: 'ez_skull_crusher', name: 'EZ-Bar Bench Skull Crushers', muscle: 'Triceps', pattern: 'arms', type: 'strength', tier: 'accessory', cue: 'Lower bar behind forehead with steady upper arms; extend smoothly.' }
      ]
    },
    {
      id: 'slam_ball',
      name: 'Medicine / Slam Ball',
      category: 'Conditioning',
      description: 'Explosive full-body slams and rotational core power.',
      exercises: [
        { id: 'med_ball_slams', name: 'Overhead Medicine Ball Slams', muscle: 'Full Body & Core', pattern: 'conditioning', type: 'timed', tier: 'conditioning', cue: 'Reach tall overhead, brace abs, and slam ball explosively into the mat.' }
      ]
    },
    {
      id: 'jump_rope',
      name: 'Jump Rope',
      category: 'Cardio',
      description: 'Fast footwork, calf endurance, and high-burn conditioning.',
      exercises: [
        { id: 'jump_rope_rounds', name: 'Jump Rope Conditioning Rounds', muscle: 'Calves & Cardio', pattern: 'conditioning', type: 'timed', tier: 'conditioning', cue: 'Stay light on balls of feet with small hops and quick wrist turns.' }
      ]
    },
    {
      id: 'ab_wheel',
      name: 'Ab Roller Wheel',
      category: 'Core & Glutes',
      description: 'High-tension anti-extension core strength on floor mats.',
      exercises: [
        { id: 'ab_wheel_rollout', name: 'Kneeling Ab Wheel Rollouts', muscle: 'Deep Core & Lats', pattern: 'core', type: 'strength', tier: 'core', cue: 'Tuck pelvis slightly, roll out without sagging lower back, pull back with abs.' }
      ]
    },
    {
      id: 'weighted_vest',
      name: 'Weighted Vest',
      category: 'Conditioning',
      description: 'Adds load to treadmill incline walks, push-ups, pull-ups, and lunges.',
      exercises: [
        { id: 'vest_incline_walk', name: 'Weighted Vest Power Walk / Lunges', muscle: 'Legs & Endurance', pattern: 'conditioning', type: 'timed', tier: 'conditioning', cue: 'Keep posture upright and core braced while carrying added vest load.' }
      ]
    }
  ];

  const EXERCISE_LIBRARY = [
    // --- Leap Sports Power Rack + 1 Barbell (Strictly Squats & Bench Press ONLY!) ---
    {
      id: 'barbell_back_squat',
      name: 'Barbell Back Squat',
      muscle: 'Legs',
      pattern: 'lower_push',
      equipment: ['power_rack', 'plates'],
      type: 'strength',
      tier: 'primary',
      cue: 'Set safety bars just below bottom depth; brace core and drive through mid-foot.'
    },
    {
      id: 'barbell_bench_press',
      name: 'Barbell Bench Press (in Power Rack)',
      muscle: 'Chest & Triceps',
      pattern: 'upper_push',
      equipment: ['power_rack', 'plates', 'weight_bench'],
      type: 'strength',
      tier: 'primary',
      cue: 'Set rack safety pins at chest level; tuck shoulder blades into bench, lower to mid-chest, press strong.'
    },
    {
      id: 'rack_pull_ups',
      name: 'Power Rack Pull-Ups (or Band-Assisted)',
      muscle: 'Back & Biceps',
      pattern: 'upper_pull',
      equipment: ['power_rack'],
      type: 'strength',
      tier: 'primary',
      cue: 'Loop a resistance band over the bar for assistance if needed; drive elbows to ribs.'
    },

    // --- Weight Bench + Bowflex Adjustable Dumbbells ---
    {
      id: 'db_bench_press',
      name: 'Bowflex Dumbbell Bench Press (Flat / Incline)',
      muscle: 'Chest & Triceps',
      pattern: 'upper_push',
      equipment: ['bowflex_db', 'weight_bench'],
      type: 'strength',
      tier: 'primary',
      cue: 'Plant feet firmly, 45° elbow angle, lower dumbbells to chest level and press smoothly.'
    },
    {
      id: 'db_chest_fly',
      name: 'Dumbbell Bench Chest Flyes',
      muscle: 'Chest',
      pattern: 'upper_push',
      equipment: ['bowflex_db', 'weight_bench'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Soft bend in elbows; open arms wide for a controlled chest stretch, squeeze together at top.'
    },
    {
      id: 'db_seated_ohp',
      name: 'Seated Bowflex Dumbbell Overhead Press',
      muscle: 'Shoulders',
      pattern: 'upper_push',
      equipment: ['bowflex_db', 'weight_bench'],
      type: 'strength',
      tier: 'primary',
      cue: 'Sit tall with back supported on upright bench; press dumbbells smoothly overhead without shrugging.'
    },
    {
      id: 'db_bench_row',
      name: 'Single-Arm Bench-Supported Dumbbell Row',
      muscle: 'Back & Lats',
      pattern: 'upper_pull',
      equipment: ['bowflex_db', 'weight_bench'],
      type: 'strength',
      tier: 'primary',
      cue: 'Place one knee and hand flat on the weight bench; drive elbow back toward your hip pocket.'
    },
    {
      id: 'db_bulgarian_bench',
      name: 'Bulgarian Split Squat (Rear Foot on Bench)',
      muscle: 'Quads & Glutes',
      pattern: 'lower_push',
      equipment: ['bowflex_db', 'weight_bench'],
      type: 'strength',
      tier: 'secondary',
      cue: 'Rest back laces on weight bench, drop hips straight down, drive up through front mid-foot.'
    },
    {
      id: 'bench_dips_or_ext',
      name: 'Dumbbell Overhead Tricep Extension (Seated on Bench)',
      muscle: 'Triceps',
      pattern: 'arms',
      equipment: ['bowflex_db', 'weight_bench'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Hold one Bowflex dumbbell overhead with both hands; lower behind head and lock out cleanly.'
    },

    // --- Lat Pulldown / Cable Machine ---
    {
      id: 'wide_lat_pulldown',
      name: 'Wide-Grip Lat Pulldown',
      muscle: 'Back',
      pattern: 'upper_pull',
      equipment: ['lat_pulldown'],
      type: 'strength',
      tier: 'primary',
      cue: 'Slight lean back, pull bar to upper chest, control the 2-second return.'
    },
    {
      id: 'seated_cable_row',
      name: 'Low-Pulley Seated Cable Row',
      muscle: 'Mid-Back',
      pattern: 'upper_pull',
      equipment: ['lat_pulldown'],
      type: 'strength',
      tier: 'secondary',
      cue: 'Keep torso tall, drive elbows past hips, squeeze shoulder blades together.'
    },
    {
      id: 'cable_tricep_pushdown',
      name: 'Cable Tricep Pushdown',
      muscle: 'Triceps',
      pattern: 'arms',
      equipment: ['lat_pulldown'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Pin elbows to sides; extend fully at the bottom without swinging shoulders.'
    },
    {
      id: 'cable_face_pull',
      name: 'High-Pulley Face Pull',
      muscle: 'Rear Delts & Upper Back',
      pattern: 'upper_pull',
      equipment: ['lat_pulldown'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Pull toward forehead with thumbs back; external rotation keeps shoulders healthy.'
    },
    {
      id: 'cable_bicep_curl',
      name: 'Low-Pulley Cable Curl',
      muscle: 'Biceps',
      pattern: 'arms',
      equipment: ['lat_pulldown'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Constant cable tension through full range; keep upper arms stationary.'
    },

    // --- Bowflex Adjustable Dumbbells ---
    {
      id: 'db_goblet_squat',
      name: 'Bowflex Goblet Squat',
      muscle: 'Legs',
      pattern: 'lower_push',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'primary',
      cue: 'Hold one dumbbell vertically at chest; elbows inside knees at the bottom.'
    },
    {
      id: 'db_rdl',
      name: 'Dumbbell Romanian Deadlift',
      muscle: 'Hamstrings & Glutes',
      pattern: 'lower_hinge',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'primary',
      cue: 'Glide dumbbells down thighs, stretch hamstrings, drive hips forward.'
    },
    {
      id: 'db_bulgarian_split_squat',
      name: 'Dumbbell Split Squat / Reverse Lunge',
      muscle: 'Quads & Glutes',
      pattern: 'lower_push',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'secondary',
      cue: 'Long stride, upright torso, drive through front heel.'
    },
    {
      id: 'db_floor_press',
      name: 'Dumbbell Floor / Bench Press',
      muscle: 'Chest',
      pattern: 'upper_push',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'primary',
      cue: '45-degree elbow angle; pause gently on the mat or bench before pressing.'
    },
    {
      id: 'db_arnold_press',
      name: 'Dumbbell Shoulder / Arnold Press',
      muscle: 'Shoulders',
      pattern: 'upper_push',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'secondary',
      cue: 'Smooth rotation from palms-in to palms-forward; avoid arching lower back.'
    },
    {
      id: 'db_one_arm_row',
      name: 'Single-Arm Dumbbell Row',
      muscle: 'Back',
      pattern: 'upper_pull',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'secondary',
      cue: 'Brace free hand on rack upright; pull dumbbell toward hip pocket.'
    },
    {
      id: 'db_lateral_raise',
      name: 'Dumbbell Lateral Raise',
      muscle: 'Side Delts',
      pattern: 'arms',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Slight bend in elbows, raise to shoulder height, lower with control.'
    },
    {
      id: 'db_hammer_curl',
      name: 'Dumbbell Hammer / Supinated Curl',
      muscle: 'Biceps & Forearms',
      pattern: 'arms',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Controlled tempo, zero torso swing; squeeze for 1 second at the top.'
    },
    {
      id: 'db_thrusters',
      name: 'Dumbbell Squat-to-Press Thrusters',
      muscle: 'Full Body',
      pattern: 'conditioning',
      equipment: ['bowflex_db'],
      type: 'strength',
      tier: 'conditioning',
      cue: 'Use leg drive out of the squat to propel dumbbells smoothly overhead.'
    },

    // --- Weight Plates (Standalone) ---
    {
      id: 'plate_halos',
      name: 'Weight Plate Halos',
      muscle: 'Shoulders & Core',
      pattern: 'core',
      equipment: ['plates'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Circle plate slowly around head while keeping ribs stacked and hips still.'
    },
    {
      id: 'plate_russian_twist',
      name: 'Weighted Plate Russian Twists',
      muscle: 'Obliques & Core',
      pattern: 'core',
      equipment: ['plates', 'floor_mats'],
      type: 'strength',
      tier: 'core',
      cue: 'Lean back 45 degrees, rotate thoracic spine rather than just swinging arms.'
    },

    // --- iFit Treadmill ---
    {
      id: 'treadmill_incline_walk',
      name: 'iFit Incline Power Walk (8-12% Grade)',
      muscle: 'Cardio & Lower Body',
      pattern: 'cardio',
      equipment: ['treadmill'],
      type: 'cardio',
      tier: 'cardio',
      cue: '3.0-3.5 mph at 8-12% incline without holding rails; great Zone 2 fat burn.'
    },
    {
      id: 'treadmill_hiit_sprints',
      name: 'iFit Treadmill HIIT Intervals',
      muscle: 'VO2 Max & Conditioning',
      pattern: 'cardio',
      equipment: ['treadmill'],
      type: 'cardio',
      tier: 'conditioning',
      cue: 'Alternate 30-45s hard run/fast incline with 60-90s easy walk recovery.'
    },
    {
      id: 'treadmill_steady_run',
      name: 'iFit Steady-State Tempo Run / Jog',
      muscle: 'Aerobic Endurance',
      pattern: 'cardio',
      equipment: ['treadmill'],
      type: 'cardio',
      tier: 'cardio',
      cue: 'Maintain conversational-to-moderate Zone 2-3 pace; steady cadence.'
    },

    // --- Everlast Core Freestanding Punching Bag ---
    {
      id: 'heavy_bag_rounds',
      name: 'Everlast Heavy Bag Boxing Rounds',
      muscle: 'Full Body Conditioning',
      pattern: 'conditioning',
      equipment: ['punching_bag'],
      type: 'timed',
      tier: 'conditioning',
      cue: '3-min rounds, 60s rest: mix jab-cross, hooks, uppercuts, and active footwork.'
    },
    {
      id: 'heavy_bag_hiit_burnout',
      name: 'Heavy Bag Power Finisher (30s On / 30s Off)',
      muscle: 'Shoulders, Core & Cardio',
      pattern: 'conditioning',
      equipment: ['punching_bag'],
      type: 'timed',
      tier: 'conditioning',
      cue: 'High-tempo straight punches & hooks for 30s, light bounce/guard for 30s.'
    },
    {
      id: 'heavy_bag_kickboxing',
      name: 'Heavy Bag Kickboxing Combos',
      muscle: 'Legs, Core & Cardio',
      pattern: 'conditioning',
      equipment: ['punching_bag'],
      type: 'timed',
      tier: 'conditioning',
      cue: 'Jab-cross-low/mid roundhouse kick or front push kicks; pivot support foot.'
    },

    // --- Resistance Bands ---
    {
      id: 'band_pull_aparts',
      name: 'Resistance Band Pull-Aparts',
      muscle: 'Upper Back & Posture',
      pattern: 'upper_pull',
      equipment: ['bands'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Arms straight at chest height; pull band apart squeezing mid-back.'
    },
    {
      id: 'band_pallof_press',
      name: 'Banded Pallof Press (Anti-Rotation)',
      muscle: 'Deep Core',
      pattern: 'core',
      equipment: ['bands'],
      type: 'strength',
      tier: 'core',
      cue: 'Anchor band to power rack upright; press straight out and resist twisting.'
    },
    {
      id: 'band_glute_bridge',
      name: 'Banded Glute Bridges',
      muscle: 'Glutes',
      pattern: 'lower_hinge',
      equipment: ['bands', 'floor_mats'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Band above knees; press knees outward as you squeeze glutes at top.'
    },

    // --- Ankle Weights ---
    {
      id: 'ankle_leg_raises',
      name: 'Ankle-Weighted Lying Leg Raises',
      muscle: 'Lower Abs & Hip Flexors',
      pattern: 'core',
      equipment: ['ankle_weights', 'floor_mats'],
      type: 'strength',
      tier: 'core',
      cue: 'Keep lower back pressed into the mat; lower legs slowly without swinging.'
    },
    {
      id: 'ankle_donkey_kicks',
      name: 'Ankle-Weighted Glute Kickbacks & Fire Hydrants',
      muscle: 'Glutes & Hips',
      pattern: 'lower_hinge',
      equipment: ['ankle_weights', 'floor_mats'],
      type: 'strength',
      tier: 'accessory',
      cue: 'Brace core on all fours; squeeze glute at peak without arching lower back.'
    },
    {
      id: 'ankle_flutter_kicks',
      name: 'Ankle-Weighted Flutter Kicks',
      muscle: 'Core Endurance',
      pattern: 'core',
      equipment: ['ankle_weights', 'floor_mats'],
      type: 'timed',
      tier: 'core',
      cue: 'Small, crisp kicks 6 inches off the mat; steady breathing throughout.'
    },

    // --- Floor Mats / Bodyweight ---
    {
      id: 'mat_pushups',
      name: 'Tempo Push-Ups (or Incline on Rack)',
      muscle: 'Chest, Shoulders & Core',
      pattern: 'upper_push',
      equipment: ['floor_mats'],
      type: 'strength',
      tier: 'secondary',
      cue: 'Straight line head to heels; 2-second lower, crisp press up.'
    },
    {
      id: 'mat_plank_deadbug',
      name: 'Forearm Plank & Dead Bug Superset',
      muscle: 'Core Stability',
      pattern: 'core',
      equipment: ['floor_mats'],
      type: 'timed',
      tier: 'core',
      cue: 'Posterior pelvic tilt; exhale hard as opposite arm/leg extend.'
    },
    {
      id: 'mat_mountain_climbers',
      name: 'Mountain Climbers / Burpee Conditioning',
      muscle: 'Full Body Cardio',
      pattern: 'conditioning',
      equipment: ['floor_mats'],
      type: 'timed',
      tier: 'conditioning',
      cue: 'Keep shoulders over wrists and hips level; brisk athletic pace.'
    }
  ];

  const GOALS = {
    weight_loss: {
      id: 'weight_loss',
      label: 'Weight Loss & Fat Burn',
      shortLabel: 'Weight Loss',
      repScheme: '3 sets × 10–14 reps',
      rest: '45–60s',
      cardioFocus: 'High (iFit Incline/HIIT + Heavy Bag)',
      description: 'Preserves lean muscle with compound resistance training while maximizing calorie burn via treadmill & boxing intervals.'
    },
    bulk_up: {
      id: 'bulk_up',
      label: 'Bulk Up / Build Muscle',
      shortLabel: 'Bulk Up',
      repScheme: '4 sets × 8–12 reps',
      rest: '75–120s',
      cardioFocus: 'Low–Moderate (Heart Health & Recovery)',
      description: 'Hypertrophy-focused progressive overload on the power rack, lat pulldown, and Bowflex dumbbells for maximum muscle growth.'
    },
    strength: {
      id: 'strength',
      label: 'Build Raw Strength',
      shortLabel: 'Strength',
      repScheme: '4–5 sets × 4–6 reps',
      rest: '2–3 min',
      cardioFocus: 'Light Conditioning',
      description: 'Heavy compound barbell & rack work paired with targeted accessory strength and core stability.'
    },
    endurance: {
      id: 'endurance',
      label: 'Build Endurance & Stamina',
      shortLabel: 'Endurance',
      repScheme: '3 sets × 14–18 reps',
      rest: '30–45s',
      cardioFocus: 'Primary (Treadmill + Boxing Rounds)',
      description: 'Boosts aerobic capacity and muscular stamina using treadmill runs, heavy bag rounds, and circuit-style resistance work.'
    },
    recomp: {
      id: 'recomp',
      label: 'Body Recomposition',
      shortLabel: 'Recomposition',
      repScheme: '3–4 sets × 8–12 reps',
      rest: '60–90s',
      cardioFocus: 'Balanced (Zone 2 + Bag Finishers)',
      description: 'Simultaneously builds lean muscle and trims body fat with balanced strength sessions and strategic conditioning.'
    }
  };

  // --- Date & Math Helpers ---
  function localISO(date = new Date()) {
    const tzOffset = date.getTimezoneOffset() * 60000;
    return new Date(date - tzOffset).toISOString().slice(0, 10);
  }

  function daysAgoISO(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return localISO(d);
  }

  function getInitials(name) {
    const cleaned = (name || 'U').trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return cleaned.slice(0, 2).toUpperCase();
  }

  function calcBMI(weightLbs, heightInches) {
    if (!weightLbs || !heightInches || heightInches <= 0) return null;
    const bmi = (weightLbs / (heightInches * heightInches)) * 703;
    return Math.round(bmi * 10) / 10;
  }

  function getBMICategory(bmi) {
    if (bmi == null || isNaN(bmi)) return { label: '—', tone: 'neutral' };
    if (bmi < 18.5) return { label: 'Underweight', tone: 'info' };
    if (bmi < 25) return { label: 'Healthy', tone: 'good' };
    if (bmi < 30) return { label: 'Overweight', tone: 'warn' };
    return { label: 'Obese', tone: 'danger' };
  }

  function getBPCategory(sys, dia) {
    if (!sys || !dia) return { label: 'Not Logged', tone: 'neutral' };
    if (sys >= 140 || dia >= 90) return { label: 'High (Stage 2)', tone: 'danger' };
    if ((sys >= 130 && sys <= 139) || (dia >= 80 && dia <= 89)) return { label: 'High (Stage 1)', tone: 'warn' };
    if (sys >= 120 && sys <= 129 && dia < 80) return { label: 'Elevated', tone: 'info' };
    if (sys < 90 || dia < 60) return { label: 'Low', tone: 'info' };
    return { label: 'Normal', tone: 'good' };
  }

  function lbsToKg(lbs) {
    return Math.round(lbs * 0.45359237 * 10) / 10;
  }

  function kgToLbs(kg) {
    return Math.round((kg / 0.45359237) * 10) / 10;
  }

  function formatWeight(lbs, unit = 'lbs') {
    if (lbs == null || isNaN(lbs)) return '—';
    const val = unit === 'kg' ? lbsToKg(lbs) : Math.round(lbs * 10) / 10;
    return `${val} ${unit}`;
  }

  function analyzeGoalPace(currentLbs, goalLbs, weeks) {
    if (!currentLbs || !goalLbs || !weeks || weeks <= 0) {
      return {
        diffLbs: 0,
        perWeek: 0,
        direction: 'maintain',
        status: 'neutral',
        message: 'Set your current weight, goal weight, and timeframe to calculate a weekly target.'
      };
    }
    const diffLbs = Math.round((goalLbs - currentLbs) * 10) / 10;
    const perWeek = Math.round((diffLbs / weeks) * 100) / 100;
    const absPerWeek = Math.abs(perWeek);

    if (Math.abs(diffLbs) < 0.5) {
      return {
        diffLbs: 0,
        perWeek: 0,
        direction: 'maintain',
        status: 'good',
        message: 'Maintenance & recomposition target — focus on strength progression and conditioning.'
      };
    }

    if (diffLbs < 0) {
      if (absPerWeek <= 1.5) {
        return {
          diffLbs,
          perWeek,
          direction: 'lose',
          status: 'good',
          message: `Sustainable fat-loss pace (~${absPerWeek.toFixed(1)} lbs/wk). Ideal for preserving muscle mass.`
        };
      } else if (absPerWeek <= 2.2) {
        return {
          diffLbs,
          perWeek,
          direction: 'lose',
          status: 'warn',
          message: `Ambitious cut (~${absPerWeek.toFixed(1)} lbs/wk). Prioritize high protein, strength work, and steady incline cardio.`
        };
      } else {
        return {
          diffLbs,
          perWeek,
          direction: 'lose',
          status: 'danger',
          message: `Very aggressive pace (~${absPerWeek.toFixed(1)} lbs/wk). Consider extending your timeframe for safer, lasting results.`
        };
      }
    } else {
      if (absPerWeek <= 0.75) {
        return {
          diffLbs,
          perWeek,
          direction: 'gain',
          status: 'good',
          message: `Lean bulk pace (+${absPerWeek.toFixed(2)} lbs/wk). Maximizes muscle gain while minimizing excess fat.`
        };
      } else if (absPerWeek <= 1.25) {
        return {
          diffLbs,
          perWeek,
          direction: 'gain',
          status: 'warn',
          message: `Solid bulk pace (+${absPerWeek.toFixed(2)} lbs/wk). Great for hardgainers pushing progressive overload.`
        };
      } else {
        return {
          diffLbs,
          perWeek,
          direction: 'gain',
          status: 'danger',
          message: `Rapid gain target (+${absPerWeek.toFixed(2)} lbs/wk). Expect some extra fat gain alongside muscle; consider a longer timeline.`
        };
      }
    }
  }

  function getHeartRateZones(age = 35, rhr = null) {
    const validAge = Math.max(15, Math.min(95, Number(age) || 35));
    const maxHr = 220 - validAge;
    const calc = (lowPct, highPct) => {
      if (rhr && rhr >= 35 && rhr <= 110) {
        // Karvonen Heart Rate Reserve method (more accurate when RHR is known)
        const hrr = maxHr - rhr;
        return [Math.round(rhr + hrr * lowPct), Math.round(rhr + hrr * highPct)];
      }
      return [Math.round(maxHr * lowPct), Math.round(maxHr * highPct)];
    };
    return {
      maxHr,
      method: rhr ? 'Karvonen (HRR)' : 'Standard Max HR',
      zones: [
        { zone: 1, name: 'Recovery', color: '#94a3b8', range: calc(0.50, 0.60), use: 'Warm-up & easy walks' },
        { zone: 2, name: 'Fat Burn', color: '#0ea5e9', range: calc(0.60, 0.70), use: 'iFit incline Zone 2 cardio' },
        { zone: 3, name: 'Aerobic', color: '#22c55e', range: calc(0.70, 0.80), use: 'Steady treadmill run & bag rounds' },
        { zone: 4, name: 'Threshold', color: '#f59e0b', range: calc(0.80, 0.90), use: 'Heavy bag HIIT & sprint intervals' },
        { zone: 5, name: 'Peak', color: '#fa114f', range: calc(0.90, 1.00), use: 'Max effort bursts' }
      ]
    };
  }

  function getZoneForBpm(bpm, age = 35, rhr = null) {
    if (!bpm) return null;
    const { zones } = getHeartRateZones(age, rhr);
    for (let i = zones.length - 1; i >= 0; i--) {
      if (bpm >= zones[i].range[0]) return zones[i];
    }
    return zones[0];
  }

  // --- User Factory ---
  function createUser(overrides = {}, ownedEquipment = null) {
    const owned = ownedEquipment || EQUIPMENT_LIST.filter((e) => e.defaultOwned).map((e) => e.id);
    const id = overrides.id || `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const color = overrides.color || AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const profile = {
      name: overrides.name || 'You',
      color,
      unit: 'lbs',
      age: 35,
      heightFeet: 5,
      heightInches: 10,
      currentWeight: null,
      startWeight: null,
      goalWeight: null,
      timeframeWeeks: 12,
      goal: 'weight_loss',
      daysPerWeek: 4,
      sessionMinutes: 45,
      experience: 'intermediate',
      dailyStepGoal: 10000,
      shareWeightPublicly: true,
      ...(overrides.profile || {})
    };
    if (overrides.name) profile.name = overrides.name;
    if (overrides.color) profile.color = overrides.color;

    return {
      id,
      profile,
      stats: Array.isArray(overrides.stats) ? overrides.stats : [],
      workouts: Array.isArray(overrides.workouts) ? overrides.workouts : [],
      program: overrides.program || generateProgram(profile, owned)
    };
  }

  function extractEntryTimestamp(entry) {
    if (entry?.updatedAt) return Number(entry.updatedAt) || 0;
    const m = String(entry?.id || '').match(/(\d{10,13})/);
    return m ? Number(m[1]) : 0;
  }

  function isManualStepEntry(entry) {
    if (!entry) return false;
    if (entry.manualStepsOverride) return true;
    const src = String(entry.source || '').toLowerCase();
    return src === 'manual' || src === '';
  }

  // Single source of truth for daily steps across Home, Rings, Compete, and Charts:
  // Manual entries always override auto-synced data for that calendar date.
  function getStepsByDate(stats = []) {
    const grouped = {};
    (stats || []).forEach((s) => {
      if (s && s.date && s.steps != null && !isNaN(s.steps)) {
        if (!grouped[s.date]) grouped[s.date] = [];
        grouped[s.date].push(s);
      }
    });

    const result = {};
    Object.keys(grouped).forEach((date) => {
      const list = grouped[date];
      const manuals = list.filter(isManualStepEntry);
      if (manuals.length > 0) {
        manuals.sort((a, b) => extractEntryTimestamp(b) - extractEntryTimestamp(a));
        result[date] = Number(manuals[0].steps) || 0;
      } else {
        list.sort((a, b) => extractEntryTimestamp(b) - extractEntryTimestamp(a));
        result[date] = Number(list[0].steps) || 0;
      }
    });
    return result;
  }

  // --- Competition & Leaderboard Metrics ---
  function computeUserMetrics(user, windowDays = 7) {
    const today = localISO();
    const cutoff = windowDays ? daysAgoISO(windowDays - 1) : '0000-00-00';

    const stats = user.stats || [];
    const workouts = user.workouts || [];

    const recentWorkouts = workouts.filter((w) => w.date >= cutoff);
    const workoutsCount = recentWorkouts.length;
    const totalMinutes = recentWorkouts.reduce((sum, w) => sum + (Number(w.durationMinutes) || 0), 0);

    // Unified daily steps map (manual overrides synced, consistent everywhere)
    const allStepsByDate = getStepsByDate(stats);
    const todaySteps = allStepsByDate[today] || 0;

    const windowStepDates = Object.keys(allStepsByDate).filter((d) => d >= cutoff);
    const stepDays = windowStepDates.map((d) => allStepsByDate[d]);
    const totalSteps = stepDays.reduce((a, b) => a + b, 0);
    const avgDailySteps = stepDays.length > 0 ? Math.round(totalSteps / stepDays.length) : 0;

    // Active Streak (consecutive days up to today or yesterday with either a workout or >= 50% step goal)
    const activeDates = new Set();
    workouts.forEach((w) => {
      if (w.date) activeDates.add(w.date);
    });
    const stepThreshold = Math.round((user.profile?.dailyStepGoal || 10000) * 0.5);
    stats.forEach((s) => {
      if (s.date && Number(s.steps) >= stepThreshold) activeDates.add(s.date);
    });

    let streak = 0;
    let checkOffset = activeDates.has(today) ? 0 : 1;
    while (checkOffset < 365 && activeDates.has(daysAgoISO(checkOffset))) {
      streak += 1;
      checkOffset += 1;
    }

    // Weight & Goal Progress %
    const latestWeightEntry = [...stats]
      .filter((s) => s.weight != null && !isNaN(s.weight))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const currentWeight = latestWeightEntry ? latestWeightEntry.weight : user.profile?.currentWeight;
    const startWeight = user.profile?.startWeight || currentWeight;
    const goalWeight = user.profile?.goalWeight;
    let goalPct = 0;
    if (startWeight && goalWeight && currentWeight && startWeight !== goalWeight) {
      goalPct = Math.max(0, Math.min(100, Math.round(((currentWeight - startWeight) / (goalWeight - startWeight)) * 100)));
    }

    // Latest BP & RHR
    const latestBP = [...stats]
      .filter((s) => s.systolic && s.diastolic)
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    const latestRhr = [...stats]
      .filter((s) => s.rhr != null && !isNaN(s.rhr))
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null;

    // Activity Rings (7-day workouts, 7-day minutes, today's steps)
    const wkCutoff = daysAgoISO(6);
    const wk7Workouts = workouts.filter((w) => w.date >= wkCutoff);
    const wk7Minutes = wk7Workouts.reduce((sum, w) => sum + (Number(w.durationMinutes) || 0), 0);
    const targetSessions = Number(user.profile?.daysPerWeek) || 4;
    const targetMinutes = targetSessions * (Number(user.profile?.sessionMinutes) || 45);
    const stepGoal = Number(user.profile?.dailyStepGoal) || 10000;

    return {
      workoutsCount,
      totalMinutes,
      todaySteps,
      totalSteps,
      avgDailySteps,
      streak,
      currentWeight,
      goalWeight,
      goalPct,
      latestBP,
      latestRhr: latestRhr ? latestRhr.rhr : null,
      rings: {
        workouts: { value: wk7Workouts.length, target: targetSessions, pct: Math.min(140, Math.round((wk7Workouts.length / targetSessions) * 100)) },
        minutes: { value: wk7Minutes, target: targetMinutes, pct: Math.min(140, Math.round((wk7Minutes / targetMinutes) * 100)) },
        steps: { value: todaySteps, target: stepGoal, pct: Math.min(140, Math.round((todaySteps / stepGoal) * 100)) }
      }
    };
  }

  // --- Smart Program Generator ---
  function hasEquipment(exercise, ownedIds) {
    return exercise.equipment.every((eq) => ownedIds.includes(eq));
  }

  function pickExercises(available, filterFn, count, usedIds = new Set()) {
    const matches = available.filter((ex) => filterFn(ex) && !usedIds.has(ex.id));
    const chosen = [];
    for (const ex of matches) {
      if (chosen.length >= count) break;
      chosen.push(ex);
      usedIds.add(ex.id);
    }
    return chosen;
  }

  function buildPrescription(exercise, goalId, experience, durationMin) {
    const expMod = experience === 'beginner' ? -1 : experience === 'advanced' ? 1 : 0;
    const isShort = durationMin <= 35;

    if (exercise.type === 'cardio') {
      let mins = 20;
      if (goalId === 'endurance') mins = isShort ? 22 : 35;
      else if (goalId === 'weight_loss') mins = isShort ? 15 : 25;
      else if (goalId === 'bulk_up' || goalId === 'strength') mins = 12;
      else mins = 20;

      if (exercise.id === 'treadmill_hiit_sprints') {
        return {
          sets: 1,
          reps: `${Math.max(12, Math.round(mins * 0.75))} min intervals`,
          rest: '60s walk / 30s push',
          targetMinutes: Math.max(12, Math.round(mins * 0.75))
        };
      }
      return {
        sets: 1,
        reps: `${mins} min steady`,
        rest: 'Continuous',
        targetMinutes: mins
      };
    }

    if (exercise.type === 'timed') {
      if (exercise.pattern === 'conditioning') {
        const rounds = goalId === 'endurance' ? 6 : goalId === 'weight_loss' ? 5 : 3;
        return {
          sets: Math.max(2, rounds + (isShort ? -1 : 0)),
          reps: exercise.id === 'heavy_bag_rounds' ? '3 min round' : '45 sec work',
          rest: exercise.id === 'heavy_bag_rounds' ? '60s' : '30s'
        };
      }
      return {
        sets: Math.max(2, 3 + (isShort ? -1 : 0)),
        reps: '40–45 sec',
        rest: '30s'
      };
    }

    let sets = 3;
    let reps = '10–12';
    let rest = '60s';

    if (goalId === 'strength') {
      sets = exercise.tier === 'primary' ? Math.max(3, 4 + expMod) : 3;
      reps = exercise.tier === 'primary' ? '4–6' : '8–10';
      rest = exercise.tier === 'primary' ? '2–3 min' : '90s';
    } else if (goalId === 'bulk_up') {
      sets = exercise.tier === 'primary' ? Math.max(3, 4 + (expMod > 0 ? 1 : 0)) : 3;
      reps = exercise.tier === 'primary' ? '8–10' : '10–15';
      rest = exercise.tier === 'primary' ? '90–120s' : '60–75s';
    } else if (goalId === 'weight_loss') {
      sets = isShort ? 3 : 3 + (expMod > 0 ? 1 : 0);
      reps = '10–14';
      rest = '45–60s';
    } else if (goalId === 'endurance') {
      sets = 3;
      reps = '14–18';
      rest = '30–45s';
    } else {
      sets = exercise.tier === 'primary' ? 4 : 3;
      reps = '8–12';
      rest = '60–90s';
    }

    if (isShort && sets > 3) sets = 3;
    return { sets, reps, rest };
  }

  function getAllEquipment(customEquipment = []) {
    const map = new Map();
    EQUIPMENT_LIST.forEach((e) => map.set(e.id, e));
    (customEquipment || []).forEach((e) => {
      if (e && e.id) map.set(e.id, { ...e, isCustom: true });
    });
    return Array.from(map.values());
  }

  function getAllExercises(customExercises = []) {
    const map = new Map();
    EXERCISE_LIBRARY.forEach((e) => map.set(e.id, e));
    (customExercises || []).forEach((e) => {
      if (e && e.id) map.set(e.id, { ...e, isCustom: true });
    });
    return Array.from(map.values());
  }

  function generateProgram(profile, ownedEquipmentIds, customExercises = []) {
    const owned = ownedEquipmentIds && ownedEquipmentIds.length > 0
      ? ownedEquipmentIds
      : EQUIPMENT_LIST.map((e) => e.id);

    const fullLibrary = getAllExercises(customExercises);
    // Prioritize custom/newly bought equipment exercises slightly so newly purchased gear actually shows up in the plan!
    const available = fullLibrary
      .filter((ex) => hasEquipment(ex, owned))
      .sort((a, b) => (b.isCustom ? 1 : 0) - (a.isCustom ? 1 : 0));
    const goalId = profile.goal || 'weight_loss';
    const daysPerWeek = Math.min(6, Math.max(3, Number(profile.daysPerWeek) || 4));
    const experience = profile.experience || 'intermediate';
    const duration = Number(profile.sessionMinutes) || 45;
    const goalInfo = GOALS[goalId] || GOALS.weight_loss;

    const warmupParts = [];
    if (owned.includes('treadmill')) warmupParts.push('5 min easy walk on iFit Treadmill');
    if (owned.includes('bands')) warmupParts.push('2×15 resistance band pull-aparts & shoulder circles');
    if (owned.includes('floor_mats')) warmupParts.push('Dynamic hip openers & cat-cow on floor mat');
    if (warmupParts.length === 0) warmupParts.push('5 min dynamic joint mobility & light bodyweight squats');

    const cooldownParts = [];
    if (owned.includes('floor_mats')) cooldownParts.push('5 min static stretching (hamstrings, hip flexors, chest, lats) on floor mat');
    if (owned.includes('treadmill')) cooldownParts.push('3 min slow cooldown walk');
    if (cooldownParts.length === 0) cooldownParts.push('5 min deep breathing & full-body stretch');

    const warmup = warmupParts.join(' • ');
    const cooldown = cooldownParts.join(' • ');

    let templates = [];
    if (daysPerWeek === 3) {
      if (goalId === 'endurance') {
        templates = [
          { day: 'Day 1', title: 'Full Body Strength + Heavy Bag', focus: 'full_bag', estMin: duration },
          { day: 'Day 2', title: 'Treadmill Endurance & Core Circuit', focus: 'cardio_core', estMin: duration },
          { day: 'Day 3', title: 'Full Body Circuit + Boxing Finish', focus: 'full_cond', estMin: duration }
        ];
      } else {
        templates = [
          { day: 'Day 1', title: 'Full Body A — Squat & Push Emphasis', focus: 'full_a', estMin: duration },
          { day: 'Day 2', title: 'Full Body B — Hinge, Pull & Conditioning', focus: 'full_b', estMin: duration },
          { day: 'Day 3', title: 'Full Body C — Hypertrophy & Core', focus: 'full_c', estMin: duration }
        ];
      }
    } else if (daysPerWeek === 4) {
      if (goalId === 'weight_loss' || goalId === 'endurance') {
        templates = [
          { day: 'Day 1', title: 'Upper Body Strength + Heavy Bag Finisher', focus: 'upper_bag', estMin: duration },
          { day: 'Day 2', title: 'Lower Body Power + Incline Treadmill', focus: 'lower_tread', estMin: duration },
          { day: 'Day 3', title: 'Boxing Conditioning, Treadmill HIIT & Core', focus: 'cardio_core', estMin: duration },
          { day: 'Day 4', title: 'Full Body Metabolic Strength & Glutes', focus: 'full_cond', estMin: duration }
        ];
      } else {
        templates = [
          { day: 'Day 1', title: 'Upper Body A — Power Rack & Lat Pulldown', focus: 'upper_a', estMin: duration },
          { day: 'Day 2', title: 'Lower Body A — Squat & Core', focus: 'lower_a', estMin: duration },
          { day: 'Day 3', title: 'Upper Body B — Bowflex Hypertrophy & Arms', focus: 'upper_b', estMin: duration },
          { day: 'Day 4', title: 'Lower Body B — Posterior Chain & Conditioning', focus: 'lower_b', estMin: duration }
        ];
      }
    } else if (daysPerWeek === 5) {
      templates = [
        { day: 'Day 1', title: 'Upper Push — Chest, Shoulders & Triceps', focus: 'push', estMin: duration },
        { day: 'Day 2', title: 'Lower Body — Squat & Quad Focus', focus: 'lower_a', estMin: duration },
        { day: 'Day 3', title: 'Heavy Bag Boxing, Treadmill & Core', focus: 'cardio_core', estMin: duration },
        { day: 'Day 4', title: 'Upper Pull — Back, Rear Delts & Biceps', focus: 'pull', estMin: duration },
        { day: 'Day 5', title: 'Posterior Chain, Glutes & Conditioning', focus: 'lower_b', estMin: duration }
      ];
    } else {
      templates = [
        { day: 'Day 1', title: 'Upper Push — Rack & Bowflex', focus: 'push', estMin: duration },
        { day: 'Day 2', title: 'Upper Pull — Lat Machine & Rows', focus: 'pull', estMin: duration },
        { day: 'Day 3', title: 'Lower Body — Squat & Ankle-Weighted Core', focus: 'lower_a', estMin: duration },
        { day: 'Day 4', title: 'Everlast Heavy Bag & iFit Conditioning', focus: 'cardio_core', estMin: duration },
        { day: 'Day 5', title: 'Upper Hypertrophy & Arms', focus: 'upper_b', estMin: duration },
        { day: 'Day 6', title: 'Lower Hinge, Glutes & Active Cardio', focus: 'lower_b', estMin: duration }
      ];
    }

    const days = templates.map((tpl, idx) => {
      const used = new Set();
      let selected = [];
      const addBy = (fn, n) => {
        selected = selected.concat(pickExercises(available, fn, n, used));
      };

      switch (tpl.focus) {
        case 'full_a':
          addBy((e) => e.pattern === 'lower_push', 1);
          addBy((e) => e.pattern === 'upper_push', 2);
          addBy((e) => e.pattern === 'upper_pull', 1);
          addBy((e) => e.pattern === 'core', 1);
          if (goalId === 'weight_loss' || goalId === 'recomp') addBy((e) => e.pattern === 'conditioning' || e.pattern === 'cardio', 1);
          break;
        case 'full_b':
          addBy((e) => e.pattern === 'lower_hinge', 1);
          addBy((e) => e.pattern === 'upper_pull', 2);
          addBy((e) => e.pattern === 'upper_push', 1);
          addBy((e) => e.pattern === 'conditioning', 1);
          addBy((e) => e.pattern === 'core', 1);
          break;
        case 'full_c':
          addBy((e) => e.pattern === 'lower_push' && e.equipment.includes('bowflex_db'), 1);
          addBy((e) => e.pattern === 'lower_hinge', 1);
          addBy((e) => e.pattern === 'upper_push', 1);
          addBy((e) => e.pattern === 'upper_pull', 1);
          addBy((e) => e.pattern === 'arms', 1);
          addBy((e) => e.pattern === 'cardio' || e.pattern === 'core', 1);
          break;
        case 'full_bag':
          addBy((e) => e.pattern === 'lower_push', 1);
          addBy((e) => e.pattern === 'upper_push', 1);
          addBy((e) => e.pattern === 'upper_pull', 1);
          addBy((e) => e.equipment.includes('punching_bag'), 1);
          addBy((e) => e.pattern === 'core', 1);
          break;
        case 'full_cond':
          addBy((e) => e.pattern === 'lower_push', 1);
          addBy((e) => e.pattern === 'lower_hinge', 1);
          addBy((e) => e.pattern === 'upper_push', 1);
          addBy((e) => e.pattern === 'upper_pull', 1);
          addBy((e) => e.pattern === 'conditioning', 1);
          addBy((e) => e.pattern === 'core', 1);
          break;
        case 'upper_a':
          addBy((e) => e.pattern === 'upper_push' && e.tier === 'primary', 2);
          addBy((e) => e.pattern === 'upper_pull' && e.tier === 'primary', 2);
          addBy((e) => e.pattern === 'arms', 1);
          addBy((e) => e.pattern === 'core', 1);
          break;
        case 'upper_b':
          addBy((e) => e.pattern === 'upper_push' && e.equipment.includes('bowflex_db'), 2);
          addBy((e) => e.pattern === 'upper_pull' && (e.equipment.includes('lat_pulldown') || e.equipment.includes('bowflex_db')), 2);
          addBy((e) => e.pattern === 'arms', 2);
          break;
        case 'upper_bag':
          addBy((e) => e.pattern === 'upper_push', 2);
          addBy((e) => e.pattern === 'upper_pull', 2);
          addBy((e) => e.pattern === 'arms', 1);
          addBy((e) => e.equipment.includes('punching_bag') || e.pattern === 'conditioning', 1);
          break;
        case 'lower_a':
          addBy((e) => e.pattern === 'lower_push', 2);
          addBy((e) => e.pattern === 'lower_hinge', 1);
          addBy((e) => e.equipment.includes('ankle_weights') || e.pattern === 'core', 2);
          if (goalId === 'weight_loss') addBy((e) => e.pattern === 'cardio', 1);
          break;
        case 'lower_b':
          addBy((e) => e.pattern === 'lower_hinge', 2);
          addBy((e) => e.pattern === 'lower_push', 1);
          addBy((e) => e.equipment.includes('ankle_weights'), 1);
          addBy((e) => e.pattern === 'core', 1);
          addBy((e) => e.pattern === 'cardio' || e.pattern === 'conditioning', 1);
          break;
        case 'lower_tread':
          addBy((e) => e.pattern === 'lower_push', 2);
          addBy((e) => e.pattern === 'lower_hinge', 1);
          addBy((e) => e.equipment.includes('ankle_weights') || e.pattern === 'core', 1);
          addBy((e) => e.equipment.includes('treadmill') || e.pattern === 'cardio', 1);
          break;
        case 'push':
          addBy((e) => e.pattern === 'upper_push', 3);
          addBy((e) => e.id === 'db_lateral_raise' || e.id === 'cable_tricep_pushdown', 2);
          addBy((e) => e.pattern === 'core', 1);
          break;
        case 'pull':
          addBy((e) => e.pattern === 'upper_pull', 3);
          addBy((e) => e.id === 'cable_face_pull' || e.id === 'band_pull_aparts', 1);
          addBy((e) => e.id === 'cable_bicep_curl' || e.id === 'db_hammer_curl', 1);
          addBy((e) => e.pattern === 'core', 1);
          break;
        case 'cardio_core':
          addBy((e) => e.equipment.includes('treadmill'), 1);
          addBy((e) => e.equipment.includes('punching_bag'), 1);
          addBy((e) => e.equipment.includes('ankle_weights'), 1);
          addBy((e) => e.pattern === 'core', 2);
          break;
      }

      if (selected.length < 4) {
        addBy(() => true, 4 - selected.length);
      }

      const items = selected.map((ex) => ({
        exerciseId: ex.id,
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type,
        equipment: ex.equipment,
        cue: ex.cue,
        ...buildPrescription(ex, goalId, experience, duration)
      }));

      return {
        id: `day_${idx + 1}`,
        dayLabel: tpl.day,
        title: tpl.title,
        estMinutes: tpl.estMin,
        warmup,
        cooldown,
        exercises: items
      };
    });

    const pace = analyzeGoalPace(profile.currentWeight, profile.goalWeight, profile.timeframeWeeks);
    return {
      generatedAt: new Date().toISOString(),
      goalId,
      goalLabel: goalInfo.label,
      summary: goalInfo.description,
      repScheme: goalInfo.repScheme,
      cardioFocus: goalInfo.cardioFocus,
      daysPerWeek,
      sessionMinutes: duration,
      experience,
      paceSummary: pace.message,
      days
    };
  }

  // --- Multi-User Sample Demo Data (3 Competitors for Instant Leaderboard Preview) ---
  function createMultiUserDemo() {
    const owned = EQUIPMENT_LIST.map((e) => e.id);

    const user1 = createUser(
      {
        id: 'usr_demo_1',
        name: 'Alex (You)',
        color: '#fc4c02',
        profile: {
          unit: 'lbs',
          heightFeet: 5,
          heightInches: 11,
          currentWeight: 207.8,
          startWeight: 214.0,
          goalWeight: 190.0,
          timeframeWeeks: 14,
          goal: 'weight_loss',
          daysPerWeek: 4,
          sessionMinutes: 45,
          experience: 'intermediate',
          dailyStepGoal: 10000
        },
        stats: [
          { id: 'st_1', date: daysAgoISO(21), weight: 214.0, systolic: 132, diastolic: 85, bmi: 29.9, bmiManual: false, rhr: 74, steps: 6420, bodyFat: 25.5, waist: 39.5, sleep: 6.5, water: 64, energy: 3, notes: 'Baseline check-in.' },
          { id: 'st_2', date: daysAgoISO(14), weight: 211.6, systolic: 128, diastolic: 82, bmi: 29.5, bmiManual: false, rhr: 71, steps: 8150, bodyFat: 24.9, waist: 39.0, sleep: 7.0, water: 76, energy: 4, notes: 'Locked into the 4-day rack + bag split.' },
          { id: 'st_3', date: daysAgoISO(5), weight: 209.4, systolic: 124, diastolic: 80, bmi: 29.2, bmiManual: false, rhr: 69, steps: 9840, bodyFat: 24.4, waist: 38.5, sleep: 7.5, water: 82, energy: 4, notes: 'Incline walks helping a lot.' },
          { id: 'st_4', date: daysAgoISO(2), weight: 208.3, systolic: 122, diastolic: 78, bmi: 29.1, bmiManual: false, rhr: 67, steps: 11240, bodyFat: 24.0, waist: 38.2, sleep: 7.5, water: 86, energy: 5, notes: 'Crushed 11k steps!' },
          { id: 'st_5', date: daysAgoISO(1), weight: 208.0, systolic: 120, diastolic: 77, bmi: 29.0, bmiManual: false, rhr: 66, steps: 10580, bodyFat: 23.9, waist: 38.1, sleep: 8.0, water: 88, energy: 5, notes: 'Resting HR dropping nicely.' },
          { id: 'st_6', date: daysAgoISO(0), weight: 207.8, systolic: 119, diastolic: 76, bmi: 29.0, bmiManual: false, rhr: 65, steps: 9420, bodyFat: 23.8, waist: 38.0, sleep: 8.0, water: 80, energy: 5, notes: 'Strong morning weigh-in.' }
        ],
        workouts: [
          {
            id: 'wk_d1',
            date: daysAgoISO(0),
            title: 'Upper Body Strength + Heavy Bag Finisher',
            durationMinutes: 52,
            rpe: 8,
            calories: 460,
            avgHr: 138,
            maxHr: 168,
            notes: '4 hard rounds on the Everlast bag to finish.',
            exercises: [
              { name: 'Barbell Rack / Floor Press', equipment: ['power_rack', 'plates'], type: 'strength', sets: [{ reps: 10, weight: 135, done: true }, { reps: 10, weight: 145, done: true }, { reps: 8, weight: 155, done: true }] },
              { name: 'Wide-Grip Lat Pulldown', equipment: ['lat_pulldown'], type: 'strength', sets: [{ reps: 12, weight: 110, done: true }, { reps: 10, weight: 120, done: true }, { reps: 10, weight: 120, done: true }] },
              { name: 'Everlast Heavy Bag Boxing Rounds', equipment: ['punching_bag'], type: 'timed', sets: [{ reps: '3 min', weight: 0, done: true }, { reps: '3 min', weight: 0, done: true }, { reps: '3 min', weight: 0, done: true }, { reps: '3 min', weight: 0, done: true }] }
            ]
          },
          {
            id: 'wk_d2',
            date: daysAgoISO(2),
            title: 'Lower Body Power + Incline Treadmill',
            durationMinutes: 48,
            rpe: 8,
            calories: 495,
            avgHr: 134,
            maxHr: 158,
            notes: '20 min at 10% incline, 3.2 mph on iFit treadmill.',
            exercises: [
              { name: 'Barbell Back Squat', equipment: ['power_rack', 'plates'], type: 'strength', sets: [{ reps: 10, weight: 155, done: true }, { reps: 10, weight: 165, done: true }, { reps: 8, weight: 175, done: true }] },
              { name: 'Dumbbell Romanian Deadlift', equipment: ['bowflex_db'], type: 'strength', sets: [{ reps: 12, weight: 45, done: true }, { reps: 12, weight: 50, done: true }] },
              { name: 'iFit Incline Power Walk (8-12% Grade)', equipment: ['treadmill'], type: 'cardio', sets: [{ reps: '20 min', weight: 10, done: true }] }
            ]
          },
          {
            id: 'wk_d3',
            date: daysAgoISO(4),
            title: 'Boxing Conditioning & Core',
            durationMinutes: 40,
            rpe: 9,
            calories: 470,
            notes: 'Sweat fest! 5 heavy bag rounds + ankle-weighted leg raises.',
            exercises: [
              { name: 'iFit Treadmill HIIT Intervals', equipment: ['treadmill'], type: 'cardio', sets: [{ reps: '15 min', weight: 6, done: true }] },
              { name: 'Everlast Heavy Bag Boxing Rounds', equipment: ['punching_bag'], type: 'timed', sets: [{ reps: '3 min', weight: 0, done: true }, { reps: '3 min', weight: 0, done: true }, { reps: '3 min', weight: 0, done: true }] }
            ]
          }
        ]
      },
      owned
    );

    const user2 = createUser(
      {
        id: 'usr_demo_2',
        name: 'Jordan',
        color: '#0ea5e9',
        profile: {
          unit: 'lbs',
          heightFeet: 5,
          heightInches: 6,
          currentWeight: 146.5,
          startWeight: 152.0,
          goalWeight: 138.0,
          timeframeWeeks: 12,
          goal: 'endurance',
          daysPerWeek: 5,
          sessionMinutes: 45,
          experience: 'intermediate',
          dailyStepGoal: 12000
        },
        stats: [
          { id: 'st_j1', date: daysAgoISO(6), weight: 148.2, systolic: 116, diastolic: 74, bmi: 23.9, rhr: 61, steps: 11850, sleep: 7.5, water: 72, energy: 4, notes: '' },
          { id: 'st_j2', date: daysAgoISO(2), weight: 147.0, systolic: 115, diastolic: 73, bmi: 23.7, rhr: 60, steps: 13400, sleep: 8.0, water: 80, energy: 5, notes: 'Long treadmill jog.' },
          { id: 'st_j3', date: daysAgoISO(1), weight: 146.8, systolic: 114, diastolic: 72, bmi: 23.7, rhr: 59, steps: 10900, sleep: 7.5, water: 75, energy: 4, notes: '' },
          { id: 'st_j4', date: daysAgoISO(0), weight: 146.5, systolic: 114, diastolic: 72, bmi: 23.6, rhr: 58, steps: 12650, sleep: 8.0, water: 84, energy: 5, notes: 'Morning 5K on the iFit!' }
        ],
        workouts: [
          { id: 'wk_j1', date: daysAgoISO(0), title: 'iFit 5K Tempo Run + Core', durationMinutes: 44, rpe: 8, calories: 420, notes: 'Felt fast today.', exercises: [{ name: 'iFit Steady-State Tempo Run / Jog', equipment: ['treadmill'], type: 'cardio', sets: [{ reps: '30 min', weight: 2, done: true }] }] },
          { id: 'wk_j2', date: daysAgoISO(1), title: 'Full Body Bowflex Circuit', durationMinutes: 38, rpe: 7, calories: 340, notes: '', exercises: [{ name: 'Bowflex Goblet Squat', equipment: ['bowflex_db'], type: 'strength', sets: [{ reps: 15, weight: 30, done: true }, { reps: 15, weight: 30, done: true }] }] },
          { id: 'wk_j3', date: daysAgoISO(3), title: 'Kickboxing Bag & Ankle-Weight Glutes', durationMinutes: 46, rpe: 8, calories: 410, notes: '', exercises: [{ name: 'Heavy Bag Kickboxing Combos', equipment: ['punching_bag'], type: 'timed', sets: [{ reps: '3 min', weight: 0, done: true }, { reps: '3 min', weight: 0, done: true }] }] },
          { id: 'wk_j4', date: daysAgoISO(5), title: 'Treadmill Hill Sprints', durationMinutes: 35, rpe: 9, calories: 390, notes: '', exercises: [{ name: 'iFit Treadmill HIIT Intervals', equipment: ['treadmill'], type: 'cardio', sets: [{ reps: '20 min', weight: 8, done: true }] }] }
        ]
      },
      owned
    );

    const user3 = createUser(
      {
        id: 'usr_demo_3',
        name: 'Taylor',
        color: '#16a34a',
        profile: {
          unit: 'lbs',
          heightFeet: 6,
          heightInches: 1,
          currentWeight: 184.0,
          startWeight: 178.0,
          goalWeight: 195.0,
          timeframeWeeks: 16,
          goal: 'bulk_up',
          daysPerWeek: 4,
          sessionMinutes: 60,
          experience: 'advanced',
          dailyStepGoal: 8000
        },
        stats: [
          { id: 'st_t1', date: daysAgoISO(5), weight: 183.2, systolic: 121, diastolic: 78, bmi: 24.2, rhr: 64, steps: 7850, sleep: 7.0, water: 96, energy: 4, notes: '' },
          { id: 'st_t2', date: daysAgoISO(1), weight: 183.8, systolic: 120, diastolic: 77, bmi: 24.3, rhr: 63, steps: 8620, sleep: 7.5, water: 100, energy: 4, notes: '' },
          { id: 'st_t3', date: daysAgoISO(0), weight: 184.0, systolic: 119, diastolic: 76, bmi: 24.3, rhr: 63, steps: 7410, sleep: 7.5, water: 92, energy: 5, notes: 'Up 6 lbs on lean bulk.' }
        ],
        workouts: [
          { id: 'wk_t1', date: daysAgoISO(1), title: 'Heavy Power Rack Upper A', durationMinutes: 64, rpe: 9, calories: 480, notes: 'Hit 205 on rack press!', exercises: [{ name: 'Barbell Rack / Floor Press', equipment: ['power_rack', 'plates'], type: 'strength', sets: [{ reps: 6, weight: 185, done: true }, { reps: 6, weight: 195, done: true }, { reps: 5, weight: 205, done: true }] }] },
          { id: 'wk_t2', date: daysAgoISO(3), title: 'Power Rack Squat & Lat Pulls', durationMinutes: 58, rpe: 8, calories: 510, notes: '', exercises: [{ name: 'Barbell Back Squat', equipment: ['power_rack', 'plates'], type: 'strength', sets: [{ reps: 8, weight: 225, done: true }, { reps: 8, weight: 225, done: true }] }] }
        ]
      },
      owned
    );

    return {
      users: [user1, user2, user3],
      activeUserId: user1.id,
      ownedEquipment: owned
    };
  }

  const ACTIVITY_TYPES = [
    { id: 'strength', label: 'Strength / Gym', emoji: '🏋️' },
    { id: 'soccer', label: 'Soccer', emoji: '⚽' },
    { id: 'running', label: 'Running', emoji: '🏃' },
    { id: 'walking', label: 'Walking', emoji: '🚶' },
    { id: 'cycling', label: 'Cycling', emoji: '🚴' },
    { id: 'boxing', label: 'Boxing / Heavy Bag', emoji: '🥊' },
    { id: 'basketball', label: 'Basketball', emoji: '🏀' },
    { id: 'swimming', label: 'Swimming', emoji: '🏊' },
    { id: 'hiking', label: 'Hiking', emoji: '🥾' },
    { id: 'hockey', label: 'Hockey', emoji: '🏒' },
    { id: 'tennis', label: 'Tennis / Pickleball', emoji: '🎾' },
    { id: 'yoga', label: 'Yoga / Mobility', emoji: '🧘' },
    { id: 'hiit', label: 'HIIT / Conditioning', emoji: '🔥' },
    { id: 'other', label: 'Other Sport / Activity', emoji: '🏅' }
  ];

  function getActivityMeta(typeId) {
    const raw = String(typeId || 'strength').toLowerCase();
    const direct = ACTIVITY_TYPES.find((a) => a.id === raw);
    if (direct) return direct;
    if (raw.includes('soccer') || raw.includes('football')) return ACTIVITY_TYPES.find((a) => a.id === 'soccer');
    if (raw.includes('run') || raw.includes('jog')) return ACTIVITY_TYPES.find((a) => a.id === 'running');
    if (raw.includes('walk')) return ACTIVITY_TYPES.find((a) => a.id === 'walking');
    if (raw.includes('cycl') || raw.includes('bik')) return ACTIVITY_TYPES.find((a) => a.id === 'cycling');
    if (raw.includes('box') || raw.includes('martial') || raw.includes('kickbox')) return ACTIVITY_TYPES.find((a) => a.id === 'boxing');
    if (raw.includes('basket')) return ACTIVITY_TYPES.find((a) => a.id === 'basketball');
    if (raw.includes('swim')) return ACTIVITY_TYPES.find((a) => a.id === 'swimming');
    if (raw.includes('hik')) return ACTIVITY_TYPES.find((a) => a.id === 'hiking');
    if (raw.includes('hockey')) return ACTIVITY_TYPES.find((a) => a.id === 'hockey');
    if (raw.includes('tennis') || raw.includes('pickle') || raw.includes('racquet')) return ACTIVITY_TYPES.find((a) => a.id === 'tennis');
    if (raw.includes('yoga') || raw.includes('pilates') || raw.includes('stretch')) return ACTIVITY_TYPES.find((a) => a.id === 'yoga');
    if (raw.includes('hiit') || raw.includes('interval') || raw.includes('cross')) return ACTIVITY_TYPES.find((a) => a.id === 'hiit');
    if (raw.includes('strength') || raw.includes('weight') || raw.includes('gym')) return ACTIVITY_TYPES.find((a) => a.id === 'strength');
    return ACTIVITY_TYPES.find((a) => a.id === 'other');
  }

  return {
    AVATAR_COLORS,
    EQUIPMENT_LIST,
    EQUIPMENT_PRESETS,
    EXERCISE_LIBRARY,
    getAllEquipment,
    getAllExercises,
    GOALS,
    ACTIVITY_TYPES,
    getActivityMeta,
    localISO,
    daysAgoISO,
    getInitials,
    calcBMI,
    getBMICategory,
    getBPCategory,
    getHeartRateZones,
    getZoneForBpm,
    lbsToKg,
    kgToLbs,
    formatWeight,
    analyzeGoalPace,
    createUser,
    getStepsByDate,
    computeUserMetrics,
    generateProgram,
    createMultiUserDemo
  };
})();
