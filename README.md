# Hogs Book Club

A small website for the club: a numbered reading list, comments and a chat board on every book, and private messages between members.

- **Hosting:** GitHub Pages (free)
- **Sign-in and shared data:** Firebase (free “Spark” plan)

## Files

| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The site |
| `config.js` | Your Firebase settings go here |
| `firestore.rules` | Who can read and write what. Paste into Firebase. |

## Setup (about 15 minutes)

### 1. Create the Firebase project
1. Go to https://console.firebase.google.com and click **Create a project**. Name it something like `hogs-book-club`. You can turn Google Analytics off.
2. **Build → Authentication → Get started.** Under *Sign-in method*, turn on **Google** and **Email/Password**.
3. **Build → Firestore Database → Create database.** Choose a location (e.g. `europe-west2 (London)`) and start in **production mode**.
4. In Firestore, open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.
5. Click the gear icon → **Project settings**. Under *Your apps*, click the **</>** (Web) icon, give it a nickname, and register it (you don’t need Firebase Hosting).
6. Copy the values from the `firebaseConfig` block it shows into `config.js`, replacing the `PASTE_…` placeholders.

### 2. Put it on GitHub Pages
1. On GitHub, create a new **public** repository named `hogs-book-club`.
2. Click **Add file → Upload files**, drag in all the files from this folder, and commit.
3. Go to the repo’s **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, and save.
4. After a minute or two the site is live at `https://YOUR-USERNAME.github.io/hogs-book-club/`.

### 3. Allow sign-in from your site
In Firebase, go to **Authentication → Settings → Authorized domains → Add domain** and add `YOUR-USERNAME.github.io`.

### 4. Share it
Send members the link. Each person signs in with Google or creates an email account, and they’re in.

## Good to know
- Anyone with the link can create an account and join. If you want to lock it down later, you can turn off new sign-ups in Firebase Authentication settings once everyone has joined.
- Direct messages can only be read by the two people in the conversation. This is enforced by `firestore.rules`.
- Only the person who added a book can delete it, and people can only delete their own comments. Anyone can change a book’s status.
- The free Firebase plan allows 50,000 reads and 20,000 writes a day, far more than a book club needs.
- To change something later, edit the file on GitHub. The site updates within a minute or two.
