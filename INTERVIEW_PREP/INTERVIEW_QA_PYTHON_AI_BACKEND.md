# 🎓 Deep Technical Interview Q&A: Python AI Backend Engineer
**Specialization:** Hybrid AI Architecture (Cloud + Edge)

---

## 🏗️ Section 1: System Design & Architecture
**Goal:** Prove you understand *why* you built it this way.

### **Q1: "Draw your architecture on the whiteboard. Explain the data flow."**
*   **The Answer (Mental Model):**
    *   "My architecture consists of three distinct layers: The **Client Layer** (Mobile/Web), the **Orchestration Layer** (FastAPI/Node), and the **Intelligence Layer** (Python/Ollama/Gemini)."
*   **Data Flow Walkthrough:**
    1.  **Mobile Request:** React Native captures image -> Sends `POST /scan` -> **FastAPI (Python)**.
    2.  **Decision Node:** FastAPI checks `GEMINI_API_KEY`.
        *   *If Online:* Forwards to **Google Cloud** (gRPC).
        *   *If Offline:* Forwards to **Local Qwen3-VL** (localhost:11434).
    3.  **Processing:** The logic waits (`await`) for the JSON response.
    4.  **Sanitization:** Python validates schema using **Pydantic** (`class MedicineInfo(BaseModel)`).
    5.  **Response:** Clean JSON sent back to Mobile.

### **Q2: "Why did you use a Child Process for the Web App instead of a Microservice?"**
*   **The Problem:** Microservices (running `server.py` separately) add HTTP overhead (latency) and deployment complexity (need to manage two servers).
*   **The Solution:** "I used a **Child Process** (`spawn`) because I needed the AI to be 'tightly coupled' to the web backend for security.
    *   **Performance:** Passing data via STDIN/STDOUT (Standard Input/Output) is faster than HTTP calls (`localhost:5000`) because it stays within the OS kernel buffers.
    *   **Lifecycle:** If the main Node.js server stops, the Python AI process automatically dies. This prevents 'Zombie Processes' from eating up GPU memory."

### **Q3: "How does your system handle scaling? What if 1000 users scan at once?"**
*   **The Limitation:** "Currently, the Local AI (Ollama) is single-threaded on the GPU. One request locks the VRAM."
*   **The Proposed Scale-Up:**
    1.  **Horizontal Scaling:** I would put a **Load Balancer (Nginx)** in front.
    2.  **Worker Queue:** I would introduce **Redis + Celery**.
        *   *FastAPI* receives request -> Pushes to Redis Queue -> Returns "Processing ID".
        *   *Python Workers* (multiple GPUs) pull jobs from Queue -> Process -> Write to DB.
        *   *Frontend* polls for completion.

---

## 🐍 Section 2: Python & FastAPI Specifics
**Goal:** Prove you know the language, not just the libraries.

### **Q4: "Explain `async` vs `sync` in Python. Why does it matter for your AI?"**
*   **Concept:** "Synchronous code blocks the thread (Line 1 must finish before Line 2). Asynchronous code yields control while waiting."
*   **In Your Project:**
    *   "When my code calls `gemini.generate_content()`, it takes 3 seconds.
    *   If I used `def scan():`, the server freezes for 3 seconds. No one else can login.
    *   By using `async def scan():` and `await gemini...`, Python pauses *that specific function* and goes to handle other users (like `login` or `profile`) while waiting for Google. This allows one single CPU core to handle 1000s of waiting connections."

### **Q5: "What is Pydantic and why did you use it?"**
*   **Answer:** "Pydantic is a data validation library that uses Python type hints.
    *   **The Reality:** AI models output messy JSON. Sometimes fields are missing.
    *   **My Usage:** I defined a `class MedicineResponse(BaseModel): name: str, dosage: Optional[str]`.
    *   **The Benefit:** If the AI returns a number for the name (`"name": 123`), Pydantic throws a clear validation error *before* it crashes the frontend. It guarantees interface contracts."

---

## 🤖 Section 3: AI, LLMs & Computer Vision
**Goal:** Prove you faced real AI challenges.

### **Q6: "Why Qwen3-VL? Why not just use OpenAI GPT-4 Vision?"**
*   **Cost & Privacy:** "GPT-4 Vision costs $0.01 per image. For 1000 scans/day, that's $300/month. Qwen3-VL runs locally for **free**."
*   **Performance:** "Medical labels have tiny text. In my benchmarks, LLaVA failed to read the 'Expiry Date' on shiny foil wrappers. Qwen3-VL (Vision-Language) has higher resolution support (448x448) compared to the standard 336x336 of older models."

### **Q7: "How did you optimize the prompt? Give me an example."**
*   **The Technique:** "I used **Role Prompting** and **Few-Shot Formatting**.
    *   *Bad Prompt:* 'Read this image.'
    *   *My Prompt:* 'Role: You are a Pharmacist. Task: Extract ONLY the medicine name and dosage. Output Format: JSON key:value. Constraints: Do not add conversational filler.'
    *   *Result:* This reduced the output tokens from 200 (chatty) to 40 (pure JSON), making the response 5x faster."

### **Q8: "What is NDJSON and why use it over REST?"**
*   **Answer:** "NDJSON is **Newline Delimited JSON**.
    *   In the Node.js <-> Python bridge, I needed a way to know when a message *ended*.
    *   TCP/STDOUT streams are continuous. If I send two JSON objects fast, they might arrive as `{...}{...}` (glued together).
    *   By adding a `\n` (newline) at the end of every JSON string in Python (`print(json.dumps(data) + '\n')`), the Node.js side can simply `.split('\n')` to get perfect message frames."

---

## 🛠️ Section 4: DevOps & Troubleshooting (The "Real World")

### **Q9: "The AI service crashed. How do you debug it?"**
*   **Answer:**
    1.  **Check Logs:** I specifically implemented a `backend.log` file in the `logs/` directory.
    2.  **isolate:** I run the `medical_ai_core.py` script manually in the terminal (`python medical_ai_core.py`).
    3.  **Ollama Check:** I run `ollama ps` to see if the model is loaded in VRAM. Often, the issue is that the model was unloaded to save RAM.

### **Q10: "How did you solve the Ngrok URL issue on Mobile?"**
*   **The Pain:** "Mobile apps hardcode the backend URL. Ngrok changes the URL every restart."
*   **The Hack:** "I wrote a Python script `sync_ngrok.py` that:
    1.  Hits the local Ngrok API (`localhost:4040/api/tunnels`).
    2.  Parses the JSON to find the `public_url`.
    3.  **Regex Replaces** the `EXPO_PUBLIC_BACKEND_URL` line in the `.env` file automatically on boot.
    *   This turned a manual 2-minute task into a 0-second automated step."

---

*This document contains the "Hard Skills". Combine it with the "Soft Skills" from the Role Profile to ace the interview.*
