/**
 * `GET /api/gitnexus/doctor?repo=<path>` — the same evidence the `gitnexus_doctor` tool
 * returns, for the panel.
 *
 * The tool exists because every reachable failure state of this plugin is reported as
 * "no GitNexus"; the panel needs the same answer without a model in the loop, which is
 * this route. It reads: it never installs, spawns or repairs, so it is safe to poll.
 */

import path from 'node:path';
import { guardHandler, passGuard, answerHead, sendJson } from './guard.js';
import type { WebServerService } from '@deepseek-ai/cordis';
import type { DoctorReport } from '../gitnexus/doctor.js';

const DOCTOR_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);

export interface DoctorRouteDeps {
  /** Build the report for one repository; the caller owns the env and prefix defaults. */
  report: (repo: string) => DoctorReport;
}

/**
 * @returns disposer that unregisters the route
 */
export function mountDoctorRoute(webServer: WebServerService, deps: DoctorRouteDeps): () => void {
  const handler = guardHandler(async (req, res) => {
    if (!passGuard(req, res, DOCTOR_METHODS)) return;
    if (answerHead(req, res)) return;

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const repo = url.searchParams.get('repo');
    // A missing `repo` is not an error: the doctor's whole point is to describe this
    // machine even when the caller has no repository in mind.
    const target = repo === null || repo.trim() === '' ? process.cwd() : path.resolve(repo);

    try {
      sendJson(res, 200, { ok: true, doctor: deps.report(target) });
    } catch (error) {
      sendJson(res, 500, {
        ok: false,
        code: 'doctor-failed',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  return webServer.register({ kind: 'prefix', path: '/api/gitnexus/doctor', handler, auth: 'required' });
}
