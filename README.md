# Once: one-time-view messages

A static site (HTML/CSS/JS) for GitHub Pages. A free Firebase Firestore database holds each message until it is opened, then deletes it.

## Why Firebase?
GitHub Pages only serves static files. It can't remember "this link was used." Something has to hold the message until someone opens it, so this uses Firestore's free tier.

## Setup (about 10 minutes)
1. **Firebase:** create a project at https://console.firebase.google.com, then add a Web app and copy its config into `firebase-config.js`.
2. **Firestore:** Build → Firestore Database → Create database (production mode).
3. **Rules:** paste this in the Rules tab and publish:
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
5. **GitHub:** push these files to a repo, then Settings → Pages → deploy from the `main` branch.
6. **Authorized domains:** if prompted, add `YOURNAME.github.io` in Firebase → Authentication → Settings (not required for Firestore alone).

## How it works
- The message is encrypted in the sender's browser with AES-256-GCM. The key sits in the link after the `#`, which browsers never send to servers. The database only holds ciphertext, with no logs of text or images.
- Opening the link shows a "View message" gate first, so link previews and bots can't burn it.
- On "View message," a Firestore transaction reads and deletes the document atomically, so only one viewer can ever succeed.

## Limits
- **Screenshots can't be truly blocked by a website.** This site blocks copy, right-click, save and print, hides the message when the window loses focus, and clears the clipboard on PrintScreen. A phone camera or a determined user can still capture it.
- Images are compressed to about 550 KB (Firestore's document limit is 1 MB).
