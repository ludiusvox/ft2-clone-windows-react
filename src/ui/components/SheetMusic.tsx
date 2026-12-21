import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useAppConfig } from '../config/settings';

interface Props {
  currentRow: number;
  currentPattern: number;
  numChannels?: number;
  isPlaying?: boolean;
  midiRecording?: boolean;
}

interface RawCell {
  note: number;
  instr: number;
  vol: number;
  efx: number;
  efx_param: number;
}

// FT2 note bytes: 1..96, C-4 (middle C, MIDI 60) = 49.
// Diatonic step value: octave*7 + letterIndex (C=0,D=1,E=2,F=3,G=4,A=5,B=6).
// Sharps share the diatonic position of their natural note.
const LETTER_OF_CHROMATIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const CHROMATIC_OF_LETTER = [0, 2, 4, 5, 7, 9, 11]; // C D E F G A B

function diatonicOf(note: number): number {
  const octave = Math.floor((note - 1) / 12);
  const idx = (note - 1) % 12;
  return octave * 7 + LETTER_OF_CHROMATIC[idx];
}

function noteOfDiatonic(d: number): number {
  const octave = Math.floor(d / 7);
  const letter = d % 7;
  const idx = CHROMATIC_OF_LETTER[letter];
  return Math.max(1, Math.min(96, octave * 12 + idx + 1));
}

function isSharpChromatic(idx: number): boolean {
  return idx === 1 || idx === 3 || idx === 6 || idx === 8 || idx === 10;
}

// Staff geometry (px). Treble clef: bottom line E4, top line F5.
// Bass clef: bottom line G2, top line A3.
const LINE_GAP = 9;          // distance between adjacent staff lines
const STAFF_TOP_PAD = 14;    // space above the top line for stems/ledgers
const ROW_W = 26;            // horizontal px per pattern row
const LABEL_W = 56;          // sticky channel-label column width
const RIGHT_PAD = 24;
const BAR_ROWS = 16;         // rows per bar (matches PatternGrid measure logic)
const BEAT_ROWS = 4;         // rows per beat
const MAX_LEDGER_STEPS = 8;  // cap: how far outside the staff a staff grows for notes beyond it

type Clef = 'treble' | 'bass';

const CLEF_GLYPH: Record<Clef, string> = { treble: '\u{1D11E}', bass: '\u{1D122}' };
// Diatonic value of each clef's TOP line: treble F5, bass A3.
const TOP_LINE_DIATONIC: Record<Clef, number> = { treble: 38, bass: 26 };
// Diatonic value of each clef's MIDDLE line: treble B4, bass D3.
const MID_LINE_DIATONIC: Record<Clef, number> = { treble: 34, bass: 22 };

