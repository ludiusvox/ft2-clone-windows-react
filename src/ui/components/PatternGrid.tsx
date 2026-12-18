import React, { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ClipboardCopy, Scissors, ClipboardPaste, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAppConfig } from '../config/settings';

interface Props {
  currentRow: number;
  currentPattern: number;
  numChannels?: number;
  isPlaying?: boolean;
}

type CellCoord = { row: number; ch: number; col: number };

export type CellData = {
  note: string;
  inst: string;
  vol: string;
  eff: string;
};

interface RawCell {
  note: number;
  instr: number;
  vol: number;
  efx: number;
  efx_param: number;
}

export function formatNote(note: number): string {
  if (note === 0) return '---';
  if (note === 97) return '===';
  if (note < 1 || note > 96) return '---';
  const octave = Math.floor((note - 1) / 12);
  const noteIdx = (note - 1) % 12;
  const names = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  return `${names[noteIdx]}${octave}`;
}

export function formatInstr(instr: number): string {
  if (instr === 0) return '..';
  return instr.toString(16).toUpperCase().padStart(2, '0');
}

export function formatVol(vol: number): string {
  if (vol === 0) return '..';
  return vol.toString(16).toUpperCase().padStart(2, '0');
}

export function formatEfx(efx: number, efxParam: number): string {
  if (efx === 0 && efxParam === 0) return '000';
  const efxChar = efx.toString(16).toUpperCase();
  const paramHex = efxParam.toString(16).toUpperCase().padStart(2, '0');
  return `${efxChar}${paramHex}`;
}

// Piano key mapping (ZXC... for lower octave, QWE... for upper octave)
const PIANO_KEYS: Record<string, string> = {
  'z': 'C-4', 's': 'C#4', 'x': 'D-4', 'd': 'D#4', 'c': 'E-4', 'v': 'F-4', 'g': 'F#4', 'b': 'G-4', 'h': 'G#4', 'n': 'A-4', 'j': 'A#4', 'm': 'B-4', ',': 'C-5',
  'q': 'C-5', '2': 'C#5', 'w': 'D-5', '3': 'D#5', 'e': 'E-5', 'r': 'F-5', '5': 'F#5', 't': 'G-5', '6': 'G#5', 'y': 'A-5', '7': 'A#5', 'u': 'B-5', 'i': 'C-6'
};

