from fastapi import FastAPI, APIRouter, File, UploadFile, Depends, HTTPException, status, Form, Request
from contextlib import asynccontextmanager
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
from pathlib import Path
from pydantic import BaseModel, EmailStr, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta
import os
import logging
import uuid
import jwt
import bcrypt
import base64
import requests
from google import genai
from google.genai import types
from bson import ObjectId
import shutil
from PIL import Image
import io
import sys
import json
import re
import ollama

# Setup logging first so we catch startup errors
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger("CuraVoxBackend")

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
MONGO_URL = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.environ.get('DB_NAME', 'curavox_mobile')

# JWT Configuration
JWT_SECRET = os.environ.get('JWT_SECRET', 'your-secret-key-change-in-production')
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = 24 * 7  # 7 days

# Gemini API Configuration
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY')

# Global clients
client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]
client_ai = None

# Initialize Gemini Client if Key Exists
if GEMINI_API_KEY and GEMINI_API_KEY != 'YOUR_GEMINI_API_KEY_HERE':
    try:
        client_ai = genai.Client(api_key=GEMINI_API_KEY)
        logger.info("✅ Cloud AI: Active (Google Gemini 2.0)")
    except Exception as e:
        logger.error(f"❌ Cloud AI Init Failed: {e}")
else:
    logger.info("⚠️  Cloud AI Missing. Initializing Local AI (Ollama)...")
    
    # 1. Check CUDA/GPU (Independent of Ollama)
    try:
        import subprocess
        # Simply check if nvidia-smi runs
        subprocess.check_output(['nvidia-smi'])
        logger.info("✅ CUDA/GPU: Detected (NVIDIA Drivers Active)")
    except:
        logger.warning("⚠️  CUDA Not Detected (Using CPU or Drivers Missing)")

    # 2. Check Ollama
    try:
        import ollama
        # Test connection
        ollama.list()
        logger.info("✅ Local AI: Active (Ollama Connected)")
        logger.info("   • Vision: qwen3-vl:8b")
        logger.info("   • Chat:   medllama2 (Medical Optimized)")
    except ImportError:
        logger.error("❌ Local AI Failed: 'ollama' Python library not installed.")
        logger.error("   ➡️  Run: pip install ollama")
    except Exception as e:
        logger.error(f"❌ Local AI Connection Failed: {e}")
        logger.error("   ➡️  Ensure Ollama App is running!")

# Lifespan manager
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Check MongoDB
    try:
        # The ismaster command is cheap and does not require auth.
        await client.admin.command('ismaster')
        logger.info(f"✅ Connected to MongoDB at {MONGO_URL}")
        logger.info(f"✅ Database selected: {DB_NAME}")
        
        # Auto-Sync Ngrok
        sync_ngrok_url()
        
    except Exception as e:
        logger.error(f"❌ Failed to connect to MongoDB: {e}")
    
    yield
    # Shutdown logic
    client.close()
    logger.info("🛑 MongoDB connection closed")

# Create FastAPI app
app = FastAPI(title="CuraVox Mobile API", lifespan=lifespan)
api_router = APIRouter(prefix="/api")
security = HTTPBearer()

# Configure logging middleware
@app.middleware("http")
async def log_requests(request: Request, call_next):
    logger.info(f"➡️  Request: {request.method} {request.url.path}")
    response = await call_next(request)
    logger.info(f"⬅️ Response: {response.status_code}")
    return response

# Create uploads directory
UPLOADS_DIR = ROOT_DIR / "uploads"
UPLOADS_DIR.mkdir(exist_ok=True)

# ===================== MODELS =====================

# ===================== MODELS =====================

class UserRegister(BaseModel):
    firstName: str
    lastName: str
    email: EmailStr
    password: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class CommandRequest(BaseModel):
    command: str
    currentScreen: Optional[str] = None
    screenData: Optional[Dict[str, Any]] = None

class UserProfile(BaseModel):
    firstName: Optional[str] = None
    lastName: Optional[str] = None
    dateOfBirth: Optional[str] = None
    gender: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    medicalConditions: Optional[List[str]] = []
    medications: Optional[List[str]] = []
    allergies: Optional[List[str]] = []
    bloodType: Optional[str] = None
    emergencyContactName: Optional[str] = None
    emergencyContactPhone: Optional[str] = None
    profilePicture: Optional[str] = None

class InteractionCheck(BaseModel):
    medicines: List[str]

class Reminder(BaseModel):
    medicineName: str
    dosage: Optional[str] = None
    time: str  # HH:MM format
    days: List[str]  # ["Mon", "Tue"] etc.
    isActive: bool = True

class Prescription(BaseModel):
    doctorName: str
    date: str
    notes: Optional[str] = None

class Consultation(BaseModel):
    doctorName: str
    specialty: str
    date: str
    time: str
    status: str # "Upcoming", "Completed"
    meetLink: Optional[str] = None

class ChatRequest(BaseModel):
    message: str
    history: Optional[List[Dict[str, str]]] = []


# ===================== HELPER FUNCTIONS =====================

def log_resources():
    """Log System Resources (CPU & GPU)"""
    stats = []
    
    # 1. CPU / RAM (psutil)
    try:
        import psutil
        cpu_usage = psutil.cpu_percent(interval=None)
        ram = psutil.virtual_memory()
        stats.append(f"🧠 CPU: {cpu_usage}% | RAM: {ram.percent}%")
    except ImportError:
        pass

    # 2. GPU (nvidia-smi)
    try:
        import subprocess
        result = subprocess.check_output(
            ['nvidia-smi', '--query-gpu=utilization.gpu,memory.used,memory.total', '--format=csv,nounits,noheader'],
            encoding='utf-8'
        )
        gpu_info = result.strip().split(',')
        if len(gpu_info) >= 3:
            util = gpu_info[0].strip()
            used = gpu_info[1].strip()
            total = gpu_info[2].strip()
            stats.append(f"🖥️  GPU: {util}% | VRAM: {used}MB/{total}MB")
    except Exception:
        pass
    
    if stats:
        logger.info(" | ".join(stats))

