import { repositoryFolderName } from '../../shared/RepositoryLabel';
import React, { useEffect, useRef, useState } from 'react';
import type { RepoMeta, RepoStatus } from '../../shared/types';
import { branchColor, tagColor } from '../../shared/branchColors';
import { Codicon } from '../../shared/Codicon';
import { BranchPopup } from './BranchPopup';
import { getVsCodeApi } from '../../shared/vscodeApi';
import { ScrollArea } from '../../shared/ScrollArea';

interface Props {
  repos: RepoStatus[];
  repoMetas: RepoMeta[];
  /** side: resizable pane right of the file list; stacked: resizable section under it (narrow panels). */
  layout: 'side' | 'stacked';
  onOpenLog: (repoId: string) => void;
  onRepoAction: (id: string, repoId: string) => void;
}

interface PaneState {
  repositoryPaneWidth?: number | null;
  repositoryPaneHeight?: number | null;
  repositoryPaneCollapsed?: boolean;
  repositoryPaneCollapsedStacked?: boolean;
}

const HEADER_HEIGHT = 24;
const ROW_HEIGHT = 28;
const RAIL_WIDTH = 24;
const FILE_LIST_MIN_HEIGHT = 100;

const savePaneState = (patch: PaneState) => {
  const api = getVsCodeApi();
  api.setState({ ...api.getState<Record<string, unknown>>(), ...patch });
};
const savedNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

