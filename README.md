# Hero Vision: restore the iPhone scan-result layout

This supersedes the earlier iPhone Fit patch. It uses the existing Hero Vision
index (GitHub blob bd8c543ec8eaa423141a2b6918f4a86f23f810c5) and changes CSS and the
viewport tag only. The app markup, theme selections, JavaScript, chart analysis,
chip scoring and local storage keys are unchanged.

1. Replace only index.html in the same Hero-vision GitHub Pages publishing
   folder. Leave the manifest, service worker and icons as they are.
2. When Pages has deployed, open Hero Vision online and reopen its existing Home
   Screen app. Don't clear website data or delete the app.
3. Scan a portrait MT5 screenshot. The result should land below the sticky
   header. The score and badges stay readable, and the full-width chart keeps
   the original screenshot proportions (the result can scroll vertically).

The app's portrait sample scan was checked in a phone-sized Chrome view. The
sticky header ended at 73 CSS pixels; the settled card started at 79. The chart
kept its 2:1 height/width ratio with no horizontal scroll. Physical Safari was
not tested.