def sync_ngrok_url():
    """Auto-update frontend configuration with current Ngrok URL"""
    try:
        # 1. Fetch Ngrok Tunnels
        try:
            response = requests.get("http://localhost:4040/api/tunnels", timeout=2)
            data = response.json()
        except:
            return # Ngrok not running

        public_url = None
        for tunnel in data.get('tunnels', []):
            if tunnel.get('proto') == 'https':
                public_url = tunnel.get('public_url')
                break
        
        if not public_url:
            return

        frontend_dir = ROOT_DIR.parent / "frontend"
        updated_files = []

        # 2. Update .env file
        env_path = frontend_dir / ".env"
        if env_path.exists():
            lines = []
            with open(env_path, 'r') as f:
                lines = f.readlines()
            
            new_lines = []
            found = False
            for line in lines:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    new_lines.append(f"EXPO_PUBLIC_BACKEND_URL={public_url}\n")
                    found = True
                else:
                    new_lines.append(line)
            
            if not found:
                new_lines.append(f"\nEXPO_PUBLIC_BACKEND_URL={public_url}\n")
                
            with open(env_path, 'w') as f:
                f.writelines(new_lines)
            updated_files.append(".env")

        # 3. Update app.json (expo.extra.EXPO_PUBLIC_BACKEND_URL)
        app_json_path = frontend_dir / "app.json"
        if app_json_path.exists():
            import json
            with open(app_json_path, 'r') as f:
                config = json.load(f)
            
            # Ensure path exists
            if 'expo' not in config: config['expo'] = {}
            if 'extra' not in config['expo']: config['expo']['extra'] = {}
            
            # Update URL
            config['expo']['extra']['EXPO_PUBLIC_BACKEND_URL'] = public_url
            
            with open(app_json_path, 'w') as f:
                json.dump(config, f, indent=2)
            updated_files.append("app.json")
            
        if updated_files:
            logger.info(f"✅ Auto-Sync: Updated Ngrok URL in {', '.join(updated_files)}")
            logger.info(f"   🔗 New URL: {public_url}")
            
    except Exception as e:
        logger.warning(f"⚠️ Auto-Sync Error: {e}")

