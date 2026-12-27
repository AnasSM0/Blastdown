import { isGameOver } from "./gameOver";
import type { GridCell, HandPiece } from "./gameTypes";
import { clearLines } from "./lineClearing";

/** The rows and columns a continue clears. */
export type BlastLines = { rows: number[]; columns: number[] };

function filled(cell: GridCell): number {
  return cell.kind === "empty" ? 0 : 1;
}

/** Order line indexes by how many filled cells each has, fullest first; a tie
 *  goes to the lower index. */
function rankByCount(counts: readonly number[]): number[] {
  return counts
    .map((count, index) => ({ count, index }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map(({ index }) => index);
}

/** Rows and columns ranked fullest first on `grid` (every non-empty cell
 *  counts, rubble included); ties: lower index first. */
export function rankLinesByFullness(grid: readonly (readonly GridCell[])[]): {
  rows: number[];
  columns: number[];
} {
  const rowCounts = grid.map((row) => row.reduce((sum, cell) => sum + filled(cell), 0));
  const columnCounts = grid[0].map((_, column) =>
    grid.reduce((sum, row) => sum + filled(row[column]), 0),
  );
  return { rows: rankByCount(rowCounts), columns: rankByCount(columnCounts) };
}

/** The first two ranked rows and columns, then one more row and one more
 *  column at a time until a piece in `hand` fits on the cleared board. The
 *  ranking is made once, on the board as it stands. No randomness. */
export function chooseBlastLines(
  grid: readonly (readonly GridCell[])[],
  hand: readonly HandPiece[],
): BlastLines {
  const ranked = rankLinesByFullness(grid);
  const size = Math.min(ranked.rows.length, ranked.columns.length);
  let count = Math.min(2, size);
  for (; count < size; count++) {
    const rows = ranked.rows.slice(0, count);
    const columns = ranked.columns.slice(0, count);
    if (!isGameOver(clearLines(grid, rows, columns), hand)) {
      break;
    }
  }
  return { rows: ranked.rows.slice(0, count), columns: ranked.columns.slice(0, count) };
}
