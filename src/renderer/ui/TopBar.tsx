import { useEffect, useState } from 'react';
import { retryMattes, useStore } from '../store';

// The workspace as people type it: ~/Vibe, not /Users/name/Vibe. It's $VIBE_HOME when that's set, so say which.
const short = (root?: string) => (root ? root.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, '~') : '~/Vibe');
const ago = (at: number) => { const s = Math.round((Date.now() - at) / 1000); return s < 5 ? 'just now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`; };

export function TopBar() {
  const { info, room, setRoom, diskNote, parseError, libError, issues, exporting, project, mattes } = useStore();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(i); }, []);
  const errors = issues.filter((i) => i.level === 'error');

  return (
    <header className="topbar">
      <div className="brandmark">vibe<b>_</b></div>
      <ProjectPicker />
      <nav className="rooms">
        <button className={room === 'studio' ? 'on' : ''} onClick={() => setRoom('studio')}>Studio</button>
        <button className={room === 'edit' ? 'on' : ''} onClick={() => setRoom('edit')}>Edit</button>
      </nav>
      {project && <span className="chip">Style: {project.style}</span>}
      <div className="status">
        {parseError && <span className="bad" title={parseError}>● {parseError}</span>}
        {libError && <span className="bad" title={libError}>● library: {libError}</span>}
        {!parseError && errors.length > 0 && <span className="bad" title={errors.map((e) => `${e.path}: ${e.message}`).join('\n')}>● {errors.length} problem{errors.length > 1 ? 's' : ''}: {errors[0].message}</span>}
        {!parseError && !libError && !errors.length && diskNote && <span className="ok">● {diskNote.text} · {ago(diskNote.at)}</span>}
        {!parseError && !libError && !errors.length && !diskNote && <span className="muted" title={info?.root}>● watching {short(info?.root)} for Claude Code</span>}
      </div>
      {mattes?.state === 'working' && (
        <span className="chip" title={`Apple Vision is cutting you out of ${mattes.src}. Cutout effects show the whole frame until it's done.`}>
          Cutting you out · {Math.round((100 * (mattes.done ?? 0)) / Math.max(1, mattes.total ?? 1))}%
        </span>
      )}
      {mattes?.state === 'error' && (
        <button className="chip bad chip-button" title={`${mattes.message}\n\nClick to try again`} onClick={retryMattes}>No cutouts: {mattes.message} · Retry</button>
      )}
      {exporting && (
        <ExportChip exporting={exporting} />
      )}
    </header>
  );
}

/** Export progress, and how it ended. Frames that drew with errors (a broken component's red box) still export,
 *  so the chip says so instead of a plain "Exported". */
function ExportChip({ exporting: x }: { exporting: NonNullable<ReturnType<typeof useStore.getState>['exporting']> }) {
  const file = x.out?.split('/').slice(-2).join('/');
  if (x.stage === 'error') return <span className="chip bad" title={x.message}>Export failed: {x.message}</span>;
  if (x.stage !== 'done') return <span className="chip export-chip">Exporting {Math.round((100 * x.done) / Math.max(1, x.total))}%</span>;
  const errors = x.errors ?? [];
  if (!errors.length) return <span className="chip export-chip" title={x.out}>Exported · {file}</span>;
  return (
    <span className="chip bad" title={errors.join('\n')}>
      Exported with {errors.length} render error{errors.length > 1 ? 's' : ''} · {file}
    </span>
  );
}

/** The project picker. "+ New project…" turns it into a name field in place, since Electron's window.prompt()
 *  throws: Enter creates the project and opens it, Escape or an empty field puts the picker back, and a refusal
 *  (a name that's taken) shows beside the field. Behaves like the Studio's "+ New style" row. */
function ProjectPicker() {
  const { info, projectName, openProject } = useStore();
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = () => { setNaming(false); setError(null); };

  if (!naming) {
    return (
      <select className="project-select" value={projectName ?? ''}
        onChange={(e) => { if (e.target.value === '+new') { setNaming(true); setError(null); } else openProject(e.target.value); }}>
        {(info?.projects ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
        <option value="+new">+ New project…</option>
      </select>
    );
  }
  return (
    <form className="project-naming" onSubmit={async (e) => {
      e.preventDefault();
      const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
      if (!name) return done();
      try { const slug = await window.vibe.createProject(name); await useStore.getState().refreshInfo(); await openProject(slug); done(); }
      catch (err) { setError(ipcMessage(err)); }
    }}>
      <input name="name" autoFocus placeholder="New project name" aria-label="New project name"
        onKeyDown={(e) => { if (e.key === 'Escape') done(); }}
        onBlur={(e) => { if (!e.currentTarget.value.trim()) done(); }} />
      {error && <span className="bad" title={error}>{error}</span>}
    </form>
  );
}

// An error thrown in main reaches the renderer as "Error invoking remote method 'ws:x': Error: <message>"; show the message.
const ipcMessage = (err: unknown) => (err as Error).message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '');
