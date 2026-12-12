# Hero Vision: iPhone fit update

This update is based on the current Hero Vision GitHub index (blob
bd8c543ec8eaa423141a2b6918f4a86f23f810c5). It changes the viewport and small-screen
layout only. JavaScript, scanner logic, chip scoring, local storage keys, and
service worker are unchanged.

## Update the existing app
1. Extract this ZIP. It contains the replacement index.html.
2. In your Hero-vision repo's GitHub Pages publishing folder, replace only
   the existing index.html. Do not change the repository, origin, manifest,
   service worker, or icons.
3. After GitHub Pages finishes deploying, open the usual Hero Vision link
   online. Close and reopen the existing Home Screen app. Do not delete it
   or clear website data; those actions can erase locally stored scans.

In a browser check at iPhone XS dimensions: the scanner and results fit without
horizontal page scrolling, and opening Settings and running the built-in sample
scan worked. This was not a physical iPhone or Safari test.
