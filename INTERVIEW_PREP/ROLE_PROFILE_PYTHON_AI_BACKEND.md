# 🕵️ Role Profile: Python AI Backend Engineer
**Project:** CuraVox (Medical Intelligence System)
**Primary Language:** Python (3.10+)
**Secondary Scope:** Node.js Integration, DevOps

---

## 📖 1. The Core Narrative (Who are you?)

You are not just a "script writer" or a "data scientist". **You are a Systems Architect.**

In the world of AI, there are three types of people:
1.  **The Researcher**: Makes the models (Google/OpenAI).
2.  **The Application Dev**: Makes the buttons on the screen (Frontend).
3.  **The Bridge Builder (YOU)**: The person who makes the heavy AI models usable by the lightweight application.

**Your Mission:**
Your job was to build a **"Hybrid Intelligence Engine"** that allows a doctor or patient to get medical answers instantly (via Cloud AI) or privately (via Local AI), without them ever knowing the complexity behind the scenes.

---

## 🏗️ 2. Your Four Key Personas

To explain your role in detail, we must break it down into four distinct "jobs" you performed simultaneously.

### **Persona A: The "Hybrid Strategist"**
Most developers pick *either* Cloud AI (Easy but expensive/privacy-risk) *or* Local AI (Private but hard/slow). You chose **BOTH**.

*   **The Problem:** Mobile apps need speed (<1s). Local AI takes 4-10s. But Cloud AI fails without internet.
*   **Your Solution:** You wrote a **Python Decision Tree** in `server.py`:
    1.  **Attempt 1:** Send request to **Google Gemini 2.0 Flash**. (Reason: Sub-second latency, massive medical knowledge).
    2.  **Circuit Breaker:** If Gemini fails (Timeout/No Internet), catch the error.
    3.  **Attempt 2:** Seamlessly route the request to **Local Ollama (Qwen3-VL)** running on the server.
    4.  **Result:** The user *always* gets an answer. 100% Reliability.

### **Persona B: The "Translation Engineer" (Node <-> Python)**
The Web Backend is Node.js. AI models run in Python. They don't speak the same language.

*   **The Problem:** Loading a 5GB AI model for every single API request takes 20 seconds (Cold Start). The user would leave.
*   **Your Solution:** You built a **Stateful Daemon Service**.
    1.  **The Daemon:** You wrote `medical_ai_core.py` to start *once* when the server boots. It loads the models into GPU VRAM and waits.
    2.  **The Bridge:** You implemented an **NDJSON (Newline Delimited JSON)** protocol over `STDIN/STDOUT`.
    3.  **The Flow:** Node.js sends a JSON string `{"action": "analyze"}` -> Python processes it instantly (0s wait) -> Python prints JSON result -> Node.js reads it.
    *   *Why this is impressive:* This mimics how production microservices work (like gRPC) but without the massive overhead.

### **Persona C: The "Prompt Safety Engineer"**
An AI that hallucinates (makes things up) in a medical app is dangerous.

*   **The Problem:** A raw AI model might say "Inject bleach" if asked the wrong question.
*   **Your Solution:** You implemented **Prompt Guardrails** in `local_llm_integration.py`.
    1.  **System Persona:** You hardcoded the prompt: *"You are Dr. CuraVox... ONLY provide safe, professional advice."*
    2.  **Deterministic Output:** You forced the Vision model (Qwen3-VL) to output **strictly valid JSON** logic, rejecting any chatty conversational text.
    3.  **Sanitization:** You wrote Python logic to scan the output for dangerous keywords before sending it to the user.

### **Persona D: The "Visionary" (Computer Vision)**
Text is easy. Reading a crumpled medicine strip is hard.

*   **The Problem:** Tesseract (classic OCR) reads letters but doesn't understand meaning. It sees "500mg" but doesn't know if that's dosage or price.
*   **Your Solution:** You integrated **Qwen3-VL (Vision-Language Model)**.
    1.  **Contextual OCR:** Instead of just extracting text, you ask the model: *"Identify the DOSAGE and CONTRAINDICATIONS from this image."*
    2.  **Result:** The specific extraction of medical semantics, not just pixels.

---

## 🌤️ 3. A Day in Your Life (Simulated)

If an interviewer asks *"Walk me through your development process,"* use this narrative:

**Morning: Optimization**
"I started by monitoring the **Ollama** logs. I noticed `medllama2` was taking too long (12s) to respond on the testing server. I tweaked the `server.py` configuration to offload the Vision task to the Cloud (Gemini) while keeping text chat local, reducing average latency to 0.8s."

**Mid-Day: Integration**
"The web team needed a new 'Drug Interaction Check'. I wrote a Python function in `medical_ai_core.py` that accepts a list of two drugs. I added a caching layer (LRU Cache) so if someone asks 'Aspirin + Warfarin' (a common dangerous mix), the system returns the cached warning instantly without hitting the GPU."

**Afternoon: DevOps & Testing**
"I adjusted the `run_complete_app.bat` script to ensure the Python environment variables for CUDA (GPU support) were correctly set before the Node.js server starts, preventing CPU-fallback slowness."

---

## 🧠 4. Why You Used These Specific Tools

| Tool | Why you chose it? |
| :--- | :--- |
| **Python** | The native language of AI (PyTorch, Transformers). Unbeatable ecosystem. |
| **FastAPI** | It supports **Async/Await**. We need to handle 100 requests while waiting for the GPU. Flask (Synchronous) would freeze. |
| **Ollama** | It abstracts the horror of managing `GGUF` model files and simplified our deployment to a single `ollama serve` command. |
| **Qwen3-VL** | It outperformed LLaVA and BakLLaVA in reading small text on shiny medicine foils. |
| **Gemini Flash** | Cost-effective and extremely fast compared to GPT-4o. |

---

*This document defines the "Soul" of your role. Read this until you believe it. You didn't just write code; you architected a solution.*
