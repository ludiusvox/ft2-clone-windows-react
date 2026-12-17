import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardCopy, Scissors, ClipboardPaste } from 'lucide-react';
import { useAppConfig } from '../config/settings';

interface Props {
  currentRow: number;
}

type CellCoord = { row: number; ch: number; col: number };

type CellData = {
  note: string;
  inst: string;
  vol: string;
  eff: string;
};

// Piano key mapping (ZXC... for lower octave, QWE... for upper octave)
const PIANO_KEYS: Record<string, string> = {
  'z': 'C-4', 's': 'C#4', 'x': 'D-4', 'd': 'D#4', 'c': 'E-4', 'v': 'F-4', 'g': 'F#4', 'b': 'G-4', 'h': 'G#4', 'n': 'A-4', 'j': 'A#4', 'm': 'B-4', ',': 'C-5',
  'q': 'C-5', '2': 'C#5', 'w': 'D-5', '3': 'D#5', 'e': 'E-5', 'r': 'F-5', '5': 'F#5', 't': 'G-5', '6': 'G#5', 'y': 'A-5', '7': 'A#5', 'u': 'B-5', 'i': 'C-6'
};

export function PatternGrid({ currentRow }: Props) {
  const [config] = useAppConfig();
  const maxChannels = config.maxChannels;
  const channels = Array.from({ length: maxChannels }, (_, i) => i);
  const channelWidthClass = config.showVolumeColumn ? 'w-[140px]' : 'w-[110px]';

  // Render a nice viewport around the current row
  const startRow = Math.max(0, currentRow - 16);
  const rows = Array.from({ length: 32 }, (_, i) => startRow + i);

  // Dummy pattern data state (sparse map: "row-ch" -> CellData)
  const [patternData, setPatternData] = useState<Record<string, CellData>>({
    '0-0': { note: 'C-5', inst: '05', vol: '20', eff: '000' },
    '16-0': { note: 'C-5', inst: '05', vol: '20', eff: '000' },
    '32-0': { note: 'C-5', inst: '05', vol: '20', eff: '000' },
    '8-3': { note: 'C#5', inst: '07', vol: 'PF', eff: '901' },
    '24-3': { note: 'C#5', inst: '07', vol: 'PF', eff: '901' },
  });

  // Editor State
  const [cursor, setCursor] = useState<CellCoord>({ row: 0, ch: 0, col: 0 });
  const [selStart, setSelStart] = useState<CellCoord | null>(null);
  const [selEnd, setSelEnd] = useState<CellCoord | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  // Clamp cursor channel if maxChannels changes below current cursor
  useEffect(() => {
    setCursor(c => ({ ...c, ch: Math.min(c.ch, maxChannels - 1) }));
  }, [maxChannels]);

  // Keyboard Edit Handling
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Ignore if typing in a generic input box outside the grid
    if (document.activeElement?.tagName === 'INPUT') return;

    // Navigation
    if (e.key === 'ArrowUp') setCursor(c => ({ ...c, row: Math.max(0, c.row - 1) }));
    if (e.key === 'ArrowDown') setCursor(c => ({ ...c, row: Math.min(63, c.row + 1) }));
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
        if (c.ch < maxChannels - 1) return { ...c, ch: c.ch + 1, col: 0 };
        return c;
      });
    }

    // Editing Logic
    const key = e.key.toLowerCase();
    const cellKey = `${cursor.row}-${cursor.ch}`;
    const cell = patternData[cellKey] || { note: '---', inst: '..', vol: '..', eff: '000' };
    let edited = false;

    // Delete
    if (e.key === 'Delete') {
      if (cursor.col === 0) cell.note = '===';
      if (cursor.col === 1) cell.inst = '==';
      if (cursor.col === 2) cell.vol = '==';
      if (cursor.col === 3) cell.eff = '===';
      edited = true;
    }

    // Note Entry (Column 0)
    if (cursor.col === 0 && PIANO_KEYS[key]) {
      cell.note = PIANO_KEYS[key];
      edited = true;
    }

    // Hex Entry (Columns 1, 2, 3)
    if (cursor.col > 0 && /^[0-9a-f]$/i.test(key)) {
      const hex = key.toUpperCase();
      if (cursor.col === 1) cell.inst = (cell.inst.includes('.') ? '0' : cell.inst[1]) + hex; // Shift left
      if (cursor.col === 2) cell.vol = (cell.vol.includes('.') ? '0' : cell.vol[1]) + hex;
      if (cursor.col === 3) cell.eff = cell.eff.substring(1) + hex; // Shift 3 chars left
      edited = true;
    }

    if (edited) {
      setPatternData(prev => ({ ...prev, [cellKey]: { ...cell } }));
      // Auto-step down
      setCursor(c => ({ ...c, row: Math.min(63, c.row + 1) }));
    }
  }, [cursor, patternData, maxChannels]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Stop dragging on global mouse up & hide context menu on global click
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
    if (e.button === 0) { // Left click
      setCursor({ row, ch, col }); // Set typing cursor
      setSelStart({ row, ch, col });
      setSelEnd({ row, ch, col }); // Reset drag end to EXACTLY the start cell
      setIsDragging(true);
      setContextMenu(null);
    }
  };

  const handleCellMouseEnter = (row: number, ch: number, col: number) => {
    if (isDragging) {
      // ONLY update the drag end. If the mouse just clicked but didn't drag,
      // selStart and selEnd remain exactly equal, which means only 1 row is highlighted.
      setSelEnd({ row, ch, col });
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const performAction = (action: string) => {
    setContextMenu(null); // Hide menu

    if (!selStart || !selEnd) return;

    const minRow = Math.min(selStart.row, selEnd.row);
    const maxRow = Math.max(selStart.row, selEnd.row);
    const absStartCol = selStart.ch * 4 + selStart.col;
    const absEndCol = selEnd.ch * 4 + selEnd.col;
    const minCol = Math.min(absStartCol, absEndCol);
    const maxCol = Math.max(absStartCol, absEndCol);

    setPatternData(prev => {
      const next = { ...prev };

      // Generate a clipboard representation
      if (action === 'Cut' || action === 'Copy') {
        const clip: any[] = [];
        for (let r = minRow; r <= maxRow; r++) {
          const rowData: any[] = [];
          for (let c = minCol; c <= maxCol; c++) {
            const ch = Math.floor(c / 4);
            const col = c % 4;
            const cellKey = `${r}-${ch}`;
            // If cell exists copy it, else copy default empty data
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

        // Paste starting at the top-left of the current selection box
        for (let r = 0; r < clip.length; r++) {
          const targetRow = minRow + r;
          if (targetRow > 63) break; // Don't overflow pattern

          for (let c = 0; c < clip[r].length; c++) {
            const targetAbsCol = minCol + c;
            if (targetAbsCol > maxChannels * 4 - 1) break; // Don't overflow channels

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

    // Calculate absolute column index horizontally across all channels
    const absStartCol = selStart.ch * 4 + selStart.col;
    const absEndCol = selEnd.ch * 4 + selEnd.col;
    const minCol = Math.min(absStartCol, absEndCol);
    const maxCol = Math.max(absStartCol, absEndCol);

    const currAbsCol = ch * 4 + col;

    return row >= minRow && row <= maxRow && currAbsCol >= minCol && currAbsCol <= maxCol;
  };

  const renderSubCell = (row: number, ch: number, col: number, text: string, colorClass: string, widthClass: string) => {
    const selected = isSelected(row, ch, col);
    const isCursor = cursor.row === row && cursor.ch === ch && cursor.col === col;

    let bg = '';
    if (isCursor) bg = 'bg-accent text-white rounded-sm';
    else if (selected) bg = 'bg-accent/40 text-white rounded-sm';

    let displayText = text;
    // Fix issue where deleting left a weird equal sign or nothing
    if (!displayText) {
        if (col === 0) displayText = '---';
        else if (col === 1 || col === 2) displayText = '..';
        else if (col === 3) displayText = '000';
    }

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
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-4 relative" onContextMenu={handleContextMenu}>
      {/* Custom Context Menu */}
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

      <div className="modern-panel flex-1 flex flex-col overflow-hidden">
        {/* Scrollable Container for Header & Grid */}
        <div className="flex-1 flex flex-col overflow-x-auto">
          {/* Grid Header */}
          <div className="flex bg-panel border-b border-border h-8 items-center text-xs font-bold text-textDim uppercase tracking-wider min-w-max">
            <div className="w-12 text-center border-r border-border shrink-0">Row</div>
            {channels.map(ch => (
              <div key={ch} className={`${channelWidthClass} shrink-0 text-center border-r border-border last:border-0`}>
                Channel {ch + 1}
              </div>
            ))}
          </div>

          {/* Grid Content */}
          <div className="flex-1 flex flex-col font-mono text-sm select-none overflow-y-auto min-w-max">
            {rows.map((row) => {
              const rowHex = row.toString(16).toUpperCase().padStart(2, '0');
              const isHighlighted = row === currentRow;
              const isBeat = row % 4 === 0;
              const isMeasure = row % 16 === 0;

              let bgClass = 'bg-bg';
              if (isHighlighted) bgClass = 'bg-rowCurrent';
              else if (isMeasure) bgClass = 'bg-rowHighlight';
              else if (isBeat) bgClass = 'bg-panel';

              return (
                <div key={row} className={`flex h-6 items-center ${bgClass} ${isMeasure ? 'border-t border-border' : ''}`}>
                  {/* Row Number */}
                  <div className={`w-12 h-full text-center flex items-center justify-center border-r border-border shrink-0 ${isHighlighted ? 'text-white font-bold' : 'text-textDim'}`}>
                    {rowHex}
                  </div>

                  {/* Channels */}
                  {channels.map(ch => (
                    <div key={ch} className={`${channelWidthClass} shrink-0 h-full flex items-center border-r border-border px-2 last:border-0`}>
                      {renderCell(ch, rowHex, row)}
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
