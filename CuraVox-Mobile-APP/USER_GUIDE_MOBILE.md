# 📱 CuraVox Mobile - Complete User Guide

This guide will walk you through setting up and running the CuraVox Mobile application using **Expo Go** and a **Conda environment** for the backend.

---

## 🛠️ Prerequisites

1.  **Node.js**: Installed on your computer (v18 or v20 recommended).
2.  **Conda**: Installed (Anaconda or Miniconda) for the backend environment.
3.  **Expo Go**: App installed on your physical smartphone (iOS or Android).
4.  **Google Gemini API Key**: [Get one here](https://aistudio.google.com/).
5.  **Local Network**: Your computer and smartphone **MUST** be on the same Wi-Fi network.

---

## 🏗️ Step 1: Backend Setup (Conda)

We will create a dedicated virtual environment for the Python backend.

1.  Open your terminal/command prompt.
2.  Navigate to the backend directory:
    ```bash
    cd d:\CMRU-MAJOR-PROJECT\CuraVox-Mobile-APP\backend
    ```
3.  Create the Conda environment using the provided file:
    ```bash
    conda env create -f conda_env.yml
    ```
4.  Activate the environment:
    ```bash
    conda activate curavox-mobile
    ```
5.  **Configure Environment Variables**:
    - Open `d:\CMRU-MAJOR-PROJECT\CuraVox-Mobile-APP\backend\.env`.
    - Set your `GEMINI_API_KEY`.
    - (Optional) Set your `MONGO_URL` if you aren't using the local default.

6.  **Start the Backend**:
    ```bash
    python server.py
    ```
    *The backend should now be running on `http://0.0.0.0:8001`.*

---

## 📱 Step 2: Frontend Setup (Expo Go)

1.  Open a **new** terminal window.
2.  Navigate to the frontend directory:
    ```bash
    cd d:\CMRU-MAJOR-PROJECT\CuraVox-Mobile-APP\frontend
    ```
3.  Install dependencies:
    ```bash
    npm install
    # OR if you use yarn
    yarn install
    ```
4.  **Point Frontend to your Backend**:
    - You need your computer's **Local IP Address** (e.g., `192.168.1.50`).
    - Windows: Run `ipconfig` and look for "IPv4 Address".
    - macOS/Linux: Run `ifconfig` or `ip a`.
    - Open `d:\CMRU-MAJOR-PROJECT\CuraVox-Mobile-APP\frontend\services\api.ts` (or your config file).
    - Ensure the `BASE_URL` uses your **Local IP**, not `localhost`.
      Example: `const BASE_URL = 'http://192.168.1.50:8001/api';`

5.  **Start Expo**:
    ```bash
    npx expo start
    ```

---

## 🚀 Step 3: Run on your Phone

1.  After running `npx expo start`, a **QR Code** will appear in your terminal.
2.  Open the **Expo Go** app on your phone.
3.  **Android**: Use the "Scan QR Code" button in Expo Go.
4.  **iOS**: Open your physical Camera app and scan the QR code (it will open Expo Go).
5.  Wait for the "JavaScript Bundle" to reach 100%.

---

## 🔊 Testing Accessibility (Voice)

- Once the app loads, it will greet you: *"Welcome to CuraVox, your medical AI assistant"*.
- Tap the **Voice Assistant** button on the home screen to test commands.
- Ensure your phone's volume is up!

---

## 🐛 Troubleshooting

- **QR Code doesn't load**: Ensure your phone and PC are on the same Wi-Fi. Try turning off your computer's Firewall temporarily.
- **Backend Connection Failed**: Double-check that your `api.ts` is using your computer's **IP address**, not `localhost`.
- **Conda Command Not Found**: Ensure you have added Conda to your System Path during installation.

---
*Built for accessibility and clinical excellence.*