export function PatternGrid({ currentRow, currentPattern, numChannels: propNumChannels, isPlaying = false }: Props) {
  const [config] = useAppConfig();

  // Support up to 32 channels or config setting
  const totalChannelsCount = Math.min(32, Math.max(propNumChannels || 8, config.maxChannels, 8));
  const channels = Array.from({ length: totalChannelsCount }, (_, i) => i);
  const channelWidthClass = config.showVolumeColumn ? 'w-[140px]' : 'w-[110px]';
  const channelWidthPx = config.showVolumeColumn ? 140 : 110;

  const [patternNumRows, setPatternNumRows] = useState<number>(64);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Render all rows in pattern
  const rows = Array.from({ length: patternNumRows }, (_, i) => i);

  const [patternData, setPatternData] = useState<Record<string, CellData>>({});

  // Fetch real pattern data & num rows from Rust backend whenever currentPattern changes
  const fetchPatternData = useCallback(async () => {
    try {
      const numRows = await invoke<number>('get_pattern_num_rows', { patt: currentPattern });
      if (numRows > 0) setPatternNumRows(numRows);

      const rawRows = await invoke<RawCell[][]>('get_pattern_data', { patt: currentPattern });
      const newMap: Record<string, CellData> = {};
      rawRows.forEach((rowCells, rIdx) => {
        rowCells.forEach((cell, cIdx) => {
          if (cell.note > 0 || cell.instr > 0 || cell.vol > 0 || cell.efx > 0 || cell.efx_param > 0) {
            newMap[`${rIdx}-${cIdx}`] = {
              note: formatNote(cell.note),
              inst: formatInstr(cell.instr),
              vol: formatVol(cell.vol),
              eff: formatEfx(cell.efx, cell.efx_param)
            };
          }
        });
      });
      setPatternData(newMap);
    } catch (err) {
      console.error('Failed to fetch pattern data:', err);
    }
  }, [currentPattern]);

  useEffect(() => {
    fetchPatternData();
  }, [fetchPatternData, currentPattern]);

  const horizontalScrollRef = useRef<HTMLDivElement>(null);

  // Editor State
  const [cursor, setCursor] = useState<CellCoord>({ row: 0, ch: 0, col: 0 });
  const [selStart, setSelStart] = useState<CellCoord | null>(null);
  const [selEnd, setSelEnd] = useState<CellCoord | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const effectiveRow = isPlaying ? currentRow : cursor.row;

  // Sync cursor to currentRow when playing or when currentRow changes from backend
  useEffect(() => {
    setCursor(c => ({ ...c, row: currentRow }));
  }, [currentRow]);

  // Keep effectiveRow visible in pattern view (centered during playback, or scrolled when cursor moves)
  useEffect(() => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const rowEl = document.getElementById(`pattern-row-${effectiveRow}`);
    if (rowEl) {
      const targetTop = rowEl.offsetTop;
      const containerHeight = container.clientHeight;
      if (isPlaying) {
        container.scrollTop = targetTop - containerHeight / 2 + 12;
      } else {
        const targetBottom = targetTop + 24;
        if (targetTop < container.scrollTop) {
          container.scrollTop = targetTop;
        } else if (targetBottom > container.scrollTop + containerHeight) {
          container.scrollTop = targetBottom - containerHeight;
        }
      }
    }
  }, [effectiveRow, isPlaying]);

  useEffect(() => {
    setCursor(c => ({ ...c, ch: Math.min(c.ch, totalChannelsCount - 1) }));
  }, [totalChannelsCount]);

  // Auto-scroll horizontally when cursor.ch moves off-screen
  useEffect(() => {
    if (!horizontalScrollRef.current) return;
    const container = horizontalScrollRef.current;
    const rowHeaderWidth = 48; // w-12 is 48px
    const targetLeft = rowHeaderWidth + cursor.ch * channelWidthPx;
    const targetRight = targetLeft + channelWidthPx;

    if (targetLeft < container.scrollLeft + rowHeaderWidth) {
      container.scrollLeft = Math.max(0, targetLeft - rowHeaderWidth);
    } else if (targetRight > container.scrollLeft + container.clientWidth) {
      container.scrollLeft = targetRight - container.clientWidth;
    }
  }, [cursor.ch, channelWidthPx]);

  const scrollToChannel = (chIdx: number) => {
    if (!horizontalScrollRef.current) return;
    const rowHeaderWidth = 48;
    horizontalScrollRef.current.scrollLeft = chIdx * channelWidthPx;
  };

  // Keyboard Edit Handling
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (document.activeElement?.tagName === 'INPUT') return;

    if (e.key === 'ArrowUp') setCursor(c => ({ ...c, row: Math.max(0, c.row - 1) }));
    if (e.key === 'ArrowDown') setCursor(c => ({ ...c, row: Math.min(patternNumRows - 1, c.row + 1) }));
    if (e.key === 'ArrowLeft') {
      setCursor(c => {
        if (c.col > 0) return { ...c, col: c.col - 1 };
        if (c.ch > 0) return { ...c, ch: c.ch - 1, col: 3 };
        return c;
      });
    }
    if (e.key === 'ArrowRight') {
      setCursor(c => {
        if (c.col < 3) return { ...c, col: c.col + 1 };
        if (c.ch < totalChannelsCount - 1) return { ...c, ch: c.ch + 1, col: 0 };
        return c;
      });
    }

    const key = e.key.toLowerCase();
    const cellKey = `${cursor.row}-${cursor.ch}`;
    const cell = patternData[cellKey] || { note: '---', inst: '..', vol: '..', eff: '000' };
    let edited = false;

    if (e.key === 'Delete') {
      if (cursor.col === 0) cell.note = '===';
      if (cursor.col === 1) cell.inst = '==';
      if (cursor.col === 2) cell.vol = '==';
      if (cursor.col === 3) cell.eff = '===';
      edited = true;
    }

    if (cursor.col === 0 && PIANO_KEYS[key]) {
      cell.note = PIANO_KEYS[key];
      edited = true;
    }

    if (cursor.col > 0 && /^[0-9a-f]$/i.test(key)) {
      const hex = key.toUpperCase();
      if (cursor.col === 1) cell.inst = (cell.inst.includes('.') ? '0' : cell.inst[1]) + hex;
      if (cursor.col === 2) cell.vol = (cell.vol.includes('.') ? '0' : cell.vol[1]) + hex;
      if (cursor.col === 3) cell.eff = cell.eff.substring(1) + hex;
      edited = true;
    }

    if (edited) {
      setPatternData(prev => ({ ...prev, [cellKey]: { ...cell } }));

      const noteMap: Record<string, number> = {
        '---': 0, '===': 97
      };
      let rawNote = 0;
      if (cell.note === '===') rawNote = 97;
      else if (cell.note !== '---') {
        const noteNames = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
        const name = cell.note.substring(0, 2);
        const oct = parseInt(cell.note[2]);
        const noteIdx = noteNames.indexOf(name);
        if (noteIdx !== -1 && !isNaN(oct)) {
          rawNote = oct * 12 + noteIdx + 1;
        }
      }

      const rawInst = cell.inst === '..' || cell.inst === '==' ? 0 : parseInt(cell.inst, 16);
      const rawVol = cell.vol === '..' || cell.vol === '==' ? 0 : parseInt(cell.vol, 16);
      const rawEff = cell.eff === '000' || cell.eff === '===' ? 0 : parseInt(cell.eff[0], 16);
      const rawEffParam = cell.eff === '000' || cell.eff === '===' ? 0 : parseInt(cell.eff.substring(1), 16);

      invoke('set_pattern_cell', {
        patt: currentPattern,
        row: cursor.row,
        ch: cursor.ch,
        note: rawNote,
        instr: isNaN(rawInst) ? 0 : rawInst,
        vol: isNaN(rawVol) ? 0 : rawVol,
        efx: isNaN(rawEff) ? 0 : rawEff,
        efxParam: isNaN(rawEffParam) ? 0 : rawEffParam
      });

      setCursor(c => ({ ...c, row: Math.min(patternNumRows - 1, c.row + 1) }));
    }
  }, [cursor, patternData, totalChannelsCount, patternNumRows, currentPattern]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    const handleMouseUp = () => setIsDragging(false);
    const handleClick = () => setContextMenu(null);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('click', handleClick);
    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('click', handleClick);
    };
  }, []);

  const handleCellMouseDown = (e: React.MouseEvent, row: number, ch: number, col: number) => {
    if (e.button === 0) {
      setCursor({ row, ch, col });
      setSelStart({ row, ch, col });
      setSelEnd({ row, ch, col });
      setIsDragging(true);
      setContextMenu(null);
    }
  };

  const handleCellMouseEnter = (row: number, ch: number, col: number) => {
    if (isDragging) {
      setSelEnd({ row, ch, col });
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const performAction = (action: string) => {
    setContextMenu(null);
    if (!selStart || !selEnd) return;

    const minRow = Math.min(selStart.row, selEnd.row);
    const maxRow = Math.max(selStart.row, selEnd.row);
    const absStartCol = selStart.ch * 4 + selStart.col;
    const absEndCol = selEnd.ch * 4 + selEnd.col;
    const minCol = Math.min(absStartCol, absEndCol);
    const maxCol = Math.max(absStartCol, absEndCol);

    setPatternData(prev => {
      const next = { ...prev };

      if (action === 'Cut' || action === 'Copy') {
        const clip: any[] = [];
        for (let r = minRow; r <= maxRow; r++) {
          const rowData: any[] = [];
          for (let c = minCol; c <= maxCol; c++) {
            const ch = Math.floor(c / 4);
            const col = c % 4;
            const cellKey = `${r}-${ch}`;
            const cell = next[cellKey] ? { ...next[cellKey] } : { note: '---', inst: '..', vol: '..', eff: '000' };

            if (col === 0) rowData.push(cell.note);
            if (col === 1) rowData.push(cell.inst);
            if (col === 2) rowData.push(cell.vol);
            if (col === 3) rowData.push(cell.eff);

            if (action === 'Cut') {
              if (!next[cellKey]) next[cellKey] = { note: '---', inst: '..', vol: '..', eff: '000' };
              if (col === 0) next[cellKey].note = '===';
              if (col === 1) next[cellKey].inst = '==';
              if (col === 2) next[cellKey].vol = '==';
              if (col === 3) next[cellKey].eff = '===';
            }
          }
          clip.push(rowData);
        }
        (window as any).__ft2_clipboard = clip;
      }

      if (action === 'Paste') {
        const clip = (window as any).__ft2_clipboard;
        if (!clip) return prev;

        for (let r = 0; r < clip.length; r++) {
          const targetRow = minRow + r;
          if (targetRow > patternNumRows - 1) break;

          for (let c = 0; c < clip[r].length; c++) {
            const targetAbsCol = minCol + c;
            if (targetAbsCol > totalChannelsCount * 4 - 1) break;

            const ch = Math.floor(targetAbsCol / 4);
            const col = targetAbsCol % 4;
            const cellKey = `${targetRow}-${ch}`;

            if (!next[cellKey]) next[cellKey] = { note: '---', inst: '..', vol: '..', eff: '000' };

            if (col === 0) next[cellKey].note = clip[r][c];
            if (col === 1) next[cellKey].inst = clip[r][c];
            if (col === 2) next[cellKey].vol = clip[r][c];
            if (col === 3) next[cellKey].eff = clip[r][c];
          }
        }
      }

      return next;
    });
  };

  const isSelected = (row: number, ch: number, col: number) => {
    if (!selStart || !selEnd) return false;
    const minRow = Math.min(selStart.row, selEnd.row);
    const maxRow = Math.max(selStart.row, selEnd.row);

    const absStartCol = selStart.ch * 4 + selStart.col;
    const absEndCol = selEnd.ch * 4 + selEnd.col;
    const minCol = Math.min(absStartCol, absEndCol);
    const maxCol = Math.max(absStartCol, absEndCol);

    const currAbsCol = ch * 4 + col;

    return row >= minRow && row <= maxRow && currAbsCol >= minCol && currAbsCol <= maxCol;
  };

  const renderSubCell = (row: number, ch: number, col: number, text: string, colorClass: string, widthClass: string) => {
    const selected = isSelected(row, ch, col);
    const isCursor = !isPlaying && (cursor.row === row && cursor.ch === ch && cursor.col === col);

    let bg = '';
    if (isCursor) bg = 'bg-accent text-white rounded-sm';
    else if (selected) bg = 'bg-accent/40 text-white rounded-sm';

    let displayText = text;
    if (!displayText) {
      if (col === 0) displayText = '---';
      else if (col === 1 || col === 2) displayText = '..';
      else if (col === 3) displayText = '000';
    }

    if (!config.showZeroes) {
      if (displayText === '..') displayText = '  ';
      else if (displayText === '000') displayText = '   ';
    }

    // When playing, the parent row container handles the solid bar background
    return (
      <span
        className={`${widthClass} ${bg || colorClass} cursor-text select-none inline-block border border-transparent ${isCursor ? 'animate-pulse' : ''}`}
        onMouseDown={(e) => handleCellMouseDown(e, row, ch, col)}
        onMouseEnter={() => handleCellMouseEnter(row, ch, col)}
      >
        {displayText}
      </span>
    );
  };

  const renderCell = (ch: number, rowHex: string, rowIdx: number) => {
    const cellKey = `${rowIdx}-${ch}`;
    const data = patternData[cellKey];

    if (data) {
      return (
        <>
          {renderSubCell(rowIdx, ch, 0, data.note, 'text-note', 'w-8')}
          {renderSubCell(rowIdx, ch, 1, data.inst, 'text-inst', 'w-5 pl-1')}
          {config.showVolumeColumn && renderSubCell(rowIdx, ch, 2, data.vol, 'text-vol', 'w-7 pl-1')}
          {renderSubCell(rowIdx, ch, 3, data.eff, 'text-textDim', 'w-10 pl-1 text-right')}
        </>
      );
    }

    return (
      <>
        {renderSubCell(rowIdx, ch, 0, '---', 'text-border', 'w-8')}
        {renderSubCell(rowIdx, ch, 1, '..', 'text-border', 'w-5 pl-1')}
        {config.showVolumeColumn && renderSubCell(rowIdx, ch, 2, '..', 'text-border', 'w-7 pl-1')}
        {renderSubCell(rowIdx, ch, 3, '000', 'text-border', 'w-10 pl-1 text-right')}
      </>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-3 gap-2 relative" onContextMenu={handleContextMenu}>
      {/* Top Channel Bank & Status Navigation Bar */}
      <div className="flex items-center justify-between bg-panel border border-border px-2 py-1 rounded text-xs select-none">
        <div className="flex items-center gap-1">
          <span className="text-textDim font-bold text-[10px] uppercase tracking-wider mr-1">Bank:</span>
          <button
            className="modern-btn text-[11px] !px-2 !py-0.5"
            onClick={() => scrollToChannel(0)}
          >
            Ch 1-8
          </button>
          <button
            className="modern-btn text-[11px] !px-2 !py-0.5"
            onClick={() => scrollToChannel(8)}
          >
            Ch 9-16
          </button>
          {totalChannelsCount > 16 && (
            <button
              className="modern-btn text-[11px] !px-2 !py-0.5"
              onClick={() => scrollToChannel(16)}
            >
              Ch 17-24
            </button>
          )}
          {totalChannelsCount > 24 && (
            <button
              className="modern-btn text-[11px] !px-2 !py-0.5"
              onClick={() => scrollToChannel(24)}
            >
              Ch 25-32
            </button>
          )}
        </div>

        {/* Prominent Row, Pattern & Channel Status Indicator */}
        <div className="flex items-center gap-2 font-mono text-[11px] bg-black border border-border px-2.5 py-0.5 rounded shadow-inner">
          <span className="text-textDim">PAT <strong className="text-accent font-bold">{currentPattern.toString(16).toUpperCase().padStart(2, '0')}</strong></span>
          <span className="text-border">|</span>
          {isPlaying ? (
            <span className="text-textDim flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block" title="Playing"></span>
              CURRENT ROW <strong className="text-white font-bold">{currentRow.toString().padStart(2, '0')}</strong>
              <span className="text-textDim text-[10px]">({currentRow.toString(16).toUpperCase().padStart(2, '0')}h/{patternNumRows.toString(16).toUpperCase().padStart(2, '0')}h)</span>
            </span>
          ) : (
            <span className="text-textDim">
              EDIT ROW <strong className="text-white font-bold">{cursor.row.toString().padStart(2, '0')}</strong>
              <span className="text-textDim text-[10px]">({cursor.row.toString(16).toUpperCase().padStart(2, '0')}h/{patternNumRows.toString(16).toUpperCase().padStart(2, '0')}h)</span>
            </span>
          )}
          <span className="text-border">|</span>
          <span className="text-textDim">EDIT CH <strong className="text-note font-bold">{(cursor.ch + 1).toString().padStart(2, '0')}</strong></span>
        </div>

        <div className="flex items-center gap-1 font-mono text-[11px]">
          <button
            className="modern-btn !p-1 flex items-center gap-0.5"
            onClick={() => scrollToChannel(Math.max(0, cursor.ch - 8))}
            title="Jump 8 Channels Left"
          >
            <ChevronLeft size={12} /> Prev 8
          </button>
          <button
            className="modern-btn !p-1 flex items-center gap-0.5"
            onClick={() => scrollToChannel(Math.min(totalChannelsCount - 1, cursor.ch + 8))}
            title="Jump 8 Channels Right"
          >
            Next 8 <ChevronRight size={12} />
          </button>
        </div>
      </div>

      {contextMenu && (
        <div
          className="fixed z-50 bg-panel border border-border shadow-2xl rounded-md flex flex-col py-1 text-sm text-text font-sans"
          style={{ top: contextMenu.y, left: contextMenu.x, minWidth: 150 }}
        >
          <button className="px-4 py-2 hover:bg-accent/50 text-left flex items-center gap-3 transition-colors" onClick={() => performAction('Cut')}>
            <Scissors size={14} className="text-textDim"/> Cut
          </button>
          <button className="px-4 py-2 hover:bg-accent/50 text-left flex items-center gap-3 transition-colors" onClick={() => performAction('Copy')}>
            <ClipboardCopy size={14} className="text-textDim"/> Copy
          </button>
          <button className="px-4 py-2 hover:bg-accent/50 text-left flex items-center gap-3 transition-colors" onClick={() => performAction('Paste')}>
            <ClipboardPaste size={14} className="text-textDim"/> Paste
          </button>
        </div>
      )}

      <div className="modern-panel flex-1 min-h-0 flex flex-col overflow-hidden">
        <div ref={horizontalScrollRef} className="flex-1 min-h-0 flex flex-col overflow-x-auto">
          {/* Grid Header */}
          <div className="flex bg-panel border-b border-border h-8 items-center text-xs font-bold text-textDim uppercase tracking-wider min-w-max shrink-0">
            <div className="sticky left-0 z-20 w-12 text-center border-r border-border shrink-0 bg-panel text-white font-bold shadow-md">
              Row
            </div>
            {channels.map(ch => (
              <div key={ch} className={`${channelWidthClass} shrink-0 text-center border-r border-border last:border-0`}>
                {config.channelNumbering ? `Channel ${ch + 1}` : `Ch ${ch + 1}`}
              </div>
            ))}
          </div>

          {/* Grid Content */}
          <div
            ref={scrollContainerRef}
            className="flex-1 min-h-0 flex flex-col font-mono text-sm select-none overflow-y-auto min-w-max relative"
          >
            {rows.map((row) => {
              const displayRow = config.hexLineNumbers
                ? row.toString(16).toUpperCase().padStart(2, '0')
                : row.toString(10).padStart(2, '0');
              const isHighlighted = row === effectiveRow;
              const isBeat = row % 4 === 0;
              const isMeasure = row % 16 === 0;

              let bgClass = 'bg-bg';
              if (isHighlighted && isPlaying) {
                // Playback cursor: solid horizontal highlight line spanning the entire row
                bgClass = 'bg-accent/80 border-y border-accent shadow-sm';
              } else if (isHighlighted) {
                bgClass = 'bg-accent/25 border-y border-accent/60 font-bold shadow-sm';
              } else if (isMeasure) bgClass = 'bg-rowHighlight';
              else if (isBeat) bgClass = 'bg-panel';

              return (
                <div
                  key={row}
                  id={`pattern-row-${row}`}
                  className={`flex h-6 items-center ${bgClass} ${isMeasure && !isHighlighted ? 'border-t border-border' : ''}`}
                >
                  <div className={`sticky left-0 z-20 w-12 h-full text-center flex items-center justify-center border-r border-border shrink-0 ${isHighlighted ? 'text-white font-bold bg-accent shadow-md' : 'text-textDim bg-panel'}`}>
                    {displayRow}
                  </div>

                  {channels.map(ch => (
                    <div key={ch} className={`${channelWidthClass} shrink-0 h-full flex items-center border-r border-border px-2 last:border-0`}>
                      {renderCell(ch, displayRow, row)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
