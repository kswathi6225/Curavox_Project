# CuraVox Frontend System Documentation: The Accessibility Bible
**Version 5.0 (Ultimate Deep-Dive)**

---

## 📚 1. Executive Summary
The **CuraVox Frontend** is a **Progressive Web Application (PWA - Progressive Web App)** built to be the "Eyes" of the visually impaired user. Unlike standard websites, it prioritizes **Voice-First Navigation** and **Screen Reader (TalkBack/VoiceOver)** compatibility above all else.

This documentation serves as the comprehensive reference for the UI/UX architecture, covering the **React** component lifecycle, **State Management** via Context/Zustand, and the custom **Voice Controller** system.

---

## 🏗️ 2. Technology Stack & Dependencies

Here is a breakdown of the key libraries found in `package.json` and their architectural purpose.

### **Core UI Framework**
*   **`react`** (^18.2): The component-based library. We use **Functional Components** with **Hooks** (`useState`, `useEffect`) exclusively.
*   **`vite`** (^4.1): The build tool. It replaces Webpack, offering instant HMR (Hot Module Replacement) and super-fast optimized production builds.
*   **`react-router-dom`** (^6.8): Handles Clientside Routing (`/login` -> `/dashboard`). It enables a Single Page Application (SPA) feel without page reloads.

### **Styling & Design System**
*   **`tailwindcss`** (^3.2): A Utility-First CSS framework.
    *   *Why?* It allows us to build accessible, contrast-compliant UI components rapidly (e.g., `bg-slate-900 text-white`).
*   **`@headlessui/react`** (^1.7): Unstyled, fully accessible UI components (Menus, Dialogs).
    *   *Why?* It guarantees **ARIA (Accessible Rich Internet Applications)** attribute compliance out of the box.
*   **`framer-motion`** (^10.12): Handles detailed animations.
    *   *Usage*: Smooth transitions between screens prevent "jarring" visual flashes for low-vision users.

### **State & Data Management**
*   **`zustand`** (^5.0): A lightweight global state manager.
    *   *Usage*: Managing transient UI states like "Is User Recording Voice?".
*   **`axios`** (^1.3): The Promise-based HTTP Client. Used to talk to the Node.js Backend API.

### **Accessibility Core (The Heart)**
*   **`react-hot-toast`**: Provides "Voice-Announced" notifications. When a toast appears, screen readers read it automatically.

---

## 🌐 3. Architecture & Feature Map

The frontend follows a **Atomic Design + Feature Isolation** architecture.

### **The "Context Pyramid" (State Hierarchy)**
```mermaid
graph TD
    APP["App.jsx"] --> AUTH_CTX["AuthContext"]
    APP --> THEME_CTX["ThemeContext"]
    APP --> VOICE_CTX["VoiceFeedbackContext"]
    APP --> ACCESSIBILITY_CTX["AccessibilityContext"]
    APP --> DATA_CTX["AppDataContext"]

    AUTH_CTX -- "User Session" --> PAGES
    VOICE_CTX -- "TTS Engine" --> COMPONENTS
    ACCESSIBILITY_CTX -- "Font Size / Contrast" --> COMPONENTS
```

1.  **`AuthContext`**: Wraps the entire app. If `token` is missing in `localStorage`, it redirects to Login.
2.  **`VoiceFeedbackContext`**: The global "Speaker". Any component can call `speak("Hello")` without knowing about the Web Speech API.
3.  **`AppDataContext`**: The "Cache". Stores loaded Medicines and History so we don't re-fetch from API on every click.

---

## 🔗 4. Component Interlink Map

How do pixels end up on the screen?

```mermaid
graph TD
    INDEX["index.html"] --> MAIN["main.jsx"]
    MAIN --> APP["App.jsx"]
    APP --> ROUTER["React Router"]
    
    ROUTER -- "/login" --> LOGIN["Login.jsx"]
    ROUTER -- "/dashboard" --> DASH["Dashboard.jsx"]
    ROUTER -- "/scan" --> SCAN["OCRPage.jsx"]
    
    SCAN --> CAM_COMP["CameraCapture.jsx"]
    SCAN --> API_SVC["services/ocrService.js"]
    
    CAM_COMP -- "File" --> API_SVC
    API_SVC -- "Network Req" --> BACKEND_API
```

### **Critical Components:**
1.  **`VoiceController.js`**: A custom "Headless" component. It listens to the microphone, uses **Web Speech API** to transcribe text, and triggers navigation actions (e.g., "Go to Scan").
2.  **`OCRPage.jsx`**: The main workstation. It manages the camera stream, captures the frame, and orchestrates the upload to the backend.

---

