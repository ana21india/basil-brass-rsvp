import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import { buildSample, SAMPLE_LIST, EXPECTED } from "../lib/samples";

// Writes the upload-ready test case workbooks to ./test-cases using MOCK_RECIPIENT for addresses.
(async () => {
  const dir = path.join(process.cwd(), "test-cases");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));

  for (const [file] of SAMPLE_LIST) {
    fs.writeFileSync(path.join(dir, file), (await buildSample(file))!);
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Expected responses", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "File to upload", width: 38 },
    { header: "What it tests", width: 62 },
    { header: "Expected response from the app", width: 90 },
    { header: "Result", width: 12 },
    { header: "What you saw", width: 40 },
  ];
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F5D43" } };
  h.height = 24;
  let i = 1;
  for (const [file, desc] of SAMPLE_LIST) {
    if (!file.startsWith("TC")) continue;
    i++;
    const r = ws.addRow([file, desc.replace(/^TC\d+ /, ""), EXPECTED[file], "Not run", ""]);
    r.alignment = { vertical: "top", wrapText: true };
    r.getCell(1).font = { bold: true };
    r.height = 62;
    ws.getCell(`D${i}`).dataValidation = { type: "list", allowBlank: false, formulae: ['"Not run,Pass,Fail"'] };
  }
  ws.addConditionalFormatting({
    ref: `D2:D${i}`,
    rules: [
      { type: "cellIs", operator: "equal", formulae: ['"Pass"'], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFC6E7CF" } } } },
      { type: "cellIs", operator: "equal", formulae: ['"Fail"'], priority: 2, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFF4C7C3" } } } },
    ],
  });
  const how = wb.addWorksheet("How to use");
  how.columns = [{ width: 110 }];
  [
    "1. Open the dashboard Upload tab and drop one of the TC .xlsx files (or pick it from the sample list and press Run sample).",
    "2. Compare the response on screen with the “Expected response” column here, then mark Pass or Fail.",
    "3. Rejected files send nothing to guests. Accepted files start a real event: delete it on the Events tab (Delete) before running that file again.",
    "4. This index workbook is NOT an upload file. Only the TC and sample files are.",
  ].forEach((t) => (how.addRow([t]).alignment = { wrapText: true, vertical: "top" }));
  await wb.xlsx.writeFile(path.join(dir, "00_INDEX_expected_responses_do_not_upload.xlsx"));
  console.log("wrote", fs.readdirSync(dir).length, "files to", dir);
})();
