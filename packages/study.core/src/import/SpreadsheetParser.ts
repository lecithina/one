/**
 * SpreadsheetParser -- Parses clinical study spreadsheets into structured data.
 *
 * Handles messy layouts: merged-cell spacer columns, cohort separator rows,
 * inconsistent header rows. Pure function, no side effects.
 */
import * as XLSX from 'xlsx';

export interface ParsedColumn {
    index: number;
    header: string;
    type: 'string' | 'decimal' | 'choice';
    uniqueValues: string[];
}

export interface ParsedParticipant {
    rowIndex: number;
    cohort: string | undefined;
    values: Record<string, string>;
}

export interface ParseResult {
    columns: ParsedColumn[];
    participants: ParsedParticipant[];
    fileName: string;
    sheetName: string;
}

export interface ParseError {
    type: 'no-data' | 'no-header' | 'no-name-column';
    message: string;
}

/**
 * Parse a spreadsheet file into structured participant data.
 *
 * @param data - ArrayBuffer from FileReader
 * @param fileName - Original filename (for display)
 * @param nameColumnHeader - Which column contains participant names (auto-detected if not provided)
 */
export function parseSpreadsheet(
    data: ArrayBuffer,
    fileName: string,
    nameColumnHeader?: string
): ParseResult | ParseError {
    const workbook = XLSX.read(data, {type: 'array'});
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, {header: 1, defval: null});

    if (rawRows.length < 2) {
        return {type: 'no-data', message: 'Spreadsheet has fewer than 2 rows'};
    }

    // 1. Find header row: first row where >=3 cells are non-empty, non-numeric strings
    const headerIndex = findHeaderRow(rawRows);
    if (headerIndex === -1) {
        return {type: 'no-header', message: 'Could not detect a header row'};
    }

    const headerRow = rawRows[headerIndex];

    // 2. Filter meaningful columns (>20% non-empty in data rows)
    const dataRows = rawRows.slice(headerIndex + 1);
    const meaningfulCols = findMeaningfulColumns(headerRow, dataRows);

    if (meaningfulCols.length === 0) {
        return {type: 'no-data', message: 'No meaningful columns found'};
    }

    // 3. Build column metadata with type inference
    const columns = meaningfulCols.map(colIdx => {
        const header = String(headerRow[colIdx] ?? '').trim();
        const values = dataRows
            .map(row => row[colIdx])
            .filter(v => v != null && String(v).trim() !== '')
            .map(v => String(v).trim());
        return {
            index: colIdx,
            header,
            type: inferType(values),
            uniqueValues: [...new Set(values)]
        } satisfies ParsedColumn;
    });

    // 4. Detect name column
    const nameCol = nameColumnHeader
        ? columns.find(c => c.header === nameColumnHeader)
        : columns.find(c => /name|surname|participant/i.test(c.header));

    if (!nameCol) {
        return {type: 'no-name-column', message: 'Could not identify a name column'};
    }

    // 5. Classify rows: data vs cohort separator
    let currentCohort: string | undefined;
    const participants: ParsedParticipant[] = [];

    for (let i = 0; i < dataRows.length; i++) {
        const row = dataRows[i];
        const nameValue = row[nameCol.index];
        const nameStr = nameValue != null ? String(nameValue).trim() : '';

        if (nameStr === '') continue;

        // Separator row: has name-column text but most other meaningful columns are empty
        const filledCount = meaningfulCols.filter(ci => {
            if (ci === nameCol.index) return false;
            const v = row[ci];
            return v != null && String(v).trim() !== '';
        }).length;

        const otherColCount = meaningfulCols.length - 1;
        if (otherColCount > 0 && filledCount / otherColCount < 0.3) {
            // This is a separator/cohort header row
            currentCohort = nameStr;
            continue;
        }

        // Data row
        const values: Record<string, string> = {};
        for (const col of columns) {
            const raw = row[col.index];
            values[col.header] = raw != null ? String(raw).trim() : '';
        }
        participants.push({
            rowIndex: headerIndex + 1 + i,
            cohort: currentCohort,
            values
        });
    }

    return {columns, participants, fileName, sheetName};
}

function findHeaderRow(rows: any[][]): number {
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
        const row = rows[i];
        const nonEmptyStringCells = row.filter(
            cell => cell != null && typeof cell === 'string' && cell.trim() !== '' && isNaN(Number(cell))
        );
        if (nonEmptyStringCells.length >= 3) {
            return i;
        }
    }
    return -1;
}

function findMeaningfulColumns(headerRow: any[], dataRows: any[][]): number[] {
    const meaningful: number[] = [];
    for (let ci = 0; ci < headerRow.length; ci++) {
        const header = headerRow[ci];
        if (header == null || String(header).trim() === '') continue;

        const nonEmpty = dataRows.filter(row => {
            const v = row[ci];
            return v != null && String(v).trim() !== '';
        }).length;

        if (dataRows.length > 0 && nonEmpty / dataRows.length >= 0.2) {
            meaningful.push(ci);
        }
    }
    return meaningful;
}

function inferType(values: string[]): 'string' | 'decimal' | 'choice' {
    if (values.length === 0) return 'string';

    const allNumeric = values.every(v => !isNaN(Number(v)));
    if (allNumeric) return 'decimal';

    const unique = new Set(values);
    if (unique.size <= 20) return 'choice';

    return 'string';
}
