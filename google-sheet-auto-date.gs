/**
 * Sky Vision blog — automatic publish date
 *
 * Paste this into the blog Google Sheet:  Extensions → Apps Script.
 * (Full steps: HOW-TO-POST-ON-THE-BLOG.txt, Part 1, step 4.)
 *
 * When a post's "Publish" cell is changed to Yes (or its checkbox is ticked),
 * today's date is written into that row's "Date" cell — but only if the
 * Date is empty, so the original publish date never changes later.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== 'Posts') return;

  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(function (h) { return String(h).trim().toLowerCase(); });
  var publishCol = headers.indexOf('publish') + 1;
  var dateCol = headers.indexOf('date') + 1;
  if (!publishCol || !dateCol) return;

  // Only react when the Publish column was part of the edit (works for pasting several rows too)
  var first = e.range.getColumn(), last = e.range.getLastColumn();
  if (publishCol < first || publishCol > last) return;

  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');

  for (var row = Math.max(2, e.range.getRow()); row <= e.range.getLastRow(); row++) {
    var publish = sheet.getRange(row, publishCol).getValue();
    var isPublished = publish === true || /^(yes|y|true|1|x|✓|✔)$/i.test(String(publish).trim());
    var dateCell = sheet.getRange(row, dateCol);
    if (isPublished && dateCell.getValue() === '') {
      dateCell.setNumberFormat('@');   // keep it as plain text: 2026-12-07
      dateCell.setValue(today);
    }
  }
}
