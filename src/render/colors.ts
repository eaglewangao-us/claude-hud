import type { HudColorName, HudColorValue, HudColorOverrides, UsageValueMode } from '../config.ts';
import { isPaceAlert, type UsagePace } from '../usage-pace.ts';

export const RESET = '\x1b[0m';

const DIM = '\x1b[2m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const MAGENTA = '\x1b[35m';
const CYAN = '\x1b[36m';
const BRIGHT_BLUE = '\x1b[94m';
const BRIGHT_MAGENTA = '\x1b[95m';
const CLAUDE_ORANGE = '\x1b[38;5;208m';

const ANSI_BY_NAME: Record<HudColorName, string> = {
  dim: DIM,
  red: RED,
  green: GREEN,
  yellow: YELLOW,
  magenta: MAGENTA,
  cyan: CYAN,
  brightBlue: BRIGHT_BLUE,
  brightMagenta: BRIGHT_MAGENTA,
};

/** Convert a hex color string (#rrggbb) to a truecolor ANSI escape sequence. */
function hexToAnsi(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `\x1b[38;2;${r};${g};${b}m`;
}

/**
 * Resolve a color value to an ANSI escape sequence.
 * Accepts named presets, 256-color indices (0-255), or hex strings (#rrggbb).
 */
function resolveAnsi(value: HudColorValue | undefined, fallback: string): string {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value === 'number') {
    return `\x1b[38;5;${value}m`;
  }
  if (typeof value === 'string' && value.startsWith('#') && value.length === 7) {
    return hexToAnsi(value);
  }
  return ANSI_BY_NAME[value as HudColorName] ?? fallback;
}

function colorize(text: string, color: string): string {
  return `${color}${text}${RESET}`;
}

function withOverride(text: string, value: HudColorValue | undefined, fallback: string): string {
  return colorize(text, resolveAnsi(value, fallback));
}

export function green(text: string): string {
  return colorize(text, GREEN);
}

export function yellow(text: string): string {
  return colorize(text, YELLOW);
}

export function red(text: string): string {
  return colorize(text, RED);
}

export function cyan(text: string): string {
  return colorize(text, CYAN);
}

export function magenta(text: string): string {
  return colorize(text, MAGENTA);
}

export function dim(text: string): string {
  return colorize(text, DIM);
}

export function model(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.model, CYAN);
}

export function project(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.project, YELLOW);
}

export function git(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.git, MAGENTA);
}

export function gitBranch(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.gitBranch, CYAN);
}

export function label(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.label, DIM);
}

export function custom(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.custom, CLAUDE_ORANGE);
}

export function warning(text: string, colors?: Partial<HudColorOverrides>): string {
  return colorize(text, resolveAnsi(colors?.warning, YELLOW));
}

export function critical(text: string, colors?: Partial<HudColorOverrides>): string {
  return colorize(text, resolveAnsi(colors?.critical, RED));
}

interface ContextThresholds {
  warning?: number;
  critical?: number;
}

export function getContextColor(
  percent: number,
  colors?: Partial<HudColorOverrides>,
  thresholds?: ContextThresholds,
): string {
  const critical = thresholds?.critical ?? 85;
  const warning = thresholds?.warning ?? 70;
  if (percent >= critical) return resolveAnsi(colors?.critical, RED);
  if (percent >= warning) return resolveAnsi(colors?.warning, YELLOW);
  return resolveAnsi(colors?.context, GREEN);
}

export interface QuotaThresholds {
  warning?: number;
  critical?: number;
}

/** The usage band thresholds from `display`; a critical at or below the warning leaves no warning band. */
export function quotaThresholds(
  display?: { usageWarningThreshold?: number; usageCriticalThreshold?: number },
): QuotaThresholds {
  return { warning: display?.usageWarningThreshold, critical: display?.usageCriticalThreshold };
}

/**
 * Usage-window colour: the more severe of the used-percentage band and the
 * consumption pace (when pace is given).
 */
export function getQuotaColor(
  percent: number,
  colors?: Partial<HudColorOverrides>,
  pace: UsagePace | null = null,
  thresholds?: QuotaThresholds,
): string {
  const criticalAt = thresholds?.critical ?? 90;
  const warningAt = thresholds?.warning ?? 75;
  if (percent >= criticalAt || pace === 'critical') return resolveAnsi(colors?.critical, RED);
  if (percent >= warningAt || pace === 'warning') return resolveAnsi(colors?.usageWarning, BRIGHT_MAGENTA);
  return resolveAnsi(colors?.usage, BRIGHT_BLUE);
}

/**
 * A usage window's percentage (or remaining percentage) in its quota colour,
 * followed by a ▲ in the pace colour when pace is amber/red.
 */
export function formatQuotaPercent(
  percent: number | null,
  colors?: Partial<HudColorOverrides>,
  mode: UsageValueMode = 'percent',
  pace: UsagePace | null = null,
  thresholds?: QuotaThresholds,
  elapsed: number | null = null,
): string {
  if (percent === null) {
    return label('--', colors);
  }
  const color = getQuotaColor(percent, colors, pace, thresholds);
  const displayPercent = mode === 'remaining' ? Math.max(0, 100 - percent) : percent;
  // `14%/17.5%`: the time-proportional share to a tenth, remaining time when the value is remaining quota.
  const share = elapsed === null ? '' : `/${((mode === 'remaining' ? 1 - elapsed : elapsed) * 100).toFixed(1)}%`;
  // The marker takes the pace's own colour, which the percent band may outrank.
  const marker = isPaceAlert(pace) ? ` ${colorize('▲', getQuotaColor(0, colors, pace))}` : '';
  return `${color}${displayPercent}%${RESET}${share}${marker}`;
}

