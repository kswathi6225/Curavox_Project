# CuraVox Mobile Backend Documentation: The Python FastAPI Bible
**Version 1.2 (Hybrid AI & Fast Execution)**

---

## 📚 1. Executive Summary
The **Mobile Backend** (`server.py`) is a lightweight, high-performance API specifically powered by **Python FastAPI**. Unlike the Web Backend (Node.js), this microservice is designed for direct AI integration, minimizing latency by keeping key logic (JWT Auth, DB, AI) within the same Python process.

It features a **Hybrid Intelligence System** that automatically switches between **OLLAMA (Local Privacy Mode)** and **GOOGLE GEMINI 2.0 (Cloud Performance Mode)** based on availability.

---

## 🏗️ 2. Technology Stack

### **Core Framework**
*   **`fastapi`**: A modern, fast (high-performance) web framework for building APIs with Python 3.7+ based on standard Python type hints.
*   **`uvicorn`**: The ASGI server implementation, utilizing `uvloop` (high speed).
*   **`motor`**: Asynchronous MongoDB driver for Python (non-blocking I/O).

### **Intelligence Layer (Hybrid)**
1.  **Local AI (Privacy)**:
    *   **`ollama`**: Python library to talk to local LLMs (`medllama2`, `qwen3-vl`).
    *   **Fallback**: Used when `GEMINI_API_KEY` is missing or network is down.
2.  **Cloud AI (Performance)**:
    *   **`google-genai`**: Official SDK for Gemini 2.0 Flash. used for complex "Drug Interaction" checks.

### **Security**
*   **`jwt`** (PyJWT): Handles Token Encoding/Decoding.
*   **`bcrypt`**: Salts and hashes passwords.
*   **`HTTPBearer`**: Standard header-based token extraction.

---

## 🔗 3. System Architecture (Single-File Pattern)

To ensure easy deployment on edge devices (like a Raspberry Pi or Laptop Server), the entire logic is consolidated into `server.py` but structured modularly.

```mermaid
graph TD
    MOBILE["Mobile App"] -- "Axios (JSON)" --> FASTAPI["FastAPI Router"]
    
    subgraph "server.py Middleware"
        FASTAPI --> AUTH["JWT Validator"]
        FASTAPI --> LOGGER["Request Logger"]
        AUTH --> ENDPOINT["API Endpoints"]
    end
    
    ENDPOINT -- "/auth/*" --> DB["MongoDB (Motor)"]
    ENDPOINT -- "/scan/*" --> HYBRID_AI["Hybrid AI Logic"]
    
    HYBRID_AI -- "Priority 1" --> GEMINI["Google Gemini Cloud"]
    HYBRID_AI -- "Fallback" --> OLLAMA["Local Ollama Server"]
```

### **Why Single File?**
For the prototype mobile app, simplicity is key. Splitting into `controllers/` and `models/` adds overhead. `server.py` uses **Class-Based Pydantic Models** to keep code clean within one file.

---

## 🔬 4. The "Hybrid AI" Logic (Code Trace)

This is the smartest part of the mobile backend. It ensures the user *always* gets an answer, even if the internet fails.

### **The Decision Tree**
Inside `analyze_medicine_image()`:

1.  **Check Cloud**: Is `client_ai` (Gemini) initialized?
2.  **IF YES**:
    *   Send Image + Prompt to `gemini-2.0-flash`.
    *   **Pros**: Extremely accurate, fast (1s).
    *   **Cons**: Requires Internet.
3.  **IF NO (or Error)**:
    *   **Switch to Local**: Log "⚠️ Gemini API Missing - Switching to Local AI".
    *   **Load Image**: Read bytes.
    *   **Call Ollama**: Send to `qwen3-vl:8b`.
    *   **Pros**: 100% Private, Works Offline.
    *   **Cons**: Slower (4s-8s depending on GPU), GPU resource heavy.

### **Code Snippet (`server.py`)**
```python
if not client_ai:
    logger.info("⚠️ Gemini API Missing - Switching to Local AI (Ollama)")
    response = ollama.chat(model='qwen3-vl', ...)
else:
    response = client_ai.models.generate_content(...)
```

---

## 🛡️ 5. API Endpoints Reference

### **Authentication**
*   **POST** `/api/auth/register`: Creates user, hashes password, returns JWT.
*   **POST** `/api/auth/login`: Validates credentials, returns Profile + Token.
*   **GET** `/api/auth/me`: Decodes Token -> ID -> Python Dict -> JSON.

### **Hardware & AI**
*   **POST** `/api/scan/upload`: `multipart/form-data`.
    *   Accepts `image` file.
    *   Returns detailed JSON: Name, Dosage, Warnings, **PatientFriendlySpeech**.
*   **POST** `/api/ai/interaction-check`:
    *   Input: `["Dolo 650", "Alcohol"]`.
    *   AI Analysis: "High Risk of Liver Damage".

---

## ⚙️ 6. Deployment & Ngrok Sync

The mobile app changes IP addresses often. We use a smart `sync_ngrok_url()` function.

### **The "Auto-Sync" Feature**
On startup (`@asynccontextmanager lifespan`), the server:
1.  Queries `http://localhost:4040/api/tunnels` (Ngrok API).
2.  Extracts the public `https://....ngrokjava.io` URL.
3.  **Writes it directly** to:
    *   `../frontend/.env`
    *   `../frontend/app.json`
4.  **Result**: You never have to manually copy-paste the URL into the Expo app. It just works.

---

## 📖 7. Glossary of Mobile Backend Terms

| Acronym | Full Form | Meaning in CuraVox Context |
| :--- | :--- | :--- |
| **ASGI** | Asynchronous Server Gateway Interface | The specification that allows Python to handle many requests at once (Async). |
| **JWT** | JSON Web Token | The encrypted string used to identify the logged-in user in headers. |
| **LLM** | Large Language Model | The AI Engine (Gemini or MedLlama2). |
| **ORM** | Object-Relational Mapper | We verify raw Pydantic models, serving a similar purpose to an ORM but cleaner. |
| **SDK** | Software Development Kit | The library (`google-genai`) used to talk to the Cloud. |
| **TLS** | Transport Layer Security | Encryption for the Ngrok tunnel. |

---

*Documentation Generated by CuraVox Engineering Team | 2026-02-01*
