// Joins one parquet file per season into one CSV, with the season from the file name in "file_year".
// Usage: node merge_parquet.mjs <dir of parquet files> <out.csv> <col,col,...>
import { read } from './parquet_to_csv.mjs';
import fs from 'fs';
const [, , dir, out, cols] = process.argv, keep = cols.split(','), rows = [[...keep, 'file_year'].join(',')];
for (const f of fs.readdirSync(dir).sort()) {
  const year = f.match(/(\d{4})/)[1], r = read(`${dir}/${f}`);
  for (let i = 0; i < r.rows; i++) rows.push([...keep.map(k => { const v = r.cols[k]?.[i]; return v == null ? '' : `"${String(v).replace(/"/g, '""')}"`; }), year].join(','));
}
fs.writeFileSync(out, rows.join('\n') + '\n');
console.log(out, rows.length - 1, 'rows');
