# Starlink Drop

Drag & drop any file on your Windows PC and receive it immediately on your iPhone with **Save to Photos** and **Save to Files**.

## 1. Run the PC Sender
Double-click **`Start.bat`**.
- Opens the drag-and-drop window at `http://localhost:4242`.
- Prints your **iPhone IP** (e.g. `192.168.1.137:4242`).
- Dropped files are stored in `dropped/`.

## 2. Build the `.ipa` for AltStore (no Mac needed)
1. Create an empty repo on **github.com** (Public = unlimited free macOS minutes).
2. Upload/push this entire folder to that repo (including `.github/workflows/build-ipa.yml`).
3. Open the repo's **Actions** tab → click **Build Starlink Drop IPA** → download **`StarlinkDrop-ipa`**.
4. Unzip it to get **`StarlinkDrop.ipa`**.

## 3. Install on iPhone with AltStore
1. Open `StarlinkDrop.ipa` in **AltStore** on your iPhone (with AltServer running on Windows).
2. Launch **Starlink Drop**.
3. If needed, tap **Change** and enter the **iPhone IP** shown in `Start.bat`.
4. Drop any file on your PC → tap **Save to Photos** (for photos/videos) or **Save to Files** on your iPhone.