export function SheetMusic({ currentRow, currentPattern, numChannels = 8, isPlaying = false, midiRecording = false }: Props) {
  const [config] = useAppConfig();
  const [patternRows, setPatternRows] = useState<number>(64);
  const [rawRows, setRawRows] = useState<RawCell[][]>([]);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [clefOverrides, setClefOverrides] = useState<Record<number, Clef>>({});

  // Same fetch + poll strategy as PatternGrid: refresh on pattern change,
  // poll every 500ms while MIDI recording so live notes appear.
  const fetchPatternData = useCallback(async () => {
    try {
      const rows = await invoke<number>('get_pattern_num_rows', { patt: currentPattern });
      if (rows > 0) setPatternRows(rows);
      const data = await invoke<RawCell[][]>('get_pattern_data', { patt: currentPattern });
      setRawRows(data);
    } catch (err) {
      console.error('SheetMusic: failed to fetch pattern data:', err);
    }
  }, [currentPattern]);

  useEffect(() => {
    fetchPatternData();
  }, [fetchPatternData, currentPattern]);

  useEffect(() => {
    if (!midiRecording) return;
    const id = setInterval(() => { fetchPatternData(); }, 500);
    return () => clearInterval(id);
  }, [midiRecording, fetchPatternData]);

  // Number of staves shown: compact default, expandable to 32 (channel max).
  const baseChannelCount = Math.min(32, Math.max(numChannels || 8, config.maxChannels || 0, 8));
  const staffCount = expanded ? 32 : Math.min(baseChannelCount, 32);

  // Per-channel note summary for auto clef selection.
  const channelNotes = useMemo(() => {
    const notes: number[][] = Array.from({ length: staffCount }, () => []);
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      for (let ch = 0; ch < Math.min(staffCount, row.length); ch++) {
        const n = row[ch]?.note ?? 0;
        if (n >= 1 && n <= 96) notes[ch].push(n);
      }
    }
    return notes;
  }, [rawRows, staffCount]);

  const clefFor = useCallback((ch: number): Clef => {
    if (clefOverrides[ch] !== undefined) return clefOverrides[ch];
    const notes = channelNotes[ch] || [];
    if (notes.length === 0) return 'treble';
    const avg = notes.reduce((s, n) => s + diatonicOf(n), 0) / notes.length;
    // Notes centered at/above middle C (C4 = diatonic 28) -> treble, else bass.
    return avg >= 28 ? 'treble' : 'bass';
  }, [clefOverrides, channelNotes]);

  // Per-staff vertical pads: a staff grows so notes outside it (e.g. upper-
  // octave notes above the treble staff) are never clipped. Capped at
  // MAX_LEDGER_STEPS so one extreme note can't blow the row height up.
  const staffPads = useMemo(() => {
    const pads: { top: number; bottom: number }[] = [];
    for (let ch = 0; ch < 32; ch++) {
      const clef = clefFor(ch);
      const topD = TOP_LINE_DIATONIC[clef];
      const bottomD = topD - 8;
      let above = 0, below = 0;
      const notes = channelNotes[ch] || [];
      for (const n of notes) {
        const d = diatonicOf(n);
        if (d - topD > above) above = d - topD;
        if (bottomD - d > below) below = bottomD - d;
      }
      above = Math.min(above, MAX_LEDGER_STEPS);
      below = Math.min(below, MAX_LEDGER_STEPS);
      pads.push({
        top: STAFF_TOP_PAD + above * (LINE_GAP / 2),
        bottom: STAFF_TOP_PAD + 10 + below * (LINE_GAP / 2),
      });
    }
    return pads;
  }, [clefFor, channelNotes]);

  const toggleClef = useCallback((ch: number) => {
    setClefOverrides(prev => {
      const auto = clefFor(ch);
      const next: Clef = auto === 'treble' ? 'bass' : 'treble';
      return { ...prev, [ch]: next };
    });
  }, [clefFor]);

  // Click a staff position -> enter that note into the pattern cell.
  const handleStaffClick = useCallback(async (e: React.MouseEvent<SVGSVGElement>, ch: number) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const row = Math.floor(x / ROW_W);
    if (row < 0 || row >= patternRows) return;
    const clef = clefFor(ch);
    const topD = TOP_LINE_DIATONIC[clef];
    // y -> diatonic: top line is at the staff's top pad, each line gap = 2 diatonic steps.
    const d = topD - Math.round((y - (staffPads[ch]?.top ?? STAFF_TOP_PAD)) / (LINE_GAP / 2));
    const note = noteOfDiatonic(d);
    // Preserve existing instrument/volume/effect on the cell; only replace the note.
    let instr = 0, vol = 0, efx = 0, efxParam = 0;
    try {
      const existing = await invoke<RawCell>('get_pattern_cell', { patt: currentPattern, row, ch });
      instr = existing.instr; vol = existing.vol; efx = existing.efx; efxParam = existing.efx_param;
    } catch {
      // Cell read failed; enter with defaults.
    }
    try {
      await invoke('set_pattern_cell', {
        patt: currentPattern, row, ch, note, instr, vol, efx, efxParam,
      });
    } catch (err) {
      console.error('SheetMusic: set_pattern_cell failed:', err);
    }
    fetchPatternData();
  }, [currentPattern, patternRows, clefFor, staffPads, fetchPatternData]);

  // Right-click a staff -> clear the note in that cell.
  const handleStaffContextMenu = useCallback(async (e: React.MouseEvent<SVGSVGElement>, ch: number) => {
    e.preventDefault();
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const row = Math.floor((e.clientX - rect.left) / ROW_W);
    if (row < 0 || row >= patternRows) return;
    try {
      const existing = await invoke<RawCell>('get_pattern_cell', { patt: currentPattern, row, ch });
      await invoke('set_pattern_cell', {
        patt: currentPattern, row, ch, note: 0, instr: existing.instr, vol: existing.vol, efx: existing.efx, efxParam: existing.efx_param,
      });
    } catch (err) {
      console.error('SheetMusic: clear cell failed:', err);
    }
    fetchPatternData();
  }, [currentPattern, patternRows, fetchPatternData]);

  const contentWidth = LABEL_W + patternRows * ROW_W + RIGHT_PAD;

  const renderStaff = (ch: number) => {
    const clef = clefFor(ch);
    const topD = TOP_LINE_DIATONIC[clef];
    const midD = MID_LINE_DIATONIC[clef];
    // Content-driven margins: this staff grows so notes outside it are visible.
    const topPad = staffPads[ch]?.top ?? STAFF_TOP_PAD;
    const botPad = staffPads[ch]?.bottom ?? (STAFF_TOP_PAD + 10);
    const rowH = topPad + 4 * LINE_GAP + botPad;
    const yOf = (d: number) => topPad + (topD - d) * (LINE_GAP / 2);

    const svgWidth = contentWidth - LABEL_W;
    const staffLines = [0, 1, 2, 3, 4].map(i => (
      <line key={`sl-${i}`} x1={0} y1={topPad + i * LINE_GAP} x2="100%" y2={topPad + i * LINE_GAP}
        className="stroke-border" strokeWidth={1} />
    ));

    // Bar lines every BAR_ROWS, faint beat lines every BEAT_ROWS.
    const barCount = Math.ceil(patternRows / BAR_ROWS);
    const barLines = Array.from({ length: barCount + 1 }, (_, i) => {
      const x = i * BAR_ROWS * ROW_W;
      return <line key={`bar-${i}`} x1={x} y1={topPad - 6} x2={x} y2={topPad + 4 * LINE_GAP + 6}
        className="stroke-border" strokeWidth={i === 0 ? 1.5 : 1} />;
    });
    const beatLines = Array.from({ length: Math.floor(patternRows / BEAT_ROWS) }, (_, i) => {
      const boundary = (i + 1) * BEAT_ROWS;
      if (boundary % BAR_ROWS === 0) return null; // bar line already drawn there
      const x = boundary * ROW_W;
      return <line key={`beat-${i}`} x1={x} y1={topPad} x2={x} y2={topPad + 4 * LINE_GAP}
        className="stroke-border" strokeWidth={0.5} opacity={0.5} />;
    });

    // Note heads, stems, ledger lines, sharps.
    const noteEls: React.ReactNode[] = [];
    for (let r = 0; r < patternRows; r++) {
      const cell = rawRows[r]?.[ch];
      const n = cell?.note ?? 0;
      if (n < 1 || n > 96) continue;
      const d = diatonicOf(n);
      const x = r * ROW_W + ROW_W / 2;
      const y = yOf(d);
      const stemUp = d < midD;
      const sharp = isSharpChromatic((n - 1) % 12);

      // Ledger lines: only at even diatonic offsets outside the staff
      // (bottom line of both clefs sits on an even diatonic value).
      const bottomLineD = topD - 8; // 5 lines = 8 diatonic steps span
      if (d < bottomLineD && (d % 2) === (bottomLineD % 2)) {
        for (let ld = bottomLineD - 2; ld >= d; ld -= 2) {
          noteEls.push(<line key={`led-${r}`} x1={x - 7} y1={yOf(ld)} x2={x + 7} y2={yOf(ld)} className="stroke-textDim" strokeWidth={1} />);
        }
      } else if (d > topD && (d % 2) === (topD % 2)) {
        for (let ld = topD + 2; ld <= d; ld += 2) {
          noteEls.push(<line key={`led-${r}`} x1={x - 7} y1={yOf(ld)} x2={x + 7} y2={yOf(ld)} className="stroke-textDim" strokeWidth={1} />);
        }
      }

      const stemLen = 3.5 * LINE_GAP;
      const stemX = stemUp ? x + 4.5 : x - 4.5;
      noteEls.push(
        <g key={`note-${r}`}>
          {sharp && (
            <text x={x - 13} y={y + 3.5} fontSize={11} className="fill-textDim"
              style={{ fontFamily: "'Segoe UI Symbol', 'Segoe UI Variable', sans-serif" }}>♯</text>
          )}
          <line x1={stemX} y1={y} x2={stemX} y2={stemUp ? y - stemLen : y + stemLen}
            className="stroke-note" strokeWidth={1.4} />
          <ellipse cx={x} cy={y} rx={4.4} ry={3.1} transform={`rotate(-20 ${x} ${y})`}
            className="fill-note" />
        </g>
      );
    }

    // Playback cursor column.
    const cursorX = isPlaying ? currentRow * ROW_W + ROW_W / 2 : 0;

    return (
      <div key={ch} className="flex items-stretch border-b border-border/40 hover:bg-panel/40 transition-colors"
        style={{ height: rowH }}>
        <div
          className="sticky left-0 z-10 flex flex-col items-center justify-center w-14 bg-panel border-r border-border text-[10px] font-mono text-textDim select-none shrink-0 cursor-pointer hover:bg-border/30 transition-colors"
          onClick={() => toggleClef(ch)}
          title="Click to toggle treble/bass clef for this staff"
        >
          <span className="text-text" style={{ fontFamily: "'Segoe UI Symbol', 'Segoe UI Variable', sans-serif", fontSize: 26, lineHeight: '26px' }}>
            {CLEF_GLYPH[clef]}
          </span>
          <span className="leading-none mt-0.5">{config.channelNumbering ? `Ch ${ch + 1}` : `Ch ${String(ch + 1).padStart(2, '0')}`}</span>
        </div>
        <svg
          className="flex-1 cursor-crosshair"
          width={svgWidth}
          height={rowH}
          onClick={(e) => handleStaffClick(e, ch)}
          onContextMenu={(e) => handleStaffContextMenu(e, ch)}
        >
          {staffLines}
          {beatLines}
          {barLines}
          {noteEls}
          {isPlaying && (
            <line x1={cursorX} y1={0} x2={cursorX} y2={rowH}
              className="stroke-accent" strokeWidth={1.5} opacity={0.9} />
          )}
        </svg>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-3 gap-2 select-none">
      {/* Header bar */}
      <div className="flex items-center justify-between bg-panel border border-border px-2 py-1 rounded text-xs select-none">
        <div className="flex items-center gap-2">
          <span className="text-textDim font-bold text-[10px] uppercase tracking-wider">Sheet</span>
          {/* Expandable switch: compact channel staves <-> all 32 lines */}
          <label className="relative inline-flex items-center cursor-pointer" title="Expand sheet music to 32 lines (one staff per channel)">
            <input type="checkbox" className="sr-only peer" checked={expanded}
              onChange={(e) => setExpanded(e.target.checked)} />
            <div className="w-7 h-4 bg-black border border-border rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-textDim after:border-border after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-orange-600 peer-checked:after:bg-white"></div>
          </label>
          <span className="text-textDim font-mono text-[11px]">
            {staffCount} lines
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="text-textDim">PAT <strong className="text-accent font-bold">{currentPattern.toString(16).toUpperCase().padStart(2, '0')}</strong></span>
          <span className="text-border">|</span>
          <span className="text-textDim">
            {isPlaying ? (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block"></span>
                ROW <strong className="text-white font-bold">{currentRow.toString().padStart(2, '0')}</strong>
              </span>
            ) : (
              <span>Rows <strong className="text-text">{patternRows}</strong></span>
            )}
          </span>
          <span className="text-border">|</span>
          <span className="text-textDim text-[10px]">Click staff: enter note · Right-click: clear · Click clef: toggle treble/bass</span>
        </div>
      </div>

      {/* Staves */}
      <div className="modern-panel flex-1 min-h-0 overflow-auto">
        <div style={{ width: contentWidth, minWidth: '100%' }}>
          {Array.from({ length: staffCount }, (_, ch) => renderStaff(ch))}
        </div>
        {staffCount === 0 && (
          <div className="p-4 text-textDim text-xs">No channels.</div>
        )}
      </div>
    </div>
  );
}