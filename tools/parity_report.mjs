#!/usr/bin/env node
// Golden parity report: reads the oracle golden .gcode/.statistics.json files and
// the outputs written by `blood test src/parity`, then prints a markdown table
// (ours vs golden) plus out-of-tolerance and feature-E summaries.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = process.env.BORCA_ROOT || path.resolve(__dirname, '..');

const DEFAULTS = {
  out: process.env.PARITY_OUT || path.join(os.homedir(), '.capy/work/parity-out'),
  golden: process.env.PARITY_GOLDEN || path.join(os.homedir(), '.capy/work/orcaslicer-oracle/golden'),
  models: process.env.PARITY_MODELS || path.join(os.homedir(), '.capy/work/orcaslicer-oracle/models'),
  configs: process.env.PARITY_CONFIGS || path.join(projectRoot, 'parity/configs'),
  manifest: process.env.PARITY_MANIFEST || '',
};

const USAGE = `Usage: node tools/parity_report.mjs [options]

Options:
  --out DIR        our output dir (default: $PARITY_OUT or ~/.capy/work/parity-out)
  --golden DIR     golden dir (default: $PARITY_GOLDEN or ~/.capy/work/orcaslicer-oracle/golden)
  --models DIR     models dir (default: $PARITY_MODELS or ~/.capy/work/orcaslicer-oracle/models)
  --configs DIR    flattened config dir (default: $PARITY_CONFIGS or <project>/parity/configs)
  --manifest FILE  golden manifest.json (default: <golden>/manifest.json)
  -h, --help       show this help
`;

function parseArgs(argv) {
  const opts = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const key = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : null;
    const value = () => {
      if (inline !== null) return inline;
      if (i + 1 >= argv.length) {
        console.error(`missing value for ${key}`);
        process.exit(2);
      }
      return argv[++i];
    };
    switch (key) {
      case '--out': opts.out = value(); break;
      case '--golden': opts.golden = value(); break;
      case '--models': opts.models = value(); break;
      case '--configs': opts.configs = value(); break;
      case '--manifest': opts.manifest = value(); break;
      case '-h':
      case '--help':
        process.stdout.write(USAGE);
        process.exit(0);
        break;
      default:
        console.error(`unknown option: ${arg}`);
        process.stderr.write(USAGE);
        process.exit(2);
    }
  }
  if (!opts.manifest) opts.manifest = path.join(opts.golden, 'manifest.json');
  return opts;
}

const opts = parseArgs(process.argv.slice(2));

function loadRunIds() {
  if (fs.existsSync(opts.manifest)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(opts.manifest, 'utf8'));
      if (Array.isArray(manifest.runs)) {
        const ids = manifest.runs
          .map((r) => (typeof r === 'string' ? r : r && r.id))
          .filter((id) => typeof id === 'string' && id.length > 0);
        if (ids.length > 0) return ids;
      }
    } catch (err) {
      console.error(`warning: could not parse manifest ${opts.manifest}: ${err.message}`);
    }
  }
  if (fs.existsSync(opts.configs)) {
    return fs
      .readdirSync(opts.configs)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -5));
  }
  return [];
}

