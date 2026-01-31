# 🏥 CuraVox Mobile - Medical AI Assistant

![CuraVox Logo](frontend/assets/logo_full.png)

A comprehensive, voice-enabled Medical AI Assistant mobile app designed for accessibility. Uses Google Gemini AI to identify medicines from camera images, check drug interactions, and provide detailed medical information.

---

## ⚡ Quick Start (Mobile & Backend)

### Prerequisites
1.  **Node.js** (Installed)
2.  **Python 3.10+** (Installed)
3.  **Expo Go App** on your physical phone (Android/iOS).
    *   [Android Play Store](https://play.google.com/store/apps/details?id=host.exp.exponent)
    *   [iOS App Store](https://apps.apple.com/app/expo-go/id982107779)
4.  **Important**: Your PC and Phone **MUST** be on the same Wi-Fi network.

---

## 🛠️ Step 1: Backend Setup (Python)
The backend handles AI processing and the database.

1.  **Open a Terminal** (PowerShell/CMD) and navigate to the backend:
    ```powershell
    cd backend
    ```

2.  **Install Dependencies** (First time only):
    ```powershell
    pip install -r requirements.txt
    ```

3.  **Configure API Keys**:
    *   Open `.env` in the backend folder.
    *   Ensure `GEMINI_API_KEY` is set.
    *   Ensure `MONGO_URL` is correct (usually `mongodb://localhost:27017` or your Atlas URL).

4.  **Run the Server**:
    This will start the server on `0.0.0.0` so it can be accessed from other devices (like your phone) on the network.
    ```powershell
    python server.py
    ```
    *   ✅ Success: You see `Uvicorn running on http://0.0.0.0:8001`.

---

## 🌍 Remote Access (Play from Anywhere)

Want to let friends test the app from their house? Use **ngrok**!

1.  **Download ngrok**: [ngrok.com/download](https://ngrok.com/download)
2.  **Start Tunnel**:
    Run this in a new terminal on your PC:
    ```powershell
    ngrok http 8001
    ```
3.  **Copy URL**: You will get a URL like `https://1a2b-3c4d.ngrok-free.app`.
4.  **Update App**:
    *   Open `frontend/app.json` (and `frontend/.env`).
    *   Set `EXPO_PUBLIC_BACKEND_URL` to your **new ngrok URL**.
    *   Example: `"EXPO_PUBLIC_BACKEND_URL": "https://1a2b-3c4d.ngrok-free.app"`
5.  **Restart**: `npx expo start -c`

**Note**: Your PC must stay ON and the backend (`python server.py`) must be running.

---

## 📱 Step 2: Frontend Setup (Mobile App)

1.  **Open a NEW Terminal** and navigate to the frontend:
    ```powershell
    cd frontend
    ```

2.  **Install Dependencies**:
    ```powershell
    npm install
    ```

3.  **Configure Backend Connection**:
    *   Open `app.json` or `.env` (depending on setup).
    *   **Crucial Step**: You need your PC's Local IP Address.
        *   Run `ipconfig` in a terminal.
        *   Find "IPv4 Address" (e.g., `192.168.1.15`).
    *   Update `EXPO_PUBLIC_BACKEND_URL` in `.env` to:
        ```
        EXPO_PUBLIC_BACKEND_URL=http://<YOUR_LP_IP>:8001
        ```
        Example: `http://192.168.1.5:8001`

4.  **Start the Mobile App**:
    ```powershell
    npx expo start
    ```
    *   Press `c` to show the QR code if it doesn't appear.

---

## 📲 Step 3: Run on Phone (Expo Go)

1.  Open the **Expo Go** app on your phone.
2.  **Android**: Tap "Scan QR Code" and scan the code from your terminal.
3.  **iOS**: Open the Camera app, scan the QR code, and tap to open in Expo Go.
4.  🚀 **The app will load!**

---

## ⚠️ Troubleshooting

**1. "Network Error" or "Backend Unreachable"**
*   **Cause**: Phone cannot reach PC.
*   **Fix 1**: Ensure both are on the **Same Wi-Fi**.
*   **Fix 2**: Check your firewall. Allow Python/Node through Windows Firewall.
*   **Fix 3**: Make sure you updated `.env` with your PC's **IPv4 Address**, not `localhost`. `localhost` on the phone refers to the phone itself!

**2. "Method Not Allowed (405)"**
*   **Cause**: API Endpoint mismatch.
*   **Fix**: Restart the backend (`Ctrl+C` then `python server.py`) to load recent changes.

**3. "ChatRequest not defined"**
*   **Fix**: Already resolved in latest update. Restart backend.

---

## 📚 Features Overview

*   **Scanner**: Identify medicines using Gemini 2.0 Flash.
*   **History**: Review past scans. Swipe left to delete or tap to view.
*   **Personal Node (Profile)**:
    *   **Personal**: Phone, Address, DOB.
    *   **Emergency**: Contact info & One-tap calling.
    *   **Medical**: Conditions, Meds, Allergies.
*   **Control Matrix (Settings)**:
    *   **VOX**: Toggle voice feedback.
    *   **High Contrast**: For visual accessibility.
    *   **Reset**: Restore defaults.

---

Built with ❤️ by **CuraVox Team**