export function RepositoryOverview({ repos, repoMetas, layout, onOpenLog, onRepoAction }: Props) {
  const stacked = layout === 'stacked';
  const [branchMenu, setBranchMenu] = useState<{ repoId: string; x: number; y: number; key: number } | null>(null);
  const pane = useRef<HTMLElement>(null);
  const drag = useRef<{ start: number; size: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoveringDivider, setHoveringDivider] = useState(false);
  const [container, setContainer] = useState({ width: 0, height: 0 });
  const saved = getVsCodeApi().getState<PaneState>();
  const [preferredWidth, setPreferredWidth] = useState(() => savedNumber(saved?.repositoryPaneWidth));
  const [preferredHeight, setPreferredHeight] = useState(() => savedNumber(saved?.repositoryPaneHeight));
  const [collapsedSide, setCollapsedSide] = useState(() => saved?.repositoryPaneCollapsed === true);
  const [collapsedStacked, setCollapsedStacked] = useState(() => saved?.repositoryPaneCollapsedStacked === true);
  const collapsed = stacked ? collapsedStacked : collapsedSide;
  const toggleCollapsed = () => {
    if (stacked) {
      setCollapsedStacked(!collapsedStacked);
      savePaneState({ repositoryPaneCollapsedStacked: !collapsedStacked });
    } else {
      setCollapsedSide(!collapsedSide);
      savePaneState({ repositoryPaneCollapsed: !collapsedSide });
    }
  };
  useEffect(() => {
    const parent = pane.current?.parentElement;
    if (!parent) return;
    const update = () => {
      const rect = parent.getBoundingClientRect();
      setContainer({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  // Side layout: width. Stacked layout: height, never taller than its rows.
  const maxWidth = Math.max(0, container.width - Math.min(180, container.width / 2));
  const minWidth = Math.min(180, maxWidth);
  const contentHeight = HEADER_HEIGHT + Math.max(1, repos.length) * ROW_HEIGHT + 1;
  const maxHeight = Math.max(HEADER_HEIGHT, Math.min(contentHeight, container.height - FILE_LIST_MIN_HEIGHT));
  const minHeight = Math.min(HEADER_HEIGHT + ROW_HEIGHT * 2, maxHeight);
  const min = stacked ? minHeight : minWidth;
  const max = stacked ? maxHeight : maxWidth;
  const clamp = (value: number) => Math.max(min, Math.min(value, max));
  const defaultSize = stacked
    ? Math.min(contentHeight, Math.max(HEADER_HEIGHT + ROW_HEIGHT * 3, container.height * 0.4))
    : Math.min(500, Math.max(380, container.width * 0.4));
  const measured = stacked ? container.height > 0 : container.width > 0;
  const preferred = stacked ? preferredHeight : preferredWidth;
  const size = measured ? clamp(preferred ?? defaultSize) : preferred ?? (stacked ? 200 : 380);
  const resize = (value: number | null) => {
    const next = value === null ? null : clamp(value);
    if (stacked) {
      setPreferredHeight(next);
      savePaneState({ repositoryPaneHeight: next });
    } else {
      setPreferredWidth(next);
      savePaneState({ repositoryPaneWidth: next });
    }
  };
  const metaMap = new Map(repoMetas.map(meta => [meta.id, meta]));
  const dirtyRepos = repos.filter(repo => repo.stagedFiles.length + repo.unstagedFiles.length > 0).length;
  const highlighted = dragging || hoveringDivider;

  const paneStyle: React.CSSProperties = stacked
    ? { ...styles.stacked, height: collapsed ? HEADER_HEIGHT : size }
    : { ...styles.sidebar, width: collapsed ? RAIL_WIDTH : size };

  return (
    <aside ref={pane} style={paneStyle} aria-label="Workspace repositories">
      {!collapsed && (
        <div role="separator" aria-label={stacked ? 'Resize repository section' : 'Resize repository list'}
          aria-orientation={stacked ? 'horizontal' : 'vertical'}
          aria-valuemin={Math.round(min)} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(size)} tabIndex={0}
          title="Drag to resize · Double-click to reset"
          style={stacked ? styles.sashHorizontal : styles.sashVertical}
          onMouseEnter={() => setHoveringDivider(true)} onMouseLeave={() => setHoveringDivider(false)}
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { start: stacked ? event.clientY : event.clientX, size };
            setDragging(true);
          }}
          onPointerMove={event => {
            if (drag.current) resize(drag.current.size + drag.current.start - (stacked ? event.clientY : event.clientX));
          }}
          onPointerUp={event => {
            drag.current = null;
            setDragging(false);
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onLostPointerCapture={() => { drag.current = null; setDragging(false); }}
          onPointerCancel={() => { drag.current = null; setDragging(false); }}
          onDoubleClick={() => resize(null)}
          onKeyDown={event => {
            const grow = stacked ? 'ArrowUp' : 'ArrowLeft';
            const shrink = stacked ? 'ArrowDown' : 'ArrowRight';
            if (event.key === grow || event.key === shrink) {
              event.preventDefault();
              resize(size + (event.key === grow ? 1 : -1) * (event.shiftKey ? 50 : 10));
            } else if (event.key === 'Home' || event.key === 'End') {
              event.preventDefault();
              resize(event.key === 'Home' ? min : max);
            }
          }}>
          <div style={stacked
            ? { position: 'absolute', left: 0, right: 0, top: 3, height: highlighted ? 2 : 1, background: highlighted ? 'var(--vscode-sash-hoverBorder, var(--vscode-focusBorder))' : 'var(--vscode-panel-border)' }
            : { position: 'absolute', top: 0, bottom: 0, left: 3, width: highlighted ? 2 : 1, background: highlighted ? 'var(--vscode-sash-hoverBorder, var(--vscode-focusBorder))' : 'var(--vscode-panel-border)' }} />
        </div>
      )}
      {!stacked && collapsed ? (
        <button type="button" style={styles.rail} onClick={toggleCollapsed}
          title="Show repositories" aria-label="Show repositories" aria-expanded={false}>
          <Codicon name="chevron-left" style={styles.headerChevron} />
          <span style={styles.railLabel}>Repositories</span>
          <span style={styles.headerCount}>{repos.length}</span>
          {dirtyRepos > 0 && <span style={styles.changeBadge} title={`${dirtyRepos} repositor${dirtyRepos === 1 ? 'y has' : 'ies have'} changes`}>{dirtyRepos}</span>}
        </button>
      ) : (
        <button type="button" style={styles.header(stacked)} onClick={toggleCollapsed}
          title={collapsed ? 'Show repositories' : 'Hide repositories'} aria-expanded={!collapsed}>
          {stacked && <Codicon name={collapsed ? 'chevron-right' : 'chevron-down'} style={styles.headerChevron} />}
          <span style={styles.headerLabel}>Repositories</span>
          <span style={styles.headerCount}>{repos.length}</span>
          {dirtyRepos > 0 && <span style={styles.changeBadge} title={`${dirtyRepos} repositor${dirtyRepos === 1 ? 'y has' : 'ies have'} changes`}>
            <span style={styles.changeDot} />{dirtyRepos}
          </span>}
          {!stacked && <Codicon name="chevron-right" style={{ ...styles.headerChevron, marginLeft: 'auto' }} />}
        </button>
      )}
      {!collapsed && (
        <ScrollArea style={styles.list}>
          {repos.map(repo => (
            <RepositoryRow
              key={repo.repoId}
              repo={repo}
              meta={metaMap.get(repo.repoId)}
              onBranchMenu={(event, repoId) => setBranchMenu({ repoId, x: event.clientX, y: event.clientY, key: Date.now() })}
              onOpenLog={onOpenLog}
              onContextMenu={(event, repoId) => { event.preventDefault(); event.stopPropagation(); setBranchMenu({ repoId, x: event.clientX, y: event.clientY, key: Date.now() }); }}
            />
          ))}
        </ScrollArea>
      )}
      {branchMenu && <BranchPopup key={branchMenu.key} repoId={branchMenu.repoId} x={branchMenu.x} y={branchMenu.y} onClose={() => setBranchMenu(null)}
        onRepoAction={id => onRepoAction(id, branchMenu.repoId)}
        repositoryItems={(() => {
          const repo = repos.find(repo => repo.repoId === branchMenu.repoId);
          const count = new Set([...(repo?.stagedFiles ?? []), ...(repo?.unstagedFiles ?? [])].map(file => file.path)).size;
          return [
            ...(count ? [
              { id: 'rollback', label: `$(discard) Rollback ${count} file${count === 1 ? '' : 's'}`, separator: false },
              { id: 'shelve', label: '$(archive) Shelve Changes', separator: false },
              { id: 'stash', label: '$(git-stash) Stash Changes', separator: false },
            ] : []),
            { id: 'remove-git-root', label: '$(remove) Remove Git Root', separator: false },
            { id: 'refresh', label: '$(refresh) Refresh', separator: false, toolbar: true },
          ];
        })()} /> }
    </aside>
  );
}

function RepositoryRow({ repo, meta, onBranchMenu, onOpenLog, onContextMenu }: {
  repo: RepoStatus;
  meta?: RepoMeta;
  onBranchMenu: (event: React.MouseEvent, repoId: string) => void;
  onOpenLog: (repoId: string) => void;
  onContextMenu: (event: React.MouseEvent, repoId: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const name = repositoryFolderName(meta?.rootPath ?? repo.repoId);
  const color = meta?.color ?? '#6aaed0';
  const branchName = repo.branch.detachedTag ?? repo.branch.detachedHash ?? (repo.branch.name || 'HEAD');
  const branchTint = repo.branch.detachedTag ? tagColor() : branchColor(repo.branch.name, false);
  const changedPaths = new Set([...repo.stagedFiles.map(file => file.path), ...repo.unstagedFiles.map(file => file.path)]);
  const ahead = repo.branch.aheadBehind?.ahead ?? 0;
  const behind = repo.branch.aheadBehind?.behind ?? 0;

  return (
    <div
      style={styles.row(hovered)}
      title={`${meta?.rootPath ?? repo.repoId}\n${repo.isDetachedHead ? 'Detached at' : 'On branch'} ${branchName}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onDoubleClick={() => onOpenLog(repo.repoId)}
      onContextMenu={event => onContextMenu(event, repo.repoId)}
    >
      <span style={styles.repoIdentity}>
        <span style={styles.repoDotWrap}>
          <span style={{ ...styles.repoDotHalo, background: color }} />
          <span style={{ ...styles.repoDot, background: color }} />
        </span>
        <span style={styles.repoName}>{name}</span>
        <button
          type="button"
          style={{ ...styles.branchTag, color: branchTint, borderColor: `${branchTint}66`, background: `${branchTint}14` }}
          title={`Right-click for branches and actions in ${name}`}
          aria-haspopup="dialog"
          onClick={event => event.stopPropagation()}
          onDoubleClick={event => event.stopPropagation()}
          onContextMenu={event => {
            event.preventDefault();
            event.stopPropagation();
            onBranchMenu(event, repo.repoId);
          }}
        >
          <Codicon name={repo.isDetachedHead ? 'git-commit' : 'git-branch'} style={styles.branchIcon} />
          <span style={styles.branchName}>{branchName}</span>
        </button>
        {(changedPaths.size > 0 || ahead > 0 || behind > 0) && (
          <span style={styles.statuses}>
            {changedPaths.size > 0 && (
              <span style={styles.changeBadge} title={`${changedPaths.size} changed file${changedPaths.size === 1 ? '' : 's'}`}>
                <span style={styles.changeDot} />
                {changedPaths.size}
              </span>
            )}
            {ahead > 0 && <span style={styles.syncCount} title={`${ahead} commit${ahead === 1 ? '' : 's'} ahead`}>↑{ahead}</span>}
            {behind > 0 && <span style={styles.syncCount} title={`${behind} commit${behind === 1 ? '' : 's'} behind`}>↓{behind}</span>}
          </span>
        )}
      </span>
    </div>
  );
}

const styles = {
  sidebar: {
    position: 'relative', minWidth: 0, flexShrink: 0,
    display: 'flex', flexDirection: 'column' as const, minHeight: 0,
    borderLeft: '1px solid var(--vscode-panel-border)',
    background: 'var(--vscode-sideBar-background)',
  } as React.CSSProperties,
  stacked: {
    position: 'relative', minHeight: 0, flexShrink: 0,
    display: 'flex', flexDirection: 'column' as const, minWidth: 0,
    borderTop: '1px solid var(--vscode-panel-border)',
    background: 'var(--vscode-sideBar-background)',
  } as React.CSSProperties,
  sashVertical: {
    position: 'absolute', top: 0, bottom: 0, left: -3, width: 7, zIndex: 10,
    cursor: 'col-resize', touchAction: 'none', userSelect: 'none', outlineOffset: -2,
  } as React.CSSProperties,
  sashHorizontal: {
    position: 'absolute', left: 0, right: 0, top: -4, height: 7, zIndex: 10,
    cursor: 'row-resize', touchAction: 'none', userSelect: 'none', outlineOffset: -2,
  } as React.CSSProperties,
  header: (stacked: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, width: '100%',
    height: `${HEADER_HEIGHT}px`, boxSizing: 'border-box', padding: stacked ? '0 8px 0 4px' : '0 6px 0 10px',
    border: 'none', borderBottom: '1px solid color-mix(in srgb, var(--vscode-panel-border) 45%, transparent)',
    background: 'transparent', color: 'var(--vscode-sideBarSectionHeader-foreground, var(--vscode-foreground))',
    fontFamily: 'var(--vscode-font-family)', cursor: 'pointer', textAlign: 'left', userSelect: 'none',
  }),
  headerLabel: {
    fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.04em',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const, minWidth: 0,
  },
  headerCount: { fontSize: '10px', fontWeight: 600, opacity: 0.55, flexShrink: 0 },
  headerChevron: { fontSize: '14px', flexShrink: 0, opacity: 0.8 } as React.CSSProperties,
  rail: {
    flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column' as const,
    alignItems: 'center', gap: '8px', padding: '5px 0', border: 'none', background: 'transparent',
    color: 'var(--vscode-sideBarSectionHeader-foreground, var(--vscode-foreground))',
    fontFamily: 'var(--vscode-font-family)', cursor: 'pointer', overflow: 'hidden',
  } as React.CSSProperties,
  railLabel: {
    writingMode: 'vertical-rl' as const, fontSize: '11px', fontWeight: 700,
    textTransform: 'uppercase' as const, letterSpacing: '0.06em', whiteSpace: 'nowrap' as const,
  },
  list: { flex: 1, minHeight: 0 },
  row: (hovered: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', minWidth: 0, height: '28px', boxSizing: 'border-box',
    padding: '3px 7px 3px 10px', borderBottom: '1px solid color-mix(in srgb, var(--vscode-panel-border) 45%, transparent)',
    background: hovered ? 'var(--vscode-list-hoverBackground)' : 'transparent',
    color: 'var(--vscode-foreground)', cursor: 'default', userSelect: 'none',
  }),
  repoIdentity: {
    flex: 1, display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0,
  },
  repoDotWrap: {
    position: 'relative' as const, width: '9px', height: '9px', flexShrink: 0,
  },
  repoDotHalo: {
    position: 'absolute' as const, inset: '-3px', borderRadius: '50%', opacity: 0.16,
  },
  repoDot: {
    position: 'absolute' as const, inset: '1px', borderRadius: '50%',
    boxShadow: '0 0 0 1px color-mix(in srgb, currentColor 16%, transparent)',
  },
  repoName: {
    flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const,
    fontSize: '11px', fontWeight: 650,
  },
  branchTag: {
    display: 'flex', alignItems: 'center', gap: '3px', minWidth: 0, maxWidth: '50%', flexShrink: 0, height: '18px',
    padding: '0 5px', border: '1px solid', borderRadius: '8px', cursor: 'pointer',
    fontFamily: 'var(--vscode-font-family)', fontSize: '9px', fontWeight: 600,
  } as React.CSSProperties,
  branchIcon: { fontSize: '10px', flexShrink: 0 } as React.CSSProperties,
  branchName: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const },
  statuses: { display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 0 },
  changeBadge: {
    display: 'inline-flex', alignItems: 'center', gap: '2px', height: '16px', padding: '0 4px',
    borderRadius: '8px', background: 'var(--vscode-badge-background)', color: 'var(--vscode-badge-foreground)',
    fontSize: '9px', fontWeight: 700,
  },
  changeDot: { width: '4px', height: '4px', borderRadius: '50%', background: 'currentColor', opacity: 0.8 },
  syncCount: { fontSize: '9px', fontWeight: 650, opacity: 0.62 },
};