function readGoldenStats(id) {
  const file = path.join(opts.golden, `${id}.statistics.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const stats = JSON.parse(fs.readFileSync(file, 'utf8'));
    const summary = stats.summary || {};
    let support = 0;
    if (Array.isArray(stats.objects) && stats.objects.length > 0) {
      support = stats.objects.reduce((acc, obj) => acc + (Number(obj.support_volume) || 0), 0);
    } else if (Array.isArray(summary.filaments)) {
      support = summary.filaments.reduce(
        (acc, fil) => acc + (Number(fil && fil.support && fil.support.volume) || 0),
        0,
      );
    }
    return {
      volume: Number(summary.volume) || 0,
      time: Number(summary.time) || 0,
      support,
      layerCount: Number(summary.layer_count) || 0,
    };
  } catch (err) {
    console.error(`warning: could not parse ${file}: ${err.message}`);
    return null;
  }
}

function axisValue(line, ch) {
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === ';') break;
    if (c === ch && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
      let j = i + 1;
      while (j < line.length && line[j] !== ' ' && line[j] !== '\t' && line[j] !== ';') j++;
      const tok = line.slice(i + 1, j);
      if (tok.length > 0) {
        const v = parseFloat(tok);
        return Number.isNaN(v) ? null : v;
      }
    }
  }
  return null;
}

function parseGcode(text) {
  const lines = text.split('\n');
  let currentFeature = 'Custom';
  let totalE = 0;
  let retractE = 0;
  let arcMoves = 0;
  let layerCount = 0;
  let absoluteE = false;
  let ePos = 0;
  const featureE = Object.create(null);
  const featureSections = Object.create(null);

  for (let raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith(';TYPE:')) {
      currentFeature = line.slice(6).trim();
      featureSections[currentFeature] = (featureSections[currentFeature] || 0) + 1;
      continue;
    }
    if (line.startsWith('; FEATURE:')) {
      currentFeature = line.slice(10).trim();
      featureSections[currentFeature] = (featureSections[currentFeature] || 0) + 1;
      continue;
    }
    if (line.startsWith(';FEATURE:')) {
      currentFeature = line.slice(9).trim();
      featureSections[currentFeature] = (featureSections[currentFeature] || 0) + 1;
      continue;
    }
    if (line.startsWith(';LAYER_CHANGE') || line.startsWith('; CHANGE_LAYER')) {
      layerCount++;
      continue;
    }
    if (line.startsWith(';')) continue;
    if (/^M82(?:\s|$)/.test(line)) {
      absoluteE = true;
      continue;
    }
    if (/^M83(?:\s|$)/.test(line)) {
      absoluteE = false;
      continue;
    }
    if (/^G92(?:\s|$)/.test(line)) {
      const ev = axisValue(line, 'E');
      if (ev !== null) ePos = ev;
      continue;
    }
    const isArc = /^G[23](?:\s|$)/.test(line);
    const isMove = /^G[0123](?:\s|$)/.test(line);
    if (isArc) arcMoves++;
    if (isMove) {
      const ne = axisValue(line, 'E');
      let dE = 0;
      if (ne !== null) {
        if (absoluteE) {
          dE = ne - ePos;
          ePos = ne;
        } else {
          dE = ne;
        }
      }
      if (dE > 0) {
        totalE += dE;
        featureE[currentFeature] = (featureE[currentFeature] || 0) + dE;
      } else if (dE < 0) {
        retractE += -dE;
      }
    }
  }
  return { totalE, retractE, arcMoves, layerCount, featureE, featureSections };
}

function readGoldenGcode(id) {
  const file = path.join(opts.golden, `${id}.gcode`);
  if (!fs.existsSync(file)) return null;
  try {
    return parseGcode(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`warning: could not parse ${file}: ${err.message}`);
    return null;
  }
}

function readOurOutput(id) {
  const txtFile = path.join(opts.out, `${id}.txt`);
  const skipFile = path.join(opts.out, `${id}.skip`);
  const gcodeFile = path.join(opts.out, `${id}.gcode`);
  if (fs.existsSync(txtFile)) {
    const data = { fe: Object.create(null), fs: Object.create(null), warningsList: [] };
    const txt = fs.readFileSync(txtFile, 'utf8');
    for (const raw of txt.split('\n')) {
      if (!raw) continue;
      const parts = raw.split('\t');
      const key = parts[0];
      if (key === 'fe' && parts.length >= 3) {
        data.fe[parts[1]] = Number(parts[2]);
      } else if (key === 'fs' && parts.length >= 3) {
        data.fs[parts[1]] = Number(parts[2]);
      } else if (key === 'warning' && parts.length >= 2) {
        data.warningsList.push(parts.slice(1).join('\t'));
      } else if (parts.length >= 2) {
        data[key] = parts[1];
      }
    }
    for (const key of [
      'total_e',
      'filament_volume_mm3',
      'filament_length_mm',
      'time_estimate_s',
      'support_volume_mm3',
      'layer_count',
      'gcode_layer_count',
      'support_layer_count',
      'warnings',
      'ms',
      'extrude_moves',
      'travel_moves',
      'retract_e',
      'gcode_bytes',
      'arc_moves',
    ]) {
      if (data[key] !== undefined) data[key] = Number(data[key]);
    }
    let gcodeStats = null;
    if (fs.existsSync(gcodeFile)) {
      try {
        gcodeStats = parseGcode(fs.readFileSync(gcodeFile, 'utf8'));
      } catch (err) {
        gcodeStats = null;
      }
    }
    if (gcodeStats) {
      data.arcs = gcodeStats.arcMoves;
      if (Object.keys(data.fe).length === 0) data.fe = gcodeStats.featureE;
    } else if (Number.isFinite(data.arc_moves)) {
      data.arcs = data.arc_moves;
    } else {
      data.arcs = null;
    }
    return { status: 'measured', data };
  }
  if (fs.existsSync(skipFile)) {
    let reason = '';
    try {
      reason = fs.readFileSync(skipFile, 'utf8').trim();
    } catch (err) {
      reason = '';
    }
    return { status: 'skipped', reason };
  }
  const timeoutFile = path.join(opts.out, `${id}.timeout`);
  if (fs.existsSync(timeoutFile)) {
    let reason = '';
    try {
      reason = fs.readFileSync(timeoutFile, 'utf8').trim();
    } catch (err) {
      reason = '';
    }
    return { status: 'timeout', reason };
  }
  const failedFile = path.join(opts.out, `${id}.failed`);
  if (fs.existsSync(failedFile)) {
    let reason = '';
    try {
      reason = fs.readFileSync(failedFile, 'utf8').trim();
    } catch (err) {
      reason = '';
    }
    return { status: 'failed', reason };
  }
  return { status: 'not_run' };
}

function pct(ours, golden) {
  if (golden === 0) return ours === 0 ? 0 : Infinity;
  return ((ours - golden) / golden) * 100;
}

const DASH = '—';

function fmt1(v) {
  return v === null || v === undefined || !Number.isFinite(v) ? DASH : v.toFixed(1);
}

function fmt2(v) {
  return v === null || v === undefined || !Number.isFinite(v) ? DASH : v.toFixed(2);
}

function fmtInt(v) {
  return v === null || v === undefined || !Number.isFinite(v) ? DASH : String(Math.round(v));
}

function fmtPct(v) {
  if (v === null || v === undefined) return DASH;
  if (!Number.isFinite(v)) return v > 0 ? '+inf%' : '-inf%';
  let s = `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  s = s.replace(/(\.\d)0%$/, '$1%');
  return s;
}

function fmtFeCell(ours, golden) {
  const o = ours === null || ours === undefined || !Number.isFinite(ours) ? DASH : ours.toFixed(2);
  const g = golden === null || golden === undefined || !Number.isFinite(golden) ? DASH : golden.toFixed(2);
  if (o === DASH && g === DASH) return DASH;
  return `${o}/${g}`;
}

function escapeCell(text) {
  return String(text).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

const runIds = [...new Set(loadRunIds())].sort();

const rows = [];
for (const id of runIds) {
  const goldenStats = readGoldenStats(id);
  const goldenGcode = readGoldenGcode(id);
  const our = readOurOutput(id);
  const isBBL = id.includes('__bbl_');
  const row = { id, isBBL, goldenStats, goldenGcode, our };
  if (our.status === 'measured') {
    const d = our.data;
    row.ours = {
      vol: d.filament_volume_mm3,
      time: d.time_estimate_s,
      support: d.support_volume_mm3,
      layers: d.layer_count,
      warnings: d.warnings,
      arcs: d.arcs,
      fe: d.fe,
      ms: d.ms,
    };
    if (goldenStats) {
      row.golden = {
        vol: goldenStats.volume,
        time: goldenStats.time,
        support: goldenStats.support,
        layers: goldenStats.layerCount,
      };
      row.dV = pct(row.ours.vol, goldenStats.volume);
      row.dT = pct(row.ours.time, goldenStats.time);
      row.dS = pct(row.ours.support, goldenStats.support);
    }
  }
  rows.push(row);
}

const measured = rows.filter((r) => r.our.status === 'measured');
const skipped = rows.filter((r) => r.our.status === 'skipped');
const timedOut = rows.filter((r) => r.our.status === 'timeout');
const failed = rows.filter((r) => r.our.status === 'failed');
const notRun = rows.filter((r) => r.our.status === 'not_run');
const nonBbl = measured.filter((r) => !r.isBBL);
const bbl = measured.filter((r) => r.isBBL);

const outOfTol = [];
for (const r of nonBbl) {
  if (!r.goldenStats) continue;
  const violations = [];
  if (Math.abs(r.dV) > 1) violations.push(`vol ${fmtPct(r.dV)} (limit ±1%)`);
  if (Math.abs(r.dT) > 10) violations.push(`time ${fmtPct(r.dT)} (limit ±10%)`);
  if (r.goldenStats.support === 0) {
    if (r.ours.support !== 0) violations.push(`support ${fmtPct(r.dS)} (limit ±5%)`);
  } else if (Math.abs(r.dS) > 5) {
    violations.push(`support ${fmtPct(r.dS)} (limit ±5%)`);
  }
  if (violations.length > 0) outOfTol.push({ id: r.id, violations });
}
const outIds = new Set(outOfTol.map((o) => o.id));
const nonBblWithGolden = nonBbl.filter((r) => r.goldenStats);
const inTol = nonBblWithGolden.filter((r) => !outIds.has(r.id)).length;
const missingGolden = nonBbl.length - nonBblWithGolden.length;

let meta = null;
const metaFile = path.join(opts.out, 'meta.json');
if (fs.existsSync(metaFile)) {
  try {
    meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  } catch (err) {
    meta = null;
  }
}
const generatedAt = (meta && (meta.finished_at || meta.generated_at)) || new Date().toISOString();

const out = [];
out.push('# Golden parity report');
out.push('');
out.push(`- Generated: ${generatedAt}`);
if (meta) {
  if (meta.workspace) out.push(`- Workspace: ${meta.workspace}`);
  if (meta.blood_version) out.push(`- Blood: ${meta.blood_version}`);
  out.push(
    `- Sweep: filter=${meta.filter || '(none)'}; skip=${meta.skip || '(none)'}; include_slow=${meta.include_slow ? 'yes' : 'no'}`,
  );
  if (meta.blood_test_exit !== undefined) {
    const status = meta.blood_test_exit === 0 ? 'ok' : 'failed (see blood_test.log; some runs may be missing or timed out)';
    const dur = Number.isFinite(meta.duration_s) ? `; duration ${meta.duration_s.toFixed(1)} s` : '';
    out.push(`- blood test: exit ${meta.blood_test_exit} (${status})${dur}`);
  }
} else {
  out.push('- Sweep: meta.json not found (using current time)');
}
out.push(`- Out: ${opts.out}`);
out.push(`- Golden: ${opts.golden}`);
out.push(`- Configs: ${opts.configs}`);
out.push(`- Models: ${opts.models}`);
out.push(
  `- Runs: ${rows.length} (measured ${measured.length}, skipped ${skipped.length}, timed out ${timedOut.length}, failed ${failed.length}, not run ${notRun.length})`,
);
out.push('');

out.push('## Parity table');
out.push('');
out.push(
  '| config | vol ours | vol golden | dV% | time ours | time golden | dT% | support ours | support golden | dS% | layers | warnings | arcs ours | arcs golden |',
);
out.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of rows) {
  const isMeasured = r.our.status === 'measured';
  const g = r.goldenStats;
  const o = r.ours;
  const cells = [
    r.id,
    isMeasured ? fmt1(o.vol) : DASH,
    g ? fmt1(g.volume) : DASH,
    isMeasured && g ? fmtPct(r.dV) : DASH,
    isMeasured ? fmt1(o.time) : DASH,
    g ? fmt1(g.time) : DASH,
    isMeasured && g ? fmtPct(r.dT) : DASH,
    isMeasured ? fmt1(o.support) : DASH,
    g ? fmt1(g.support) : DASH,
    isMeasured && g ? fmtPct(r.dS) : DASH,
    isMeasured ? fmtInt(o.layers) : DASH,
    isMeasured ? fmtInt(o.warnings) : DASH,
    isMeasured ? fmtInt(o.arcs) : DASH,
    r.goldenGcode ? fmtInt(r.goldenGcode.arcMoves) : DASH,
  ];
  out.push(`| ${cells.join(' | ')} |`);
}
out.push('');
out.push('Rows with — were skipped, timed out, failed or not run (see Skipped / timed out / failed / not run). `layers` is our object layer count; `arcs` counts G2/G3 lines in G-code.');
out.push('');

out.push('## Out of tolerance (non-BBL)');
out.push('');
out.push('Thresholds: volume ±1%, time ±10%, support ±5%. BBL rows are documented separately below.');
out.push('');
out.push(
  `Non-BBL measured: ${nonBbl.length} (in tolerance: ${inTol}, out of tolerance: ${outOfTol.length}${missingGolden > 0 ? `, golden missing: ${missingGolden}` : ''}); skipped: ${skipped.length}; timed out: ${timedOut.length}; failed: ${failed.length}; not run: ${notRun.length}.`,
);
out.push('');
if (outOfTol.length === 0) {
  out.push('None.');
} else {
  out.push('| config | violations |');
  out.push('|---|---|');
  for (const o of outOfTol) {
    out.push(`| ${o.id} | ${escapeCell(o.violations.join('; '))} |`);
  }
}
out.push('');

out.push('## BBL rows (documented separately)');
out.push('');
out.push(
  `BBL measured: ${bbl.length}; skipped: ${skipped.filter((r) => r.isBBL).length}; timed out: ${timedOut.filter((r) => r.isBBL).length}; failed: ${failed.filter((r) => r.isBBL).length}; not run: ${notRun.filter((r) => r.isBBL).length}. BBL thresholds are not applied here (known start G-code template evaluation, arc fitting and comment-format gaps).`,
);
out.push('');
if (bbl.length === 0) {
  out.push('None.');
} else {
  out.push('| config | dV% | dT% | dS% |');
  out.push('|---|---:|---:|---:|');
  for (const r of bbl) {
    if (!r.goldenStats) {
      out.push(`| ${r.id} | ${DASH} | ${DASH} | ${DASH} |`);
    } else {
      out.push(`| ${r.id} | ${fmtPct(r.dV)} | ${fmtPct(r.dT)} | ${fmtPct(r.dS)} |`);
    }
  }
}
out.push('');

const FEATURES = [
  'Inner wall',
  'Outer wall',
  'Sparse infill',
  'Top surface',
  'Bottom surface',
  'Internal solid infill',
  'Internal Bridge',
  'Custom',
];
out.push('## Feature E (mm, ours/golden)');
out.push('');
out.push('Extrusion E summed per feature section; ours from result `feature_e`, golden parsed from golden G-code. `—` = absent/not parseable.');
out.push('');
out.push(`| config | ${FEATURES.join(' | ')} |`);
out.push(`|---|${FEATURES.map(() => '---:').join('|')}|`);
for (const r of rows) {
  const isMeasured = r.our.status === 'measured';
  const oursFe = isMeasured ? r.ours.fe : null;
  const goldenFe = r.goldenGcode ? r.goldenGcode.featureE : null;
  const cells = FEATURES.map((name) =>
    fmtFeCell(oursFe ? oursFe[name] : null, goldenFe ? goldenFe[name] : null),
  );
  out.push(`| ${r.id} | ${cells.join(' | ')} |`);
}
out.push('');

const withWarnings = measured.filter((r) => (r.ours.warnings || 0) > 0);
if (withWarnings.length > 0) {
  out.push('## Warnings');
  out.push('');
  out.push('| config | warnings | messages |');
  out.push('|---|---:|---|');
  for (const r of withWarnings) {
    const msgs = (r.our.data.warningsList || []).join('; ');
    out.push(`| ${r.id} | ${fmtInt(r.ours.warnings)} | ${escapeCell(msgs)} |`);
  }
  out.push('');
}

out.push('## Skipped / timed out / failed / not run');
out.push('');
if (skipped.length === 0 && timedOut.length === 0 && failed.length === 0 && notRun.length === 0) {
  out.push('None.');
} else {
  out.push('| config | status | detail |');
  out.push('|---|---|---|');
  for (const r of skipped) {
    out.push(`| ${r.id} | skipped | ${escapeCell(r.our.reason || '')} |`);
  }
  for (const r of timedOut) {
    out.push(`| ${r.id} | timeout | ${escapeCell(r.our.reason || '')} |`);
  }
  for (const r of failed) {
    out.push(`| ${r.id} | failed | ${escapeCell(r.our.reason || '')} |`);
  }
  for (const r of notRun) {
    out.push(`| ${r.id} | not run | no output in ${escapeCell(opts.out)} |`);
  }
}
out.push('');

process.stdout.write(out.join('\n'));
