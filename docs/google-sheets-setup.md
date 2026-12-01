# Set up the Google Sheet (about 5 minutes)

The app saves everything in a Google Sheet that **you** own. A small script attached to the Sheet (Apps Script) receives the app's requests and reads or writes the Sheet. You do this once.

Use your **personal Google account**, not a work account.

## 1. Make a blank Sheet

1. Go to **https://sheets.new** (opens a new blank Google Sheet).
2. Name it, for example **Habit Tracker data** (click "Untitled spreadsheet" at the top left).

## 2. Paste the script

1. In the Sheet's menu: **Extensions → Apps Script**. A new tab opens with a file called `Code.gs`.
2. Delete everything in that file.
3. Open **https://raw.githubusercontent.com/mfaixkhai/Habit-tracker/main/backend/Code.gs**, select all (Ctrl+A / ⌘A), copy, and paste it into `Code.gs`.
4. Click the 💾 **Save** icon.

## 3. Run `setup` once

1. At the top of the Apps Script editor, pick **`setup`** in the function list next to ▶ Run, then click **▶ Run**.
2. Google asks for permission:
   - **Review permissions** → choose your account.
   - You'll see **"Google hasn't verified this app."** That's expected: it's your own script, not a published app. Click **Advanced → Go to Habit Tracker (unsafe)** → **Allow**.
3. When the log says "Execution completed", go back to the Sheet. You should see 7 new tabs: **Members, Sessions, Habits, Checkins, Groups, GroupMembers, Friends**. You can delete the empty "Sheet1".

## 4. Deploy it as a web app

1. In the Apps Script editor: **Deploy → New deployment**.
2. Click the ⚙️ gear next to "Select type" → **Web app**.
3. Fill in:
   - **Description:** `Habit Tracker`
   - **Execute as:** **Me**
   - **Who has access:** **Anyone**
4. Click **Deploy**, then **Copy** the **Web app URL**. It ends in **`/exec`**.

## 5. Turn on the weekly backup (once)

1. In the Apps Script editor, pick **`setupBackups`** in the function list and click **▶ Run**.
2. Google asks for permission again (this time to make copies in your Drive and to run on a schedule): **Review permissions → your account → Advanced → Go to … (unsafe) → Allow**.
3. It makes the first copy straight away in Drive → **Habit Tracker backups**, then one every Sunday about 3am, keeping the newest 8.

To restore: open a copy in that folder, check it, and copy the tabs you need back (or ask Claude to help).

## 6. Check it and send the link

1. Paste the link into a browser. You should see a line starting with `{"ok":true,"app":"habit-tracker"`.
2. Send the link to Claude. It goes into the app's `config.js`, and the app switches from demo mode to your Sheet.

## Good to know

- **"Anyone" access is safe here.** The link only accepts the app's requests, and every request except sign-up/sign-in needs that person's session from signing in with their PIN. People can only change their own habits; only a group's team leader can rename, remove members or delete it.
- **What you can see in the Sheet:** names, habits, check-ins, friends and groups. **PINs and recovery codes are stored only as scrambled hashes**, so nobody, including you, can read them.
- **Don't edit the tabs by hand** unless you know what you're changing. Deleting a row in Members deletes that person's account.
- **Updating the script later** (when Claude changes `Code.gs`): paste the new code, Save, run **`setup`** once (adds any new columns; data is kept), then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The link stays the same, so the app keeps working.
- **Limits:** Google's free quota (about 20,000 requests a day) is plenty for a group of friends and family.
