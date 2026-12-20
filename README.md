# OneView

Send a short message or an image as a link that works **once**. The first person to open it sees the message, then it is deleted and the link stops working.

Built with plain HTML, CSS and JavaScript. It is hosted on GitHub Pages, and a free Firebase Firestore database holds each message until it is opened.

## Files

Keep all of these at the **top level** of the repo (no folders):

| File | Purpose |
|---|---|
| `index.html` | Page structure, favicon links |
| `style.css` | Styling (violet theme, Poppins) |
| `app.js` | Create, encrypt, email, view and burn logic |
| `gradient-ascii.js` | Animated ASCII gradient background (WebGL2, vanilla JS port) |
| `firebase-config.js` | Your Firebase web-app keys (must start with `export const firebaseConfig`) |
| `oneview_logo.png` | Favicon and header logo (square PNG, 64×64 or larger) |

## Why Firebase?
GitHub Pages only serves static files, so it can't remember that a link was used. Firestore holds the encrypted message until it is opened.

## Setup (about 10 minutes)
1. **Firebase project:** create one at https://console.firebase.google.com, add a **Web app**, and paste its config into `firebase-config.js`.
2. **Firestore:** Build → Firestore Database → Create database (production mode).
3. **Rules:** open the Rules tab (under Firestore, not Storage), paste this and publish:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /m/{id} {
      allow create: if request.resource.data.keys().hasOnly(['c','iv','exp'])
                    && request.resource.data.c.size() < 900000;
      allow get, delete: if true;
      allow list, update: if false;
    }
  }
}
```
4. **Auto-clean unopened messages (optional):** Firestore → TTL → add a policy on collection `m`, field `exp`. Unopened messages are then deleted after 7 days.
5. **GitHub Pages:** push the files above to your repo, then Settings → Pages → "Deploy from a branch" → `main` → `/ (root)`.
6. **Logo:** add `oneview_logo.png` to the repo root. The favicon and header logo pick it up automatically.

## How it works
- **Encryption:** the message is encrypted in the sender's browser with AES-256-GCM. The key sits in the link after the `#`, which browsers never send to servers. The database only ever holds ciphertext, and no text or image logs are kept.
- **Open gate:** opening the link shows a "View message" button first, so link previews and bots can't use up the link.
- **Burn on read:** pressing "View message" runs a Firestore transaction that reads and deletes the document atomically, so only one viewer can ever succeed. The key is also removed from the address bar.
- **Images:** compressed in the browser to about 550 KB (Firestore's document limit is 1 MB).

## Sharing the link
- **Copy link:** paste it into any chat or email.
- **Email link:** enter an address and press "Email link". Your own email app opens with the recipient, subject and message filled in, and you press Send there. No third-party service ever sees the link or key.
- Fully automatic sending would need a mail service such as EmailJS or Resend. That service would also receive the link and key, so it trades away some privacy.

## Background
The animated background is a vanilla-JS port of the GradientASCII component. Colours and cell size are constants at the top of `gradient-ascii.js` (`COLORS`, `CELL`, `CHARS`). It falls back to solid violet if WebGL2 is unavailable, and it pauses animation for visitors who prefer reduced motion.

## Limits
- **Screenshots can't be truly blocked by a website.** OneView blocks copy, right-click, save and print, hides the message when the window loses focus, and clears the clipboard on PrintScreen. A phone camera or a determined user can still capture it.
- Anyone with the full link can open it, but only once. Send it through a channel you trust.

## Troubleshooting
- **Blank page:** open the browser console (F12). An error about `firebaseConfig` means `firebase-config.js` is missing `export` or isn't in the repo root. Wait a minute after committing, then hard-refresh (Ctrl+Shift+R).
- **"Couldn't create the link":** check that the Firestore database exists and the rules above are published.
- **No animated background:** the page still works on a solid violet background. Check that `gradient-ascii.js` is in the repo root.

## Mobile viewing
On phones and tablets, "View message" switches to a full-screen viewer (the browser's Fullscreen API, with a full-window overlay on iPhone Safari). The message shows only while a finger is held on the screen. Lifting the finger, switching apps or leaving full screen hides it, and leaving full screen closes the message for good. This is a deterrent, not a lock: websites cannot set the operating system's "block screenshots" flag, which only native apps can do.