## 🔬 5. "Life of a Touch": Detailed Trace

Let's trace what happens when a user clicks "Scan Medicine".

### **Phase 1: Interaction (User -> UI)**
1.  **User Action**: Taps the large "Camera" button.
2.  **Event Handler**: `onClick` trigger in `OCRPage.jsx`.
3.  **Feedback**: `VoiceFeedbackContext` immediately announces: "Opening Camera".

### **Phase 2: Hardware Access (UI -> Browser)**
4.  **Media Stream**: `navigator.mediaDevices.getUserMedia({ video: true })` gets the webcam feed.
5.  **Canvas Draw**: The current video frame is drawn onto a hidden `<canvas>` element.
6.  **Blob Conversion**: `canvas.toBlob()` converts the pixels into a binary **JPEG (Joint Photographic Experts Group)** file in memory.

### **Phase 3: Network Transmission (Browser -> Backend)**
7.  **Service Call**: `ocrService.uploadImage(blob)` is invoked.
8.  **FormData**: A `FormData` object constructs the multipart payload.
9.  **Axios**: Sends `POST /api/ocr/process` with the Bearer Token header.
10. **Await**: The UI shows a "Processing..." spinner/skeleton.

### **Phase 4: Result Rendering (Backend -> UI)**
11. **Response**: Backend returns JSON `{ medicineName: "Dolo 650", uses: ["Fever"] }`.
12. **State Update**: React `useState` sets `result` data.
13. **Re-Render**: The Result Card component mounts.
14. **Voice Output**: `useEffect` detects the new result and triggers: "Scan Complete. Identified Dolo 650. Used for Fever."

---

## 🛡️ 6. Accessibility Standards (WCAG 2.1)

CuraVox is strictly **WCAG (Web Content Accessibility Guidelines) AAA** compliant.

### **Implementation Details:**
1.  **High Contrast**: All text must meet a 7:1 contrast ratio (e.g., White text on Slate-900).
2.  **Semantic HTML**: We use `<button>` not `<div onClick>`. This ensures keyboards works.
3.  **Focus Management**: When a modal opens, input focus is trapped inside it (`@headlessui/dialog` handles this).
4.  **Aria-Labels**: Every icon button has an invisible label: `<button aria-label="Settings">`.

---

## 🚀 7. Production Build & Optimization

### **Vite Build Process**
Command: `npm run build`
1.  **Tree Shaking**: Removes unused code (e.g., unused lodash functions).
2.  **Minification**: Compresses JS/CSS (Variables renamed to `a`, `b`).
3.  **Chunking**: Splits huge code (vendor.js vs main.js) so the initial load is fast.

### **PWA Capabilities**
*   **Manifest.json**: Allows "Add to Home Screen".
*   **Service Worker**: Caches the App shell (HTML/CSS) so the app opens instantly even when offline (though AI features need internet).

---

## 📖 8. Glossary of Frontend Terms

| Acronym | Full Form | Meaning in CuraVox Context |
| :--- | :--- | :--- |
| **API** | Application Programming Interface | The set of definitions (Axios calls) to talk to the backend. |
| **ARIA** | Accessible Rich Internet Applications | Attributes (`aria-label`) that tell screen readers what a UI element does. |
| **CSS** | Cascading Style Sheets | The language used (via Tailwind) to style the visual layout. |
| **DOM** | Document Object Model | The browser's internal tree structure of the web page. React modifies this virtually. |
| **HMR** | Hot Module Replacement | Vite's feature that updates the screen instantly when you save code, without reloading. |
| **HTML** | HyperText Markup Language | The skeleton structure of the components. |
| **HTTP** | HyperText Transfer Protocol | The web protocol used for API calls. |
| **JPEG** | Joint Photographic Experts Group | The image format we compress camera captures into. |
| **JSON** | JavaScript Object Notation | The data format for state and API responses. |
| **JWT** | JSON Web Token | The auth token stored in `localStorage`. |
| **npm** | Node Package Manager | The tool used to install dependencies like React and Axios. |
| **PWA** | Progressive Web App | A website that behaves like a native mobile app (installable, offline capable). |
| **SPA** | Single Page Application | An app that loads one HTML file and dynamically updates content (React Router). |
| **TTS** | Text-to-Speech | The browser's engine (SpeechSynthesis) used to read functionality out loud. |
| **UI** | User Interface | The buttons, screens, and forms the user interacts with. |
| **UX** | User Experience | The overall flow and feeling (e.g., Voice Navigation) of the app. |
| **WCAG** | Web Content Accessibility Guidelines | The international standard for making web content accessible to people with disabilities. |

---

*Documentation Generated by CuraVox Engineering Team | 2026-02-01*