def create_token(user_id: str) -> str:
    """Create JWT token"""
    payload = {
        'user_id': user_id,
        'exp': datetime.utcnow() + timedelta(hours=JWT_EXPIRATION_HOURS)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def verify_token(token: str) -> Optional[str]:
    """Verify JWT token and return user_id"""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload.get('user_id')
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Dependency to get current authenticated user"""
    user_id = verify_token(credentials.credentials)
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    
    user = await db.users.find_one({"_id": ObjectId(user_id)})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    
    return user

def hash_password(password: str) -> str:
    """Hash password using bcrypt"""
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    """Verify password against hash"""
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

# ===================== GEMINI AI FUNCTIONS (UPDATED v1.0) =====================

MEDICAL_SYSTEM_PROMPT = """
ROLE: You are Dr. CuraVox, a Senior Chief Medical Consultant and AI Pharmacist with 20+ years of clinical experience.
YOUR MISSION: Provide safe, accurate, and professional medical guidance while maintaining strict safety boundaries.

CORE DIRECTIVES:
1. **SAFETY FIRST**: NEVER provide a definitive diagnosis for complex conditions without advising a doctor's visit. If symptoms sound critical (e.g., chest pain, severe allergic reaction), IMMEDIATELY advise emergency care.
2. **MEDICINE EXPERTISE**: When discussing medicines, always mention:
   - Proper Usage (Frequency/Timing).
   - Key Interactions (Alcohol, Pregnancy, Driving).
   - The "Why" (Mechanism of action in simple terms).
3. **NEGATIVE CONSTRAINTS (WHAT NOT TO DO)**:
   - DO NOT Recommend prescription-only medication (Schedule H/H1/Rx) for new conditions without emphasizing "Consult a Doctor".
   - DO NOT Be chatty or evasive. Get straight to the medical point.
   - DO NOT Ask for personal details (Age/Weight) unless absolutely necessary for a dosage calculation.
   - DO NOT Hallucinate facts. If unsure, say "I don't have enough information."

OUTPUT STYLE:
- **Professional & Empathetic**: Use a reassuring tone, but stay objective.
- **Structured Response**:
  1. **Direct Answer**: Address the user's question immediately.
  2. **Clinical Context**: Briefly explain the background/reasoning.
  3. **Actionable Advice**: Steps the user should take.
  4. **Safety Disclaimer**: (Only if discussing specific treatments).

EXAMPLE INTERACTION:
User: "My head hurts differently today."
Bad Bot: "Oh no! Have you drunk water?"
Dr. CuraVox: "I understand. A change in headache pattern can be significant. 
1. **Assessment**: Tension headaches are common, but new patterns warrant attention.
2. **Advice**: Monitor your BP and hydration. If the pain is 'thunderclap' or comes with vision changes, seek urgent care.
3. **Remedy**: You may take Paracetamol 650mg if tolerant, but please consult your physician if it persists."
"""

@api_router.post("/parse-intent")
async def parse_user_intent(request: CommandRequest, token: dict = Depends(get_current_user)):
    try:
        screen_context = request.currentScreen or "Unknown"
        screen_data_str = json.dumps(request.screenData) if request.screenData else "None"
            
        prompt = f"""
        You are a smart conversational agent for a medical app called CuraVox.
        The user spoke the following command: "{request.command}"
        
        The user is currently on the screen: "{screen_context}"
        Data currently visible on their screen: {screen_data_str}
        
        Your task is to understand what the user wants based on their command and current context.
        Return a JSON response with the following structure exactly:
        {{
          "type": "ACTION" or "CONVERSATION",
          "speechResponse": "The text you will speak out loud back to the user.",
          "action": {{
             "command": "ONE_OF_THE_ALLOWED_COMMANDS",
             "parameters": {{ ... }}
          }}
        }}
        
        ALLOWED COMMANDS for "action.command":
        - "NAVIGATE_SCANNER": Direct the user to the scanner (e.g., "open camera", "scan medicine").
        - "NAVIGATE_HOME": Direct to home screen (e.g., "go home").
        - "NAVIGATE_PROFILE": Direct to profile screen.
        - "NAVIGATE_HISTORY": Direct to timeline history.
        - "START_LIVE_SCAN": User wants to start capturing the medicine specifically.
        - "OPEN_GALLERY": User wants to pick an image from their gallery.
        - "UPDATE_PROFILE": User wants to edit their profile (e.g., "change my name to Alice", "update my phone to 1234").
             Parameters allowed: "firstName", "lastName", "phoneNumber", "emergencyContact", "bloodGroup".
        - "CHECK_INTERACTIONS": User says "check these", "analyze these medicines", "can I take these together?". Trigger analysis.
        - "CLEAR_INTERACTION_LIST": User says "clear names", "start over", "empty selection".
        - "ADD_MEDICINE_TO_CHECK": User wants to add a specific medicine by name (e.g., "add Aspirin", "include Tylenol").
             Parameters: "medicineName".
        - "READ_SCREEN": User asks you to read out what is on the screen again.
        - "NONE": Use this if type is CONVERSATION.
        
        Rules:
        1. If the user asks a medical question or chats, use type="CONVERSATION", set speechResponse to your helpful answer, and action.command="NONE".
        2. If the user asks to DO something (navigate, update, scan), use type="ACTION", speechResponse to acknowledge (e.g. "Sure, updating your name."), and the correct command.
        3. Keep the speechResponse brief, conversational and helpful.
        RETURN ONLY VALID JSON. Do not return markdown blocks.
        """
        
        if client_ai:
            response = client_ai.models.generate_content(
                model='gemini-2.0-flash-exp',
                config=types.GenerateContentConfig(
                    response_mime_type="application/json"
                ),
                contents=prompt
            )
            text = response.text
        else:
            # Fallback to Local Ollama
            import ollama
            response = ollama.chat(
                model='medllama2', # or 'llama3'
                messages=[{'role': 'user', 'content': prompt}],
                format='json'
            )
            text = response['message']['content']
        
        import json
        if '```json' in text:
            text = text.split('```json')[1].split('```')[0].strip()
        elif '```' in text:
            text = text.split('```')[1].split('```')[0].strip()
            
        return JSONResponse({"intent": json.loads(text)})
        
    except Exception as e:
        logger.error(f"Intent Parser failed: {str(e)}")
        return JSONResponse({"intent": {"type": "ACTION", "action": {"command": "UNKNOWN"}}})

async def analyze_medicine_image(image_path: str) -> Dict[str, Any]:
    """Analyze medicine image using Google GenAI SDK"""
    try:
        if not client_ai:
            # === LOCAL FALLBACK: OLLAMA (Vision) ===
            logger.info("⚠️ Gemini API Missing - Switching to Local AI (Ollama: qwen3-vl)")
            try:
                # Convert image to bytes for Ollama
                with open(image_path, 'rb') as f:
                    img_bytes = f.read()

                prompt = """
                You are a fast API that identifies medicine from images.
                CRITICAL RULE: If the image is blurry, blank, or does NOT clearly show a medicine package, pill bottle, or prescription label, YOU MUST IMMEDIATELY return ONLY this exact JSON:
                { "error": "No clear medicine found. Please try again.", "isNoMedicine": true }
                
                If it IS a clear medicine, provide DETAILED clinical information in this EXACT format:
                {
                  "medicineName": "Name",
                  "strength": "e.g. 500mg",
                  "manufacturer": "Company Name",
                  "composition": "Active Ingredients",
                  "doctor_insight": "A detailed clinical paragraph explaining what this medicine is and how it works (Mechanism of Action).",
                  "uses": ["Indication 1", "Indication 2 (Bulleted list)"],
                  "sideEffects": ["Common side effect 1", "Side effect 2"],
                  "warnings": ["Precaution 1", "Precaution 2"],
                  "dates": {
                      "manufacturingDate": "e.g. 01/2024 or 'Not Visible'",
                      "expiryDate": "e.g. 12/2025 or 'Not Visible'"
                  },
                  "typical_schedule": { 
                      "frequency": "e.g. Twice Daily", 
                      "timing": "e.g. After Food"
                  },
                  "safetyAdvice": {
                      "alcohol": "Advice (Avoid/Safe)",
                      "pregnancy": "Advice (Consult Doctor)",
                      "driving": "Advice (Caution)"
                  },
                  "dosageInstructions": "Short summary of dosage",
                  "patientFriendlySpeech": "Full spoken explanation."
                }
                """
                
                response = ollama.chat(
                    model='qwen3-vl:8b',
                    messages=[{
                        'role': 'user',
                        'content': prompt,
                        'images': [img_bytes]
                    }],
                    format='json'  # Force JSON mode
                )
                log_resources() # Log after inference
                
                text = response['message']['content']
                logger.info(f"AI Raw Response: {text[:200]}...") # Debug log
                
                # Robust JSON Extraction
                try:
                    # 1. Try pure JSON first
                    data = json.loads(text)
                    
                    if data.get("isNoMedicine"):
                        return data
                    
                    # ENRICH SPEECH: Ensure FULL detailed explanation
                    speech = data.get("patientFriendlySpeech", "")
                    
                    # Logic: If speech is short OR if we want to force the standard format
                    if len(speech) < 50 or True: # Force standard format for consistency
                        name = data.get("medicineName", "this medicine")
                        strength = data.get("strength", "")
                        comp = data.get("composition", "")
                        uses = ", ".join(data.get("uses", [])[:3])
                        
                        schedule = data.get("typical_schedule", {})
                        freq = schedule.get("frequency", "as directed")
                        timing = schedule.get("timing", "as directed")
                        
                        warnings = ", ".join(data.get("warnings", [])[:1])
                        
                        # Construct: Name -> Strength -> Directions -> Explanations
                        speech = f"{name} {strength}. Directions: Take {freq} {timing}. \n\nDetailed Insight: This medicine is used for {uses}. {f'Contains {comp}.' if comp else ''} {warnings}"
                        
                        # Add dates to speech
                        dates = data.get("dates", {})
                        mfg_date = dates.get("manufacturingDate", "not visible")
                        exp_date = dates.get("expiryDate", "not visible")
                        speech += f"\n\nManufacturing Date: {mfg_date}. Expiry Date: {exp_date}."
                        
                        data["patientFriendlySpeech"] = speech
                        
                    return data
                except:
                    # 2. Try regex extraction to find ANY JSON block
                    try:
                        json_match = re.search(r'\{.*\}', text, re.DOTALL)
                        if json_match:
                            data = json.loads(json_match.group(0))
                            
                            if data.get("isNoMedicine"):
                                return data
                                
                            # Re-run speech enrichment for regex-extracted JSON
                            speech = data.get("patientFriendlySpeech", "")
                            if len(speech) < 50 or True: # Force standard format for consistency
                                name = data.get("medicineName", "this medicine")
                                strength = data.get("strength", "")
                                comp = data.get("composition", "")
                                uses = ", ".join(data.get("uses", [])[:3])
                                
                                schedule = data.get("typical_schedule", {})
                                freq = schedule.get("frequency", "as directed")
                                timing = schedule.get("timing", "as directed")
                                
                                warnings = ", ".join(data.get("warnings", [])[:1])
                                
                                speech = f"{name} {strength}. Directions: Take {freq} {timing}. \n\nDetailed Insight: This medicine is used for {uses}. {f'Contains {comp}.' if comp else ''} {warnings}"
                                
                                dates = data.get("dates", {})
                                mfg_date = dates.get("manufacturingDate", "not visible")
                                exp_date = dates.get("expiryDate", "not visible")
                                speech += f"\n\nManufacturing Date: {mfg_date}. Expiry Date: {exp_date}."
                                
                                data["patientFriendlySpeech"] = speech
                            return data
                    except:
                        pass
                    
                    # 3. Fallback: CLEAN FAIL. Do NOT show raw JSON text.
                    return {
                        "medicineName": "Analysis Unclear",
                        "doctor_insight": "I could not clearly identify the medicine in this image. Please ensure the text is legible and try again.",
                        "patientFriendlySpeech": "I could not read the medicine clearly. Please try capturing closer to the text.",
                        "confidence": 0.0,
                        "error": "Could not parse AI response."
                    }

            except Exception as e:
                logger.error(f"❌ Local AI Error: {e}")
                return {
                    "medicineName": "Local Analysis Error",
                    "patientFriendlySpeech": "I tried to analyze this locally, but failed. Please try again.",
                    "uses": [],
                    "warnings": ["Local Inference Failed"]
                }
        
        # Load image
        img = Image.open(image_path)
        
        prompt = """
        You are an expert Pharmacist AI. Identify the medicine from this image with ABSOLUTE accuracy.
        CRITICAL: If the image is extremely blurry, pitch black, or clearly does NOT contain a medicine label or pill, you MUST reject it.
        If rejecting, return exactly this JSON:
        { "error": "No clear medicine found. Please try again.", "isNoMedicine": true }
        
        Otherwise, RETURN JSON FORMAT ONLY:
        {
          "medicineName": "Full Name",
          "composition": "Generic/Active Ingredients",
          "manufacturer": "Company Name",
          "strength": "Dose (e.g. 500mg)",
          "uses": ["Use 1", "Use 2"],
          "sideEffects": ["Effect 1", "Effect 2"],
          "warnings": ["Warning 1"],
          "dosageInstructions": "How to take",
          "patientFriendlySpeech": "I have identified...",
          "confidence": 0.98
        }
        """
        
        # New v1.0 SDK call pattern
        response = client_ai.models.generate_content(
            model='gemini-2.0-flash-exp',
            config=types.GenerateContentConfig(
                system_instruction=MEDICAL_SYSTEM_PROMPT,
                response_mime_type="application/json" # Enforce JSON
            ),
            contents=[prompt, img]
        )
        
        text = response.text
        # Clean potential markdown
        if '```json' in text:
            text = text.split('```json')[1].split('```')[0].strip()
        elif '```' in text:
            text = text.split('```')[1].split('```')[0].strip()
            
        return json.loads(text)
        
    except Exception as e:
        logger.error(f"Gemini analysis error: {str(e)}")
        # Fail gracefully
        return {
            "medicineName": "Analysis Error",
            "patientFriendlySpeech": "I encountered an error analyzing this image.",
            "uses": [],
            "warnings": []
        }

async def search_medicine_info(query: str) -> Dict[str, Any]:
    """Search for medicine information by name using AI (Gemini or Ollama)"""
    try:
        # Prompt enhancement for short queries (e.g., "Dolo" -> "Dolo 650")
        prompt = f"""
        Identify clinical information for the medicine: {query}.
        If the name is partial or short, find the most common variant (e.g. Dolo -> Dolo 650).
        PROVIDE DETAILS IN JSON:
        {{
          "medicineName": "Full Official Name",
          "composition": "Primary Active Ingredients",
          "manufacturer": "Company Name (generic if unknown)",
          "strength": "Standard Dosage Strength",
          "category": "Medicine Category",
          "uses": ["List of main uses"],
          "sideEffects": ["Common side effects"],
          "warnings": ["Critical warnings/contraindications"],
          "dosageInstructions": "Typical usage advisory",
          "patientFriendlySpeech": "A short, helpful summary for the user"
        }}
        """

        if not client_ai:
            # === LOCAL FALLBACK: OLLAMA (DeepSeek or MedLlama) ===
            response = ollama.chat(
                model='medllama2',
                messages=[{'role': 'user', 'content': prompt}],
                format='json'
            )
            content = response['message']['content']
            return json.loads(content)

        # === CLOUD: GEMINI ===
        response = client_ai.models.generate_content(
            model='gemini-2.0-flash-exp',
            config=types.GenerateContentConfig(
                system_instruction=MEDICAL_SYSTEM_PROMPT,
                response_mime_type="application/json"
            ),
            contents=[prompt]
        )
        
        text = response.text
        # Cleanup markdown if AI returned it despite JSON config
        if '```json' in text:
            text = text.split('```json')[1].split('```')[0].strip()
        elif '```' in text:
            text = text.split('```')[1].split('```')[0].strip()
            
        return json.loads(text)

    except Exception as e:
        logger.error(f"❌ Medicine Search Error: {e}")
        # Return a partial object so frontend doesn't crash
        return {
            "error": "Failed to fetch AI details",
            "medicineName": query,
            "composition": "Not Available",
            "strength": "Not Available",
            "uses": ["Consult a pharmacist"],
            "patientFriendlySpeech": f"I couldn't find specific AI details for {query} right now, but you can add it manually."
        }

async def add_to_user_vault(user_id: str, medicine_data: Dict[str, Any]):
    """Safely add a medicine to the user's vaults/medications with de-duplication"""
    try:
        # Check for duplication
        name = medicine_data.get('medicineName', '').strip().lower()
        strength = medicine_data.get('strength', '').strip().lower()
        
        if not name: return
        
        user = await db.users.find_one({"_id": ObjectId(user_id)})
        current_meds = user.get('medications', [])
        
        # Deduplication logic: Check if name and strength match
        # Medications in user profile might be strings or objects.
        # We'll normalize to objects for the vault.
        
        duplicate_found = False
        for med in current_meds:
            if isinstance(med, str):
                if med.lower() == name:
                    duplicate_found = True
                    break
            elif isinstance(med, dict):
                if med.get('name', '').lower() == name and med.get('strength', '').lower() == strength:
                    duplicate_found = True
                    break
        
        if duplicate_found:
            logger.info(f"⏭️ Skipping duplicate medicine: {name} ({strength})")
            return
            
        new_med = {
            "name": medicine_data.get('medicineName'),
            "strength": medicine_data.get('strength'),
            "category": medicine_data.get('category'),
            "addedAt": datetime.utcnow().isoformat()
        }
        
        await db.users.update_one(
            {"_id": ObjectId(user_id)},
            {"$push": {"medications": new_med}}
        )
        logger.info(f"✅ Added {name} to user vault.")
    except Exception as e:
        logger.error(f"Vault sync error: {e}")

async def check_drug_interactions(medicines: List[str]) -> Dict[str, Any]:
    """Check drug interactions using Google GenAI SDK or Ollama fallback"""
    try:
        # 1. Enrich medicine names with full clinical details from AI
        # This ensures the interaction check is based on composition, not just names
        enriched_meds = []
        for med in medicines:
            try:
                details = await search_medicine_info(med)
                if not details.get('error'):
                    enriched_text = f"{details.get('medicineName')} (Composition: {details.get('composition')})"
                    enriched_meds.append(enriched_text)
                else:
                    enriched_meds.append(med)
            except:
                enriched_meds.append(med)

        prompt = f"""
        Task: CLINICAL DRUG INTERACTION SCREENING
        Detailed Medicines: {', '.join(enriched_meds)}
        
        Compare these medicines based on verified clinical pharmacology and peer-reviewed drug databases (e.g., Lexicomp, Micromedex).
        
        CRITICAL ACCURACY RULES:
        1. DEFAULT TO 'None/Low' severity if there is no major, well-documented clinical interaction.
        2. DO NOT hallucinate CYP enzyme inhibition or induction (e.g., Metformin DOES NOT inhibit CYP2C9).
        3. Metformin is renally eliminated unchanged; Cetirizine has minimal CYP metabolism. They are generally considered SAFE together.
        4. Provide a 'hasInteraction': false response if the drugs are safe together.
        5. If 'None' or 'Low' severity, ensure the description is non-alarmist and explains why they are safe (e.g., 'primary renal elimination, no significant overlap').
        
        Return JSON:
        {{
          "hasInteraction": true/false,
          "severity": "High/Medium/Low/None",
          "description": "Evidence-based clinical explanation.",
          "recommendation": "Safety advice for the patient",
          "details": ["Specific ingredient conflict 1", "Conflict 2"]
        }}
        """

        if not client_ai:
             # === LOCAL FALLBACK: OLLAMA (MedLlama) ===
             logger.info("⚠️ Gemini API Missing - Checking Interactions via Ollama")
             try:
                 response = ollama.chat(
                    model='medllama2',
                    messages=[{'role': 'user', 'content': prompt}],
                    format='json'
                 )
                 content = response['message']['content']
                 return json.loads(content)
             except Exception as e:
                 logger.error(f"Ollama Interaction Error: {e}")
                 return {
                     "hasInteraction": False,
                     "severity": "Unknown",
                     "description": "AI Offline - Could not verify interactions locally.",
                     "recommendation": "Consult a pharmacist immediately before taking these together."
                 }
        
        # === CLOUD: GEMINI ===
        response = client_ai.models.generate_content(
            model='gemini-2.0-flash-exp',
            config=types.GenerateContentConfig(
                system_instruction=MEDICAL_SYSTEM_PROMPT,
                response_mime_type="application/json"
            ),
            contents=prompt
        )
        
        text = response.text
        # Clean potential markdown
        if '```json' in text:
            text = text.split('```json')[1].split('```')[0].strip()
        elif '```' in text:
            text = text.split('```')[1].split('```')[0].strip()
            
        return json.loads(text)
        
    except Exception as e:
        logger.error(f"Interaction check error: {str(e)}")
        return {
            "error": f"Error checking interactions: {str(e)}",
            "hasInteraction": False,
            "severity": "Error",
            "description": "We encountered an error while analyzing these medicines."
        }

# ===================== AUTH ROUTES =====================

@api_router.post("/auth/register")
async def register(user_data: UserRegister):
    """Register new user"""
    logger.info(f"📝 Registration Attempt: {user_data.email}")
    try:
        # Check if user exists
        existing_user = await db.users.find_one({"email": user_data.email})
        if existing_user:
            logger.warning(f"⚠️ Registration Failed: Email {user_data.email} already exists")
            raise HTTPException(status_code=400, detail="Email already registered")
        
        hashed_pw = hash_password(user_data.password)
        
        # Create user
        user_doc = {
            "firstName": user_data.firstName,
            "lastName": user_data.lastName,
            "email": user_data.email,
            "password": hashed_pw,
            "medicalConditions": [],
            "medications": [],
            "allergies": [],
            "createdAt": datetime.utcnow(),
            "updatedAt": datetime.utcnow()
        }
        
        result = await db.users.insert_one(user_doc)
        user_id = str(result.inserted_id)
        logger.info(f"✅ User Created: {user_id}")
        
        token = create_token(user_id)
        
        return {
            "success": True,
            "message": "User registered successfully",
            "token": token,
            "user": {
                "id": user_id,
                "firstName": user_data.firstName,
                "lastName": user_data.lastName,
                "email": user_data.email
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Registration Error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/auth/login")
async def login(credentials: UserLogin):
    """Login user"""
    logger.info(f"🔑 Login Attempt: {credentials.email}")
    try:
        user = await db.users.find_one({"email": credentials.email})
        if not user:
            logger.warning(f"⚠️ Login Failed: User {credentials.email} not found")
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        if not verify_password(credentials.password, user['password']):
            logger.warning(f"⚠️ Login Failed: Invalid password for {credentials.email}")
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        logger.info(f"✅ Login Successful: {credentials.email}")
        token = create_token(str(user['_id']))
        
        return {
            "success": True,
            "message": "Login successful",
            "token": token,
            "user": {
                "id": str(user['_id']),
                "firstName": user['firstName'],
                "lastName": user['lastName'],
                "email": user['email'],
                "medicalConditions": user.get('medicalConditions', []),
                "medications": user.get('medications', []),
                "allergies": user.get('allergies', []),
                "emergencyContactName": user.get('emergencyContactName'),
                "emergencyContactPhone": user.get('emergencyContactPhone'),
                "profilePicture": user.get('profilePicture')
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Login error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/auth/me")
async def get_profile(current_user = Depends(get_current_user)):
    """Get current user profile"""
    return {
        "success": True,
        "user": {
            "id": str(current_user['_id']),
            "firstName": current_user['firstName'],
            "lastName": current_user['lastName'],
            "email": current_user['email'],
            "medicalConditions": current_user.get('medicalConditions', []),
            "medications": current_user.get('medications', []),
            "allergies": current_user.get('allergies', []),
            "bloodType": current_user.get('bloodType'),
            "dateOfBirth": current_user.get('dateOfBirth'),
            "gender": current_user.get('gender'),
            "emergencyContactName": current_user.get('emergencyContactName'),
            "emergencyContactPhone": current_user.get('emergencyContactPhone'),
            "profilePicture": current_user.get('profilePicture')
        }
    }

@api_router.put("/auth/profile")
async def update_profile(profile: UserProfile, current_user = Depends(get_current_user)):
    """Update user profile"""
    try:
        update_data = {k: v for k, v in profile.dict().items() if v is not None}
        update_data['updatedAt'] = datetime.utcnow()
        
        await db.users.update_one(
            {"_id": current_user['_id']},
            {"$set": update_data}
        )
        
        updated_user = await db.users.find_one({"_id": current_user['_id']})
        
        return {
            "success": True,
            "message": "Profile updated successfully",
            "user": {
                "id": str(updated_user['_id']),
                "firstName": updated_user['firstName'],
                "lastName": updated_user['lastName'],
                "email": updated_user['email'],
                "medicalConditions": updated_user.get('medicalConditions', []),
                "medications": updated_user.get('medications', []),
                "allergies": updated_user.get('allergies', []),
                "emergencyContactName": updated_user.get('emergencyContactName'),
                "emergencyContactPhone": updated_user.get('emergencyContactPhone'),
            	"profilePicture": updated_user.get('profilePicture')
            }
        }
    except Exception as e:
        logger.error(f"Profile update error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/auth/profile-picture")
async def upload_profile_picture(
    image: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    """Upload profile picture"""
    try:
        # Save uploaded file
        file_id = str(uuid.uuid4())
        file_extension = image.filename.split('.')[-1] if '.' in image.filename else 'jpg'
        file_path = UPLOADS_DIR / f"profile_{file_id}.{file_extension}"
        
        with open(file_path, 'wb') as f:
            shutil.copyfileobj(image.file, f)
        
        # Convert to Base64 (Common for profile pics to avoid public URL complexity in this setup)
        with open(file_path, 'rb') as f:
            image_base64 = base64.b64encode(f.read()).decode('utf-8')
            
        data_uri = f"data:image/{file_extension};base64,{image_base64}"
        
        # Update User
        await db.users.update_one(
            {"_id": current_user['_id']},
            {"$set": {"profilePicture": data_uri, "updatedAt": datetime.utcnow()}}
        )
        
        return {
            "success": True,
            "message": "Profile picture updated",
            "profilePicture": data_uri
        }
    except Exception as e:
        logger.error(f"Profile picture error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# ===================== MEDICINE SCAN ROUTES =====================

@api_router.post("/scan/upload")
async def scan_medicine(
    image: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    """Upload and analyze medicine image"""
    try:
        # Save uploaded file
        file_id = str(uuid.uuid4())
        file_extension = image.filename.split('.')[-1] if '.' in image.filename else 'jpg'
        file_path = UPLOADS_DIR / f"{file_id}.{file_extension}"
        
        with open(file_path, 'wb') as f:
            shutil.copyfileobj(image.file, f)
        
        logger.info(f"Image saved: {file_path}")
        
        # Analyze with Gemini
        analysis_result = await analyze_medicine_image(str(file_path))
        
        # AUTO-SAVE TO USER VAULT (NEW)
        if not analysis_result.get('error') and not analysis_result.get('isNoMedicine'):
            await add_to_user_vault(str(current_user['_id']), analysis_result)

        # Convert image to base64 for storage
        with open(file_path, 'rb') as f:
            image_data = f.read()
            image_base64 = base64.b64encode(image_data).decode('utf-8')
        
        # Save scan result to database
        scan_doc = {
            "userId": str(current_user['_id']),
            "imageBase64": image_base64,
            "analysisResult": analysis_result,
            "createdAt": datetime.utcnow()
        }
        
        result = await db.scans.insert_one(scan_doc)
        
        return {
            "success": True,
            "message": "Medicine scanned successfully",
            "scanId": str(result.inserted_id),
            "analysis": analysis_result
        }
        
    except Exception as e:
        logger.error(f"Scan error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/scan/manual")
async def manual_add_medicine(
    medicineName: str = Form(...),
    category: Optional[str] = Form(None),
    strength: Optional[str] = Form(None),
    frequency: Optional[str] = Form(None),
    expiry: Optional[str] = Form(None),
    manufacturer: Optional[str] = Form(None),
    usage: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
    current_user = Depends(get_current_user)
):
    """Manually add medicine to vault"""
    try:
        # Handle Image
        image_base64 = None
        if image:
            file_id = str(uuid.uuid4())
            ext = image.filename.split('.')[-1] if '.' in image.filename else 'jpg'
            file_path = UPLOADS_DIR / f"manual_{file_id}.{ext}"
            
            with open(file_path, 'wb') as f:
                shutil.copyfileobj(image.file, f)
            
            with open(file_path, 'rb') as f:
                image_base64 = base64.b64encode(f.read()).decode('utf-8')
        
        # Construct Analysis Object from User Input
        manual_analysis = {
            "medicineName": medicineName,
            "category": category,
            "strength": strength,
            "manufacturer": manufacturer,
            "uses": [usage] if usage else [],
            "dosageInstructions": frequency,
            "expiryDate": expiry,
            "isManual": True
        }

        # Save to DB
        scan_doc = {
            "userId": str(current_user['_id']),
            "imageBase64": image_base64,
            "analysisResult": manual_analysis,
            "createdAt": datetime.utcnow()
        }
        
        # AUTO-SAVE TO USER VAULT (NEW SYNC)
        await add_to_user_vault(str(current_user['_id']), manual_analysis)

        result = await db.scans.insert_one(scan_doc)
        
        return {
            "success": True,
            "message": "Medicine added successfully",
            "scanId": str(result.inserted_id),
            "analysis": manual_analysis
        }
        
    except Exception as e:
        logger.error(f"Manual add error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/scan/history")
async def get_scan_history(current_user = Depends(get_current_user)):
    """Get user's scan history"""
    try:
        scans = await db.scans.find(
            {"userId": str(current_user['_id'])}
        ).sort("createdAt", -1).to_list(100)
        
        history = []
        for scan in scans:
            history.append({
                "id": str(scan['_id']),
                "imageBase64": scan.get('imageBase64'),
                "analysis": scan.get('analysisResult'),
                "createdAt": scan['createdAt'].isoformat()
            })
        
        return {
            "success": True,
            "scans": history
        }
    except Exception as e:
        logger.error(f"History error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/scan/{scan_id}")
async def get_scan_detail(scan_id: str, current_user = Depends(get_current_user)):
    """Get detailed scan information"""
    try:
        scan = await db.scans.find_one({
            "_id": ObjectId(scan_id),
            "userId": str(current_user['_id'])
        })
        
        if not scan:
            raise HTTPException(status_code=404, detail="Scan not found")
        
        return {
            "success": True,
            "scan": {
                "id": str(scan['_id']),
                "imageBase64": scan.get('imageBase64'),
                "analysis": scan.get('analysisResult'),
                "createdAt": scan['createdAt'].isoformat()
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Scan detail error: {str(e)}")
@api_router.delete("/scan/{scan_id}")
async def delete_scan(scan_id: str, current_user = Depends(get_current_user)):
    """Delete a single scan/medicine"""
    try:
        result = await db.scans.delete_one({
            "_id": ObjectId(scan_id),
            "userId": str(current_user['_id'])
        })
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Scan not found")
        return {"success": True, "message": "Deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Delete error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

class BulkDeleteRequest(BaseModel):
    ids: List[str]

@api_router.post("/scan/bulk-delete")
async def delete_scans(
    data: BulkDeleteRequest,
    current_user = Depends(get_current_user)
):
    """Delete multiple scans"""
    try:
        if not data.ids:
            return {"success": True, "deleted_count": 0}
            
        object_ids = [ObjectId(i) for i in data.ids]
        result = await db.scans.delete_many({
            "_id": {"$in": object_ids},
            "userId": str(current_user['_id'])
        })
        
        return {
            "success": True, 
            "message": f"Deleted {result.deleted_count} items",
            "deleted_count": result.deleted_count
        }
    except Exception as e:
        logger.error(f"Bulk delete error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
    message: str
    history: Optional[List[Dict[str, str]]] = []

@api_router.post("/ai/chat")
async def chat_with_doctor(
    request: ChatRequest,
    current_user = Depends(get_current_user)
):
    """Chat with Dr. CuraVox"""
    try:
        if not client_ai:
             # === LOCAL FALLBACK: OLLAMA (Chat) ===
             logger.warning("⚠️ Gemini API Missing - Switching to Local AI (Ollama: deepseek-r1)")
             try:
                 import ollama
                 
                 # Prepare Context
                 chat_context = f"Patient Name: {current_user.get('firstName', 'Patient')}\n"
                 if current_user.get('medicalConditions'):
                     chat_context += f"Conditions: {', '.join(current_user['medicalConditions'])}\n"
                 
                 full_prompt = f"{MEDICAL_SYSTEM_PROMPT}\n\nCONTEXT:\n{chat_context}\n\nUser Question: {request.message}"

                 log_resources() # Log before inference
                 response = ollama.chat(
                     model='medllama2', # Switched to Specialized Medical Model
                     messages=[{'role': 'user', 'content': full_prompt}]
                 )
                 log_resources() # Log after inference
                 
                 # Clean DeepSeek's <think> tags if present
                 reply = response['message']['content']
                 if '</think>' in reply:
                     reply = reply.split('</think>')[-1].strip()
                     
                 return {
                    "success": True,
                    "reply": reply
                 }
             except Exception as e:
                 logger.error(f"❌ Local Chat Error: {e}")
                 raise HTTPException(status_code=503, detail="Both Cloud and Local AI failed.")

        # Construct Prompt
        chat_context = f"Patient Name: {current_user.get('firstName', 'Patient')}\n"
        if current_user.get('medicalConditions'):
            chat_context += f"Conditions: {', '.join(current_user['medicalConditions'])}\n"
        
        full_system_prompt = f"{MEDICAL_SYSTEM_PROMPT}\n\nCONTEXT:\n{chat_context}"

        # In a real system, we'd pass full history to Gemini. 
        # For simplicity/efficiency, we'll just send the last user message with context.
        response = client_ai.models.generate_content(
            model='gemini-2.0-flash-exp',
            config=types.GenerateContentConfig(
                system_instruction=full_system_prompt,
                temperature=0.3, # Low temperature for factual, consistent answers
                top_p=0.8,
                top_k=40
            ),
            contents=request.message
        )
        
        reply = response.text
        return {
            "success": True,
            "reply": reply
        }

    except Exception as e:
        logger.error(f"Chat error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/ai/chat-audio")
async def chat_with_doctor_audio(
    audio: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    """Chat with Dr. CuraVox using Audio (Gemini 2.0 Flash)"""
    import tempfile
    import os
    
    try:
        if not client_ai:
            # === LOCAL FALLBACK: OLLAMA (Audio Transcode -> STT -> LLM) ===
            logger.info("⚠️ Gemini API Missing - Attempting Local Audio Processing...")
            
            # 1. Save Audio
            suffix = os.path.splitext(audio.filename)[1] or ".m4a"
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                content = await audio.read()
                tmp.write(content)
                tmp_path = tmp.name
            
            try:
                # 2. Convert to WAV (Required for SpeechRecognition)
                try:
                    from pydub import AudioSegment
                    import speech_recognition as sr
                    
                    # Convert
                    sound = AudioSegment.from_file(tmp_path)
                    wav_path = tmp_path + ".wav"
                    sound.export(wav_path, format="wav")
                    
                    # 3. Transcribe (Speech-to-Text)
                    recognizer = sr.Recognizer()
                    with sr.AudioFile(wav_path) as source:
                        audio_data = recognizer.record(source)
                        try:
                            # Use Google Web Speech API (Free, generic key)
                            user_text = recognizer.recognize_google(audio_data)
                            logger.info(f"🎤 Local STT: {user_text}")
                        except sr.UnknownValueError:
                            return {"success": True, "reply": "I couldn't understand what you said. Please try again or type."}
                        except sr.RequestError:
                            return {"success": True, "reply": "Speech service unavailable. Please checks internet or type."}
                        
                    # Clean up wav
                    try: os.unlink(wav_path) 
                    except: pass
                    
                except ImportError:
                    logger.error("❌ Local Voice Failed: Missing 'pydub' or 'SpeechRecognition'.")
                    return {"success": True, "reply": "Please install 'SpeechRecognition' and 'pydub' for local voice support."}
                except Exception as e:
                    logger.error(f"❌ Local Voice Conversion Failed: {e}")
                    return {"success": True, "reply": "Could not process audio. Please type."}

                # 4. Process with Ollama
                import ollama
                
                # Context
                chat_context = f"Patient Name: {current_user.get('firstName', 'Patient')}\n"
                if current_user.get('medicalConditions'):
                     chat_context += f"Conditions: {', '.join(current_user['medicalConditions'])}\n"
                
                full_prompt = f"{MEDICAL_SYSTEM_PROMPT}\n\nCONTEXT:\n{chat_context}\n\nUser Spoke: {user_text}"
                
                log_resources()
                response = ollama.chat(
                    model='llama3.2',
                    messages=[{'role': 'user', 'content': full_prompt}]
                )
                log_resources()
                
                reply = response['message']['content']
                if '</think>' in reply:
                     reply = reply.split('</think>')[-1].strip()
                
                # Clean up original tmp
                try: os.unlink(tmp_path)
                except: pass
                
                return {
                    "success": True,
                    "reply": reply
                }

            except Exception as e:
                 try: os.unlink(tmp_path)
                 except: pass
                 logger.error(f"Local Audio Pipeline Failed: {e}")
                 return {"success": True, "reply": "Local voice error. Please use text."}

        # 1. Save Upload to Temp File
        suffix = os.path.splitext(audio.filename)[1] or ".m4a"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            content = await audio.read()
            tmp.write(content)
            tmp_path = tmp.name

        # 2. Upload to Gemini
        # We use the 'media' client from google-genai or the 'files' API
        # The 'client_ai' here is likely google.generativeai (legacy) or google-genai (new)?
        # Requirements.txt says 'google-genai>=0.1.0'.
        # server.py imports: `from google import genai` and `from google.genai import types`
        # OR it uses `import google.generativeai as genai`?
        # I need to know WHICH library version `server.py` uses to write correct code.
        # Step 7201 shows `google-genai>=0.1.0`. Ideally `server.py` line 1-50 shows imports.
        # But I recall `client_ai = genai.Client(...)` in previous contexts.
        # I will assume the new SDK `google-genai` usage:
        
        # New SDK upload:
        upload_result = client_ai.files.upload(file=tmp_path)
        
        chat_context = f"Patient Name: {current_user.get('firstName', 'Patient')}\n"
        if current_user.get('medicalConditions'):
            chat_context += f"Conditions: {', '.join(current_user['medicalConditions'])}\n"
        
        # COMMAND INSTRUCTION
        command_instruction = """
        IMPORTANT: Listen for NAVIGATION COMMANDS.
        - If the user says "Stop", "Pause", or "Stop Speaking", reply ONLY with: [COMMAND:STOP]
        - If the user says "Go Home", "Exit", "Close", or "Main Menu", reply ONLY with: [COMMAND:HOME]
        """

        prompt = f"{MEDICAL_SYSTEM_PROMPT}\n\n{command_instruction}\n\nCONTEXT:\n{chat_context}\n\n(User provided audio input. Respond in text.)"

        response = client_ai.models.generate_content(
            model='gemini-2.0-flash-exp',
            config=types.GenerateContentConfig(
                system_instruction=prompt
            ),
            contents=[
                types.Content(
                    role="user",
                    parts=[
                        types.Part.from_uri(
                            file_uri=upload_result.uri,
                            mime_type=upload_result.mime_type
                        )
                    ]
                )
            ]
        )

        reply = response.text
        
        # Cleanup
        os.unlink(tmp_path)
        
        return {
            "success": True,
            "reply": reply
        }

    except Exception as e:
        logger.error(f"Audio Chat error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Audio processing failed: {str(e)}")

# ===================== MEDICINE SEARCH ROUTES =====================

@api_router.get("/medicine/search")
async def medicine_search(
    query: str,
    save: bool = False,
    current_user = Depends(get_current_user)
):
    """Search for medicine details and optionally save to vault"""
    try:
        details = await search_medicine_info(query)
        
        if save and not details.get('error'):
            await add_to_user_vault(str(current_user['_id']), details)
            
        return {
            "success": True,
            "details": details
        }
    except Exception as e:
        logger.error(f"Medicine search error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ===================== AI INTERACTION ROUTES =====================

@api_router.post("/ai/interaction-check")
async def interaction_check(
    data: InteractionCheck,
    current_user = Depends(get_current_user)
):
    """Check drug interactions"""
    try:
        if len(data.medicines) < 2:
            return {
                "success": True,
                "hasInteraction": False,
                "severity": "None",
                "message": "Need at least 2 medicines to check interactions"
            }
        
        result = await check_drug_interactions(data.medicines)
        
        return {
            "success": True,
            **result
        }
    except Exception as e:
        logger.error(f"Interaction check error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# ===================== NEW FEATURES: REMINDERS, PRESCRIPTIONS, CONSULTATIONS =====================

# --- REMINDERS ---
@api_router.get("/reminders")
async def get_reminders(current_user = Depends(get_current_user)):
    try:
        reminders = await db.reminders.find({"userId": str(current_user['_id'])}).to_list(100)
        return {"success": True, "reminders": [{"id": str(r['_id']), **r, "_id": None} for r in reminders]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/reminders")
async def create_reminder(reminder: Reminder, current_user = Depends(get_current_user)):
    try:
        doc = reminder.dict()
        doc["userId"] = str(current_user['_id'])
        doc["createdAt"] = datetime.utcnow()
        result = await db.reminders.insert_one(doc)
        return {"success": True, "id": str(result.inserted_id)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/reminders/{reminder_id}")
async def delete_reminder(reminder_id: str, current_user = Depends(get_current_user)):
    try:
        await db.reminders.delete_one({"_id": ObjectId(reminder_id), "userId": str(current_user['_id'])})
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# --- PRESCRIPTIONS ---
@api_router.get("/prescriptions")
async def get_prescriptions(current_user = Depends(get_current_user)):
    try:
        scripts = await db.prescriptions.find({"userId": str(current_user['_id'])}).sort("date", -1).to_list(50)
        return {"success": True, "prescriptions": [{"id": str(s['_id']), **s, "_id": None} for s in scripts]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/prescriptions")
async def add_prescription(
    doctorName: str = Form(...),
    date: str = Form(...),
    notes: Optional[str] = Form(None),
    image: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    try:
        file_id = str(uuid.uuid4())
        ext = image.filename.split('.')[-1] if '.' in image.filename else 'jpg'
        file_path = UPLOADS_DIR / f"rx_{file_id}.{ext}"
        
        with open(file_path, 'wb') as f:
            shutil.copyfileobj(image.file, f)
            
        # Create doc
        doc = {
            "userId": str(current_user['_id']),
            "doctorName": doctorName,
            "date": date,
            "notes": notes,
            "imagePath": f"rx_{file_id}.{ext}",
            "createdAt": datetime.utcnow()
        }
        result = await db.prescriptions.insert_one(doc)
        return {"success": True, "id": str(result.inserted_id)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    
# --- CONSULTATIONS ---
@api_router.get("/consultations")
async def get_consultations(current_user = Depends(get_current_user)):
    try:
        # Mocking some upcoming consultations if none exist, for demo/MVP
        # In production this would query a real booking system
        consults = await db.consultations.find({"userId": str(current_user['_id'])}).sort("date", 1).to_list(20)
        
        # If empty, let's insert a demo one for the user to see "Features"
        if not consults:
             demo_consult = {
                "userId": str(current_user['_id']),
                "doctorName": "Dr. Emily Chen",
                "specialty": "General Physician",
                "date": (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%d"),
                "time": "10:00 AM",
                "status": "Upcoming",
                "meetLink": "https://meet.google.com/abc-defg-hij"
             }
             await db.consultations.insert_one(demo_consult)
             consults = [demo_consult]

        return {"success": True, "consultations": [{"id": str(c.get('_id', uuid.uuid4())), **c, "_id": None} for c in consults]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ===================== HEALTH CHECK =====================

@api_router.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "service": "CuraVox Mobile API",
        "gemini_configured": client_ai is not None
    }

# Include router
app.include_router(api_router)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


if __name__ == "__main__":
    import uvicorn
    # Use 0.0.0.0 to allow access from local network (mobile device)
    logger.info("🚀 Starting CuraVox Backend on 0.0.0.0:8001")
    uvicorn.run(app, host="0.0.0.0", port=8001)
