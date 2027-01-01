/**
 * The self-diagnosis card.
 *
 * It fetches its own report rather than taking it from the panel's coverage state: the
 * question "why can't it see GitNexus" is independent of the index a project happens to
 * have, and a card that only rendered when coverage succeeded would be missing exactly
 * when it is needed. The request is read-only and cheap (a few `stat` and `readFile`
 * calls), so a refresh button is enough of a lifecycle.
 *
 * NOTHING RENDERS WHILE THE MACHINE IS HEALTHY. A permanent "everything checks out" card
 * is noise in a panel whose whole purpose is to surface problems — and the optional
 * "point the managed prefix at the existing install" advice is not a problem either, so
 * a working global GitNexus does not make this card appear. It shows up when the
 * toolchain is missing or unmeasurable, when the process has no `PATH`, when the
 * repository's storage is not writable, or when the report itself could not be read.
 */

import * as React from 'react';
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives';
import { routeUrl } from '../navigation';
import { Button, HAIRLINE, MUTED, SOFT_BG, Section, StateDot, h, styles } from '../primitives';
import { ClientDoctor } from '../types';

type DoctorPayload = { ok?: boolean; doctor?: ClientDoctor; message?: string } | null;

function copyText(text: string): void {
  const write =
    typeof primitives.writeClipboard === 'function'
      ? primitives.writeClipboard
      : (value: string) => navigator.clipboard?.writeText(value);
  try {
    const outcome = write(text);
    if (outcome && typeof (outcome as Promise<void>).then === 'function') {
      (outcome as Promise<void>).then(() => undefined).catch(() => undefined);
    }
  } catch {
    /* the command stays selectable on screen */
  }
}

export function DiagnosticsSection({ projectPath }: { projectPath: string | null }) {
  const [doctor, setDoctor] = React.useState<ClientDoctor | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const load = React.useCallback(async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const query = projectPath === null ? '' : `?repo=${encodeURIComponent(projectPath)}`;
      const res = await fetch(routeUrl(`/api/gitnexus/doctor${query}`));
      const body = (await res.json().catch(() => null)) as DoctorPayload;
      if (!res.ok || body?.ok !== true || body.doctor === undefined) {
        setDoctor(null);
        setError(typeof body?.message === 'string' ? body.message : `诊断请求失败 (${res.status})`);
        return;
      }
      setDoctor(body.doctor);
    } catch (failure) {
      setDoctor(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }, [projectPath]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // The whole card is conditional: a healthy machine says nothing here. `linkCommand`
  // deliberately does not count as a problem — it is an optional improvement, and
  // surfacing it every time would nag an operator whose setup already works.
  const problem =
    error !== null ||
    (doctor !== null &&
      (doctor.toolchain.verdict !== 'ready' ||
        !doctor.runtime.pathPresent ||
        (doctor.index !== null && !doctor.index.usable)));
  if (!problem) return null;

  const rows: Array<[string, string]> =
    doctor === null
      ? []
      : [
          [
            '运行环境',
            `node ${doctor.runtime.node} · ${doctor.runtime.platform} · PATH ` +
              (doctor.runtime.pathPresent ? `${doctor.runtime.pathEntries} 个目录` : '缺失'),
          ],
          [
            '工具链',
            `${doctor.toolchain.verdict} · ${doctor.toolchain.packageVersion ?? '版本未知'} · CLI ` +
              (doctor.toolchain.cli.present ? (doctor.toolchain.cli.source ?? '已找到') : '未找到'),
          ],
          ['托管安装', doctor.install.present ? `已安装 ${doctor.install.version ?? '（版本未知）'}` : '未安装'],
          ['索引', doctor.index === null ? '未指定仓库' : `${doctor.index.state} · ${doctor.index.usable ? '可写' : '不可写'}`],
        ];

  return h(
    Section,
    { wide: true, title: '自诊断' },
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '4px' } },
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        h(StateDot, { state: 'warning' }),
        h('span', { style: MUTED }, error ?? (doctor === null ? '读取中…' : '本机实测结果，只读；不安装、不修改任何东西。')),
        h(
          'div',
          { style: { marginLeft: 'auto' } },
          h(Button, { variant: 'ghost', onClick: () => void load() }, busy ? '检测中…' : '重新检测'),
        ),
      ),
      rows.map(([label, value]) =>
        h(
          'div',
          { key: label, style: { display: 'flex', gap: '8px', fontSize: '11px' } },
          h('span', { style: { ...MUTED, minWidth: '64px' } }, label),
          h('span', { style: { wordBreak: 'break-all' } }, value),
        ),
      ),
      doctor !== null && doctor.install.linkCommand !== null
        ? h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
            h('div', { style: MUTED }, '已装有 GitNexus，但不在插件托管目录。用下面的命令指过去（无需下载）：'),
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
              h(
                'code',
                {
                  style: {
                    ...styles.mono,
                    flex: '1 1 auto',
                    padding: '6px 8px',
                    border: HAIRLINE,
                    borderRadius: '6px',
                    background: SOFT_BG,
                    wordBreak: 'break-all',
                    userSelect: 'all',
                  },
                },
                doctor.install.linkCommand,
              ),
              h(
                Button,
                {
                  variant: 'ghost',
                  onClick: () => {
                    copyText(doctor.install.linkCommand ?? '');
                    setCopied(true);
                  },
                },
                copied ? '已复制' : '复制',
              ),
            ),
          )
        : null,
      doctor !== null && doctor.hints.length > 0
        ? h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px' } },
            doctor.hints.map((hint, index) =>
              h('div', { key: index, style: MUTED }, `• ${hint}`),
            ),
          )
        : null,
    ),
  );
}
