/**
 * The self-diagnosis surface.
 *
 * The doctor exists because every reachable failure state used to look identical from
 * outside ("no GitNexus"). These checks pin the two properties that make it useful:
 * the rendered block is plain text, and the tool payload never contains a value the
 * declared schema would reject.
 */

import fs from 'node:fs/promises';
import { check, fixturePath, section } from '../harness.mjs';
import { toRiskToolPayload } from '../../lib/gitnexus/risk.js';
import { diagnose, formatDiagnostics, linkCommandFor } from '../../lib/gitnexus/doctor.js';

export async function doctorTests() {
  section('doctor: explaining a "not detected" answer');

  // The bug this pins: the report says `reason: null` when there is nothing to explain,
  // and the tool schema says string. Returning null failed output validation and the host
  // reported the whole answer as a tool error.
  const normalized = toRiskToolPayload({
    evaluated: true,
    verdict: 'clear',
    reason: null,
    at: null,
    counts: { broken: 0, exposed: 1, blind: 0, crossCommunity: 0 },
    broken: [],
    exposed: [],
    blind: [],
    truncated: false,
    filesTruncated: false,
    deltaKey: null,
    notes: [],
  });
  check('a null reason becomes a schema-legal empty string', normalized.reason === '', JSON.stringify(normalized));
  check('the payload carries the counts', normalized.exposed === 1, JSON.stringify(normalized));
  check('the payload renders the report as text', normalized.text.length > 0, normalized.text);

  const repo = fixturePath('doctor-empty-repo');
  await fs.rm(repo, { recursive: true, force: true });
  await fs.mkdir(repo, { recursive: true });
  const report = diagnose({ repo });
  check('the report names its own version', /^\d+\.\d+\.\d+$/.test(report.plugin.version), report.plugin.version);
  check('the report states whether a PATH existed', typeof report.runtime.pathPresent === 'boolean');
  check('the rendered block is plain text', !/\u001b\[/.test(formatDiagnostics(report)));
  check(
    'the link command points the managed tree at the found package',
    report.install.linkCommand === null || report.install.linkCommand.includes('gitnexus'),
    String(report.install.linkCommand),
  );
  check(
    'a windows link command is a junction',
    linkCommandFor('C:\\plug', 'C:\\pkg', 'win32').startsWith('mklink /J'),
    linkCommandFor('C:\\plug', 'C:\\pkg', 'win32'),
  );
  // The card renders the command in its own block; a hint carrying the same sentence made
  // the panel print it twice. A rendered report must therefore mention it at most once.
  const rendered = formatDiagnostics(report);
  check(
    'the link command is not repeated as a hint',
    report.install.linkCommand === null ||
      (!report.hints.some((hint) => hint.includes('mklink')) && (rendered.match(/mklink/g) ?? []).length <= 1),
    JSON.stringify({ hints: report.hints, rendered: rendered.slice(0, 300) }),
  );
  await fs.rm(repo, { recursive: true, force: true });
}
