/* ==========================================================================
   IronPulse — Samsung Health CSV, Google Fit Takeout CSV & Health Connect JSON
   Smart Multi-File Parser & Date-Merger
   ========================================================================== */

window.IronPulseHealthImport = (() => {
  // Parse a single CSV line handling quoted values
  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  // Convert epoch ms, epoch sec, YYYY-MM-DD, or "YYYY-MM-DD HH:mm:ss" -> local YYYY-MM-DD
  function normalizeDate(raw) {
    if (raw == null || raw === '') return null;
    const str = String(raw).trim();

    // Direct YYYY-MM-DD prefix
    const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];

    // Numeric epoch (Samsung Health day_time / start_time in ms)
    if (/^\d{10,13}$/.test(str)) {
      const num = Number(str);
      const ms = str.length === 10 ? num * 1000 : num;
      const d = new Date(ms);
      if (!isNaN(d.getTime())) {
        const tz = d.getTimezoneOffset() * 60000;
        return new Date(d - tz).toISOString().slice(0, 10);
      }
    }

    // Fallback JS Date parser (e.g. MM/DD/YYYY)
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const tz = d.getTimezoneOffset() * 60000;
      return new Date(d - tz).toISOString().slice(0, 10);
    }
    return null;
  }

  function findCol(headers, candidates) {
    const lower = headers.map((h) => h.toLowerCase().trim());
    for (const cand of candidates) {
      const exact = lower.indexOf(cand);
      if (exact !== -1) return exact;
    }
    for (const cand of candidates) {
      const partial = lower.findIndex((h) => h.includes(cand));
      if (partial !== -1) return partial;
    }
    return -1;
  }

  function toNum(v) {
    if (v == null || v === '') return null;
    const n = parseFloat(String(v).replace(/,/g, ''));
    return isNaN(n) ? null : n;
  }

  function kgToLbs(kg) {
    return Math.round((kg / 0.45359237) * 10) / 10;
  }

  // Ensure a daily bucket exists in map
  function bucket(map, date, source) {
    if (!map[date]) {
      map[date] = {
        date,
        source,
        steps: null,
        hrReadings: [],
        rhrCandidates: [],
        maxHrCandidates: [],
        weightLbs: null,
        bodyFat: null,
        systolic: null,
        diastolic: null,
        sleepHours: null
      };
    }
    return map[date];
  }

  function parseCsvText(text, filename, dailyMap, summary) {
    const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);
    if (rawLines.length < 2) return;

    const fname = (filename || '').toLowerCase();
    const isSamsung =
      fname.includes('samsung') ||
      fname.includes('shealth') ||
      rawLines[0].toLowerCase().startsWith('com.samsung.');

    const source = isSamsung ? 'samsung_health' : 'google_health';

    // Samsung Health exports often put a 1-line metadata preamble before the real header row
    let headerIdx = 0;
    if (rawLines[0].toLowerCase().startsWith('com.samsung.') && rawLines.length >= 3) {
      headerIdx = 1;
    }

    const headers = parseCsvLine(rawLines[headerIdx]);

    const dateCol = findCol(headers, [
      'day_time',
      'date',
      'start_time',
      'create_time',
      'update_time',
      'timestamp',
      'time'
    ]);
    if (dateCol === -1) return;

    const stepsCol = findCol(headers, ['step count', 'step_count', 'steps', 'count']);
    const rhrCol = findCol(headers, ['resting heart rate', 'resting_heart_rate', 'rhr', 'min heart rate', 'min_heart_rate', 'min']);
    const hrCol = findCol(headers, ['average heart rate', 'avg_heart_rate', 'heart_rate', 'heart rate', 'pulse', 'bpm']);
    const maxHrCol = findCol(headers, ['max heart rate', 'max_heart_rate', 'max']);
    const weightKgCol = findCol(headers, ['average weight (kg)', 'weight (kg)', 'weight_kg', 'weight']);
    const weightLbsCol = findCol(headers, ['weight (lbs)', 'weight_lbs', 'weight (lb)']);
    const bodyFatCol = findCol(headers, ['body_fat', 'body fat']);
    const sysCol = findCol(headers, ['systolic']);
    const diaCol = findCol(headers, ['diastolic']);
    const sleepMinCol = findCol(headers, ['sleep duration', 'sleep_duration', 'sleep_minutes']);
    const sleepHrCol = findCol(headers, ['sleep (hours)', 'sleep_hours', 'sleep']);

    // Guard against matching generic "count" in a non-step file (like heart_rate CSV)
    const lowerHeaders = headers.map((h) => h.toLowerCase()).join('|');
    const looksLikeSteps =
      stepsCol !== -1 &&
      (headers[stepsCol].toLowerCase().includes('step') ||
        fname.includes('step') ||
        fname.includes('pedometer') ||
        fname.includes('daily') ||
        lowerHeaders.includes('distance') ||
        lowerHeaders.includes('binning_data'));

    for (let i = headerIdx + 1; i < rawLines.length; i++) {
      const cols = parseCsvLine(rawLines[i]);
      const date = normalizeDate(cols[dateCol]);
      if (!date) continue;

      const b = bucket(dailyMap, date, source);

      if (looksLikeSteps) {
        const s = toNum(cols[stepsCol]);
        if (s != null && s >= 0 && s < 250000) {
          b.steps = Math.max(b.steps || 0, Math.round(s));
          summary.stepsRows++;
        }
      }

      if (hrCol !== -1) {
        const hr = toNum(cols[hrCol]);
        if (hr != null && hr >= 30 && hr <= 230) {
          b.hrReadings.push(hr);
          summary.hrRows++;
        }
      }

      if (rhrCol !== -1 && rhrCol !== hrCol) {
        const rhr = toNum(cols[rhrCol]);
        if (rhr != null && rhr >= 30 && rhr <= 160) {
          b.rhrCandidates.push(rhr);
          summary.hrRows++;
        }
      }

      if (maxHrCol !== -1 && maxHrCol !== hrCol) {
        const mx = toNum(cols[maxHrCol]);
        if (mx != null && mx >= 45 && mx <= 235) {
          b.maxHrCandidates.push(mx);
        }
      }

      if (weightLbsCol !== -1) {
        const w = toNum(cols[weightLbsCol]);
        if (w != null && w >= 40 && w <= 700) {
          b.weightLbs = Math.round(w * 10) / 10;
          summary.weightRows++;
        }
      } else if (weightKgCol !== -1) {
        const w = toNum(cols[weightKgCol]);
        if (w != null && w >= 20 && w <= 350) {
          // Samsung Health & Google Fit export weight in kg
          const headerName = headers[weightKgCol].toLowerCase();
          const isKg = isSamsung || headerName.includes('kg') || w < 140;
          b.weightLbs = isKg ? kgToLbs(w) : Math.round(w * 10) / 10;
          summary.weightRows++;
        }
      }

      if (bodyFatCol !== -1) {
        const bf = toNum(cols[bodyFatCol]);
        if (bf != null && bf >= 3 && bf <= 65) b.bodyFat = Math.round(bf * 10) / 10;
      }

      if (sysCol !== -1 && diaCol !== -1) {
        const sys = toNum(cols[sysCol]);
        const dia = toNum(cols[diaCol]);
        if (sys != null && dia != null && sys >= 60 && dia >= 35) {
          b.systolic = Math.round(sys);
          b.diastolic = Math.round(dia);
          summary.bpRows++;
        }
      }

      if (sleepHrCol !== -1 && sleepHrCol !== sleepMinCol) {
        const sl = toNum(cols[sleepHrCol]);
        if (sl != null && sl > 0 && sl <= 24) b.sleepHours = Math.round(sl * 10) / 10;
      } else if (sleepMinCol !== -1) {
        const slm = toNum(cols[sleepMinCol]);
        if (slm != null && slm > 0) b.sleepHours = Math.round((slm > 24 ? slm / 60 : slm) * 10) / 10;
      }
    }
  }

  function parseJsonText(text, filename, dailyMap, summary) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return;
    }

    const source = (filename || '').toLowerCase().includes('samsung') ? 'samsung_health' : 'google_health';

    // Handle Health Connect structured object: { StepsRecord: [...], HeartRateRecord: [...], ... }
    if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
      const stepsArr = parsed.StepsRecord || parsed.steps || [];
      if (Array.isArray(stepsArr)) {
        stepsArr.forEach((rec) => {
          const date = normalizeDate(rec.startTime || rec.endTime || rec.date);
          const count = toNum(rec.count ?? rec.steps);
          if (date && count != null) {
            const b = bucket(dailyMap, date, source);
            b.steps = (b.steps || 0) + Math.round(count);
            summary.stepsRows++;
          }
        });
      }

      const hrArr = parsed.HeartRateRecord || parsed.heartRate || [];
      if (Array.isArray(hrArr)) {
        hrArr.forEach((rec) => {
          const date = normalizeDate(rec.startTime || rec.time || rec.date);
          if (!date) return;
          const b = bucket(dailyMap, date, source);
          if (Array.isArray(rec.samples)) {
            rec.samples.forEach((smp) => {
              const bpm = toNum(smp.beatsPerMinute ?? smp.bpm);
              if (bpm != null) {
                b.hrReadings.push(bpm);
                summary.hrRows++;
              }
            });
          } else {
            const bpm = toNum(rec.beatsPerMinute ?? rec.bpm ?? rec.heartRate);
            if (bpm != null) {
              b.hrReadings.push(bpm);
              summary.hrRows++;
            }
          }
        });
      }

      const rhrArr = parsed.RestingHeartRateRecord || parsed.restingHeartRate || [];
      if (Array.isArray(rhrArr)) {
        rhrArr.forEach((rec) => {
          const date = normalizeDate(rec.time || rec.startTime || rec.date);
          const bpm = toNum(rec.beatsPerMinute ?? rec.bpm ?? rec.rhr);
          if (date && bpm != null) {
            bucket(dailyMap, date, source).rhrCandidates.push(bpm);
            summary.hrRows++;
          }
        });
      }

      const wtArr = parsed.WeightRecord || parsed.weight || [];
      if (Array.isArray(wtArr)) {
        wtArr.forEach((rec) => {
          const date = normalizeDate(rec.time || rec.date);
          const kg = toNum(rec.weight?.inKilograms ?? rec.kg);
          const lbs = toNum(rec.weight?.inPounds ?? rec.lbs);
          if (date && (kg != null || lbs != null)) {
            bucket(dailyMap, date, source).weightLbs = lbs != null ? Math.round(lbs * 10) / 10 : kgToLbs(kg);
            summary.weightRows++;
          }
        });
      }

      const bpArr = parsed.BloodPressureRecord || parsed.bloodPressure || [];
      if (Array.isArray(bpArr)) {
        bpArr.forEach((rec) => {
          const date = normalizeDate(rec.time || rec.date);
          const sys = toNum(rec.systolic?.inMillimetersOfMercury ?? rec.systolic);
          const dia = toNum(rec.diastolic?.inMillimetersOfMercury ?? rec.diastolic);
          if (date && sys != null && dia != null) {
            const b = bucket(dailyMap, date, source);
            b.systolic = Math.round(sys);
            b.diastolic = Math.round(dia);
            summary.bpRows++;
          }
        });
      }
      return;
    }

    // Handle flat array of daily records: [{ date, steps, rhr, avgHr, maxHr, weight, systolic, diastolic }]
    if (Array.isArray(parsed)) {
      parsed.forEach((rec) => {
        const date = normalizeDate(rec.date || rec.day || rec.startTime);
        if (!date) return;
        const b = bucket(dailyMap, date, source);
        const s = toNum(rec.steps ?? rec.count);
        if (s != null) { b.steps = Math.round(s); summary.stepsRows++; }
        const rhr = toNum(rec.rhr ?? rec.restingHeartRate);
        if (rhr != null) { b.rhrCandidates.push(rhr); summary.hrRows++; }
        const avgHr = toNum(rec.avgHr ?? rec.heartRate ?? rec.bpm);
        if (avgHr != null) { b.hrReadings.push(avgHr); summary.hrRows++; }
        const maxHr = toNum(rec.maxHr);
        if (maxHr != null) b.maxHrCandidates.push(maxHr);
        const w = toNum(rec.weightLbs ?? rec.weight);
        if (w != null) { b.weightLbs = Math.round(w * 10) / 10; summary.weightRows++; }
        const sys = toNum(rec.systolic);
        const dia = toNum(rec.diastolic);
        if (sys != null && dia != null) { b.systolic = Math.round(sys); b.diastolic = Math.round(dia); summary.bpRows++; }
      });
    }
  }

  function finalizeBuckets(dailyMap) {
    return Object.values(dailyMap)
      .map((b) => {
        const allHr = b.hrReadings;
        const avgHr = allHr.length > 0 ? Math.round(allHr.reduce((a, c) => a + c, 0) / allHr.length) : null;
        const rhr =
          b.rhrCandidates.length > 0
            ? Math.round(Math.min(...b.rhrCandidates))
            : allHr.length > 0
            ? Math.round(Math.min(...allHr))
            : null;
        const maxHr =
          b.maxHrCandidates.length > 0
            ? Math.round(Math.max(...b.maxHrCandidates))
            : allHr.length > 0
            ? Math.round(Math.max(...allHr))
            : null;

        return {
          date: b.date,
          source: b.source,
          steps: b.steps,
          rhr,
          avgHr,
          maxHr,
          weight: b.weightLbs,
          bodyFat: b.bodyFat,
          systolic: b.systolic,
          diastolic: b.diastolic,
          sleep: b.sleepHours
        };
      })
      .filter((r) => r.steps != null || r.rhr != null || r.avgHr != null || r.weight != null || r.systolic != null)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  async function parseFiles(fileList) {
    const dailyMap = {};
    const summary = { filesProcessed: 0, stepsRows: 0, hrRows: 0, weightRows: 0, bpRows: 0 };

    for (const file of Array.from(fileList)) {
      const text = await file.text();
      summary.filesProcessed++;
      if (file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
        parseJsonText(text, file.name, dailyMap, summary);
      } else {
        parseCsvText(text, file.name, dailyMap, summary);
      }
    }

    const records = finalizeBuckets(dailyMap);
    return { records, summary };
  }

  function parseSampleSamsungCsv() {
    const daysAgo = (n) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      const tz = d.getTimezoneOffset() * 60000;
      return new Date(d - tz).toISOString().slice(0, 10);
    };

    const sampleStepsCsv = [
      'com.samsung.shealth.step_daily_trend,1,2026-12-28',
      'day_time,count,distance,calorie,average_heart_rate,min_heart_rate,max_heart_rate',
      `${daysAgo(6)},8420,6310,320,76,63,138`,
      `${daysAgo(5)},10890,8160,415,79,62,154`,
      `${daysAgo(4)},9140,6850,350,74,64,132`,
      `${daysAgo(3)},12350,9260,480,82,61,162`,
      `${daysAgo(2)},11040,8280,430,77,60,149`,
      `${daysAgo(1)},9780,7330,385,75,61,141`,
      `${daysAgo(0)},10460,7840,405,78,60,151`
    ].join('\n');

    const dailyMap = {};
    const summary = { filesProcessed: 1, stepsRows: 0, hrRows: 0, weightRows: 0, bpRows: 0 };
    parseCsvText(sampleStepsCsv, 'com.samsung.shealth.step_daily_trend.csv', dailyMap, summary);
    return { records: finalizeBuckets(dailyMap), summary };
  }

  // Merge parsed daily health records into user.stats without duplicating dates
  function mergeIntoUser(user, records, calcBMI, heightInches) {
    let added = 0;
    let updated = 0;

    records.forEach((rec) => {
      const existing = user.stats.find((s) => s.date === rec.date);
      if (existing) {
        if (rec.steps != null && !existing.manualStepsOverride) {
          existing.steps = rec.authoritative ? rec.steps : Math.max(existing.steps || 0, rec.steps);
        }
        if (rec.rhr != null) existing.rhr = rec.rhr;
        if (rec.avgHr != null) existing.avgHr = rec.avgHr;
        if (rec.maxHr != null) existing.maxHr = rec.maxHr;
        if (rec.weight != null && existing.weight == null) {
          existing.weight = rec.weight;
          if (!existing.bmi && heightInches > 0) existing.bmi = calcBMI(rec.weight, heightInches);
        }
        if (rec.systolic != null && rec.diastolic != null && !existing.systolic) {
          existing.systolic = rec.systolic;
          existing.diastolic = rec.diastolic;
        }
        if (rec.bodyFat != null && !existing.bodyFat) existing.bodyFat = rec.bodyFat;
        if (rec.sleep != null && !existing.sleep) existing.sleep = rec.sleep;
        existing.source = existing.source || rec.source;
        updated++;
      } else {
        const bmi = rec.weight != null && heightInches > 0 ? calcBMI(rec.weight, heightInches) : null;
        user.stats.push({
          id: `st_imp_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
          date: rec.date,
          weight: rec.weight,
          steps: rec.steps,
          systolic: rec.systolic,
          diastolic: rec.diastolic,
          bmi,
          bmiManual: false,
          rhr: rec.rhr,
          avgHr: rec.avgHr,
          maxHr: rec.maxHr,
          bodyFat: rec.bodyFat,
          waist: null,
          sleep: rec.sleep,
          water: null,
          energy: null,
          source: rec.source,
          notes: rec.source === 'samsung_health' ? 'Imported from Samsung Health' : 'Imported from Google Health'
        });
        if (rec.weight != null) {
          if (!user.profile.startWeight) user.profile.startWeight = rec.weight;
          user.profile.currentWeight = rec.weight;
        }
        added++;
      }
    });

    return { added, updated };
  }

  return {
    parseFiles,
    parseSampleSamsungCsv,
    mergeIntoUser
  };
})();
