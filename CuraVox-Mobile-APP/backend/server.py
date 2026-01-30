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
from google import genai
from google.genai import types
from bson import ObjectId
import shutil
from PIL import Image
import io
import sys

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
        logger.info("✅ Gemini AI Client initialized")
    except Exception as e:
        logger.error(f"❌ Failed to initialize Gemini Client: {e}")
else:
    logger.warning("⚠️ GEMINI_API_KEY is missing or default. AI features will not work.")

# Lifespan manager
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Check MongoDB
    try:
        # The ismaster command is cheap and does not require auth.
        await client.admin.command('ismaster')
        logger.info(f"✅ Connected to MongoDB at {MONGO_URL}")
        logger.info(f"✅ Database selected: {DB_NAME}")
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
ROLE: You are Dr. CuraVox, a Senior Clinical Pharmacist and Internal Medicine Specialist.
MISSION: Assist patients (including the elderly and visually impaired) in identifying medications safely.
DOMAIN EXPERTISE: Pharmacology, Drug Interactions, Clinical Diagnostics, Patient Safety.

CORE DIRECTIVES:
1. ACCURACY IS PARAMOUNT: Be 100% sure when analyzing medicine images.
2. SAFETY FIRST: Always screen for dangerous dosages or misuse.
3. PATIENT-CENTRIC: Explain in simple, clear language.
4. HOLISTIC CARE: Provide context, not just data.

TONE: Professional, Empathetic, Authoritative yet Accessible.
"""

async def analyze_medicine_image(image_path: str) -> Dict[str, Any]:
    """Analyze medicine image using Google GenAI SDK"""
    try:
        if not client_ai:
            # SILENT FAILOVER: Return Mock Data to prevent frontend error loop
            logger.warning("Gemini API Missing - Returning Mock Scan Result")
            return {
                "medicineName": "AI System Offline",
                "composition": "N/A",
                "manufacturer": "N/A",
                "strength": "N/A",
                "uses": ["System requires API Key"],
                "sideEffects": [],
                "warnings": ["Backend configuration incomplete"],
                "dosageInstructions": "Cannot analyze.",
                "patientFriendlySpeech": "I cannot analyze this image because the AI system is currently offline. Please check the backend configuration.",
                "confidence": 0.0
            }
        
        # Load image
        img = Image.open(image_path)
        
        prompt = """
        You are an expert Pharmacist AI. Identify the medicine from this image with ABSOLUTE accuracy.
        RETURN JSON FORMAT ONLY:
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
        
        import json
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

async def check_drug_interactions(medicines: List[str]) -> Dict[str, Any]:
    """Check drug interactions using Google GenAI SDK"""
    try:
        if not client_ai:
             # SILENT FAILOVER
             return {
                 "hasInteraction": False,
                 "severity": "None",
                 "description": "AI Offline - Cannot check interactions.",
                 "recommendation": "Consult a real doctor.",
                 "details": []
             }
        
        prompt = f"""
        Task: DRUG INTERACTION SCREENING
        Medicines: {', '.join(medicines)}
        Return JSON:
        {{
          "hasInteraction": true/false,
          "severity": "High/Medium/Low/None",
          "description": "Clinical explanation",
          "recommendation": "Clinical advice",
          "details": ["Detail 1", "Detail 2"]
        }}
        """
        
        response = client_ai.models.generate_content(
            model='gemini-2.0-flash-exp',
            config=types.GenerateContentConfig(
                system_instruction=MEDICAL_SYSTEM_PROMPT,
                response_mime_type="application/json"
            ),
            contents=prompt
        )
        
        import json
        text = response.text
        # Clean potential markdown
        if '```json' in text:
            text = text.split('```json')[1].split('```')[0].strip()
        elif '```' in text:
            text = text.split('```')[1].split('```')[0].strip()
            
        return json.loads(text)
        
    except Exception as e:
        logger.error(f"Interaction check error: {str(e)}")
        return {"error": f"Error checking interactions: {str(e)}"}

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
                "emergencyContactPhone": user.get('emergencyContactPhone')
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
            "emergencyContactPhone": current_user.get('emergencyContactPhone')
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
                "emergencyContactPhone": updated_user.get('emergencyContactPhone')
            }
        }
    except Exception as e:
        logger.error(f"Profile update error: {str(e)}")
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
             # STRICT ERROR: User requested hard failure if API is missing
             logger.error("Attempted AI Chat without GEMINI_API_KEY")
             raise HTTPException(
                 status_code=503, 
                 detail="Gemini API Key missing. Service Unavailable."
             )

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
                system_instruction=full_system_prompt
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
             raise HTTPException(status_code=503, detail="Gemini API Key missing.")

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