// Thin vertical lines at the eight horizontal positions inside one cell, left to right:
// LEFT ONE EIGHTH BLOCK, VERTICAL ONE EIGHTH BLOCK-2 to -7, RIGHT ONE EIGHTH BLOCK.
const MARKER_GLYPHS = ['▏', '\u{1FB70}', '\u{1FB71}', '\u{1FB72}', '\u{1FB73}', '\u{1FB74}', '\u{1FB75}', '▕'];
// Left-aligned partial blocks for a cell filled one to seven eighths.
const FILL_EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];
// The empty part of a marked bar is drawn as a background, so the marker cell matches its neighbours.
const TRACK = '\x1b[48;5;237m';
const TRACK_LINE = '\x1b[38;5;237m';

/** The background form of a foreground colour escape, or '' for one without it (`dim`). */
function toBackground(fg: string): string {
  const code = /^\x1b\[(3[0-7]|9[0-7]|38;[0-9;]+)m$/.exec(fg)?.[1];
  if (!code) return '';
  return code.startsWith('38;') ? `\x1b[48;${code.slice(3)}m` : `\x1b[${Number(code) + 10}m`;
}

/**
 * A usage bar with a thin line in the critical colour where `marker` (a share from 0 to 1) of it
 * ends. The fill and the line are both placed to an eighth of a cell, on a grey track, so the line
 * moves in small steps and its cell looks like the cells around it.
 */
function markedQuotaBar(width: number, percent: number, marker: number, color: string, line: string): string {
  const fillEighths = Math.round((percent / 100) * width * 8);
  marker = Math.min(1, Math.max(0, marker));
  const position = marker * width;
  const at = Math.min(width - 1, Math.floor(position));
  let bar = '';
  // Runs of full cells and of empty track cells are written as one escape each.
  let run: 'full' | 'track' | null = null;
  let count = 0;
  const flush = (): void => {
    if (run === 'full') bar += `${color}${'█'.repeat(count)}${RESET}`;
    if (run === 'track') bar += `${TRACK}${' '.repeat(count)}${RESET}`;
    run = null;
    count = 0;
  };
  for (let cell = 0; cell < width; cell++) {
    const covered = Math.min(8, Math.max(0, fillEighths - cell * 8));
    const kind = cell === at ? null : covered === 8 ? 'full' : covered === 0 ? 'track' : null;
    if (kind !== run) flush();
    if (kind) {
      run = kind;
      count++;
    } else if (cell === at) {
      // One cell shows one edge, the line's, so where the fill ends in it the cell is all fill or all track:
      // fill exactly when usage is past the line, so the fill may look short or long there but never on the wrong side.
      const fill = percent / 100 > marker ? toBackground(color) : '';
      // A line in the fill's own colour would vanish into it, so it is cut out in the track's grey.
      const glyphColor = fill && line === color ? TRACK_LINE : line;
      bar += `${fill || TRACK}${glyphColor}${MARKER_GLYPHS[Math.min(7, Math.floor((position - at) * 8))]}${RESET}`;
    } else {
      bar += `${TRACK}${color}${FILL_EIGHTHS[covered]}${RESET}`;
    }
  }
  flush();
  return bar;
}

/**
 * A usage bar. `marker`, a share from 0 to 1, draws a thin line where that share of the bar ends;
 * usage that fills past it is ahead of the marker.
 */
export function quotaBar(
  percent: number,
  width: number = 10,
  colors?: Partial<HudColorOverrides>,
  pace: UsagePace | null = null,
  thresholds?: QuotaThresholds,
  marker: number | null = null,
): string {
  const safeWidth = Number.isFinite(width) ? Math.max(0, Math.round(width)) : 0;
  const safePercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const color = getQuotaColor(safePercent, colors, pace, thresholds);
  if (marker !== null && Number.isFinite(marker) && safeWidth > 0) {
    return markedQuotaBar(safeWidth, safePercent, marker, color, resolveAnsi(colors?.critical, RED));
  }
  const filled = Math.round((safePercent / 100) * safeWidth);
  const empty = safeWidth - filled;
  const filledChar = colors?.barFilled ?? '█';
  const emptyChar = colors?.barEmpty ?? '░';
  return `${color}${filledChar.repeat(filled)}${DIM}${emptyChar.repeat(empty)}${RESET}`;
}

export function coloredBar(
  percent: number,
  width: number = 10,
  colors?: Partial<HudColorOverrides>,
  thresholds?: ContextThresholds,
): string {
  const safeWidth = Number.isFinite(width) ? Math.max(0, Math.round(width)) : 0;
  const safePercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const filled = Math.round((safePercent / 100) * safeWidth);
  const empty = safeWidth - filled;
  const color = getContextColor(safePercent, colors, thresholds);
  const filledChar = colors?.barFilled ?? '█';
  const emptyChar = colors?.barEmpty ?? '░';
  return `${color}${filledChar.repeat(filled)}${DIM}${emptyChar.repeat(empty)}${RESET}`;
}
