/* =========================================================
   BLOG SETTINGS — the only file you need to edit for the blog
   =========================================================
   Recommended (posts appear instantly):
   1. In the Google Sheet, click Share (top right)
   2. Under "General access" choose "Anyone with the link" → Viewer
   3. Click "Copy link" and paste it between the quotes below
      (it looks like https://docs.google.com/spreadsheets/d/…/edit?usp=sharing)

   Also works: a File → Share → Publish to web link (CSV). Google only
   refreshes that copy every few minutes, so new posts can flicker in
   and out for a short while after you publish.

   While the link is empty, the blog shows clearly-marked SAMPLE posts.
   (Full steps: HOW-TO-POST-ON-THE-BLOG.txt)
*/
window.SKYVISION_BLOG = {
  sheetCsvUrl: "https://docs.google.com/spreadsheets/d/101knhCt-easN4KVph-OsARPus_56vYWyp0XlOwY5u8g/edit?usp=sharing",

  // The tab the posts are on (used with the normal share link)
  sheetTab: "Posts",

  // How many posts to show before the "Show more posts" button
  postsPerPage: 9,

  // Shown as the author on every post
  author: "Rashwinder Kaur",
  authorTitle: "RCIC-IRB · Founder, Sky Vision Immigration",
  authorPhoto: "images/rashwinder-kaur-avatar.jpg"
};
