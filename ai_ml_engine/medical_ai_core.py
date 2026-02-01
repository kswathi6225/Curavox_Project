#!/usr/bin/env python3
"""
Medical AI Core System
Integrated system combining OCR, LLM, and medical expertise for comprehensive medical assistance
"""

import os
import sys
import logging

# Suppress TensorFlow and OneDNN warnings
os.environ['TF_ENABLE_ONEDNN_OPTS'] = '0'
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'  # 3=FATAL only (Hides warnings/errors)
import logging
logging.getLogger('tensorflow').setLevel(logging.FATAL)

import time
import json
from datetime import datetime
from dataclasses import dataclass
from typing import List, Dict, Any, Optional
import argparse
from transformers import pipeline, logging as hf_logging
import torch
import warnings
import asyncio # Fix missing import

# Configure HF Logging - Set to ERROR to hide massive config JSON dumps now that it works
hf_logging.set_verbosity_error()
warnings.filterwarnings("ignore", category=UserWarning) # Keep actual warnings but suppress minor ones

# Add the current directory to Python path for absolute imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Import all components using absolute imports
try:
    from inference.optimized_medicine_analyzer import OptimizedMedicineAnalyzer, MedicineInfo
    from local_llm_integration import LocalMedicalLLM, LLMResponse
    from caching_system import cache_manager, cache_memoize, LRUCache
except ImportError as e:
    print(f"Import error: {e}")
    print("Attempting alternative import paths...")
    # Fallback imports for development
    from ai_ml_engine.inference.optimized_medicine_analyzer import OptimizedMedicineAnalyzer, MedicineInfo
    from ai_ml_engine.local_llm_integration import LocalMedicalLLM, LLMResponse
    from ai_ml_engine.caching_system import cache_manager, cache_memoize, LRUCache

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class MedicalAICore:
    """
    Core medical AI system - Streamlined for MedLlama2 & Qwen3-VL
    """
    
    def __init__(self):
        # Initialize Core Components
        self.medicine_analyzer = OptimizedMedicineAnalyzer()
        self.local_llm = LocalMedicalLLM()
        self.cache_manager = cache_manager
        
        # Check system availability
        self.llm_available = self.local_llm.check_connection()
        self.system_initialized = True
        
        logger.info("Dr. CuraVox AI Core (Streamlined) initialized successfully")

    def process_voice_command_intent(self, command: str, user_id: str) -> Dict[str, Any]:
        """
        Main entry point for Voice Logic.
        Route EVERYTHING through the Dr. CuraVox Persona (MedLlama2).
        """
        advice = self.get_medical_advice(command)
         
        return {
            "action": "chat",
            "response": advice
        }
    
    def analyze_medicine_from_image(self, image_path: str) -> MedicineInfo:
        """
        Analyze medicine from image using Qwen3-VL (via Local LLM) logic or basic OCR text.
        """
        # Note: The actual Image -> Text/JSON happens in Node.js (ocrService.js) using Qwen3-VL directly via axios.
        # This python method is technically legacy for 'text analysis' unless we move Vision here.
        # Currently Node.js calls 'analyze_medicine_text' after extracting text/json.
        # But if 'analyze_medicine_image' is called (Action), we use local_llm.generate_image_response.
        pass

    def analyze_medicine_from_text(self, text: str) -> MedicineInfo:
        """
        Analyze medicine information from text
        """
        # Check cache first
        cache_key = f"medicine_text:{hash(text)}"
        cached_result = self.cache_manager.get_cached_medicine_info(cache_key)
        if cached_result:
            logger.info("Retrieved cached medicine analysis from text")
            return cached_result
        
        # 1. Try Optimized Analyzer (Regex + Knowledge Base)
        medicine_info = self.medicine_analyzer.analyze_medicine_from_text(text)
        
        # 2. LLM Fallback: ALWAYS ENGAGE if text looks like a Multi-Angle Scan (contains "[Angle") or if confidence is low.
        is_multi_angle = "[Angle" in text
        
        if (medicine_info.name == "Unknown Medicine" or medicine_info.confidence_score < 0.7 or is_multi_angle) and self.llm_available:
            logger.info("Engaging Local LLM for Deep Multi-Angle Analysis...")
            
            prompt = f"""
            I have scanned a medicine strip from 4 different angles to capture all text.
            Here is the combined noisy OCR text:
            
            "{text}"
            
            Your Task:
            1. Look through the noise in all angles.
            2. Identify the MEDICINE NAME (Brand or Generic). Look for patterns like "Metformin", "Paracetamol", etc.
            3. Identify the DOSAGE (e.g., 500mg, 10mg). Ignore realistic-looking typos (like '5000mg') if they seem impossible, assume standard dosages.
            4. Reconstruct the likely true information.
            
            Return ONLY a valid JSON object with:
            {{
                "name": "Identified Name",
                "uses": ["Use 1", "Use 2"],
                "side_effects": ["Side Effect 1"],
                "dosage": "Standard Dosage",
                "warnings": ["Warning 1"]
            }}
            """
            
            llm_response = self.local_llm.generate_medical_response(prompt)
            
            # Attempt to parse LLM JSON response
            try:
                import re
                json_match = re.search(r'\{.*\}', llm_response.response, re.DOTALL)
                if json_match:
                    data = json.loads(json_match.group(0))
                    
                    # Update medicine info with LLM intelligence
                    medicine_info.name = data.get('name', medicine_info.name)
                    medicine_info.uses = data.get('uses', medicine_info.uses)
                    medicine_info.side_effects = data.get('side_effects', medicine_info.side_effects)
                    medicine_info.dosage_instructions = str(data.get('dosage', medicine_info.dosage_instructions))
                    medicine_info.warnings = data.get('warnings', medicine_info.warnings)
                    medicine_info.confidence_score = 0.90
                    
                    logger.info(f"LLM successfully deduced medicine from multi-angle scan: {medicine_info.name}")
            except Exception as e:
                logger.warning(f"Failed to parse LLM JSON fallback: {e}")
                
        # Cache the result
        self.cache_manager.cache_medicine_info(cache_key, medicine_info)
        
        return medicine_info
    
    def get_medical_advice(self, query: str, context: str = "") -> str:
        """
        Get medical advice using local LLM
        """
        if not self.llm_available:
            return "Local medical AI is not available. Please consult with a healthcare professional."
        
        # Check cache first
        cache_key = f"medical_advice:{hash(query + context)}"
        cached_result = self.cache_manager.get_cached_llm_response(cache_key)
        if cached_result:
            logger.info("Retrieved cached medical advice")
            return cached_result
        
        # Generate response using local LLM
        response = self.local_llm.generate_medical_response(
            prompt=query,
            context=context
        )
        
        # Cache the result
        self.cache_manager.cache_llm_response(cache_key, response.response)
        
        return response.response
    
    def check_gpu_availability(self) -> str:
        """Check if NVIDIA GPU is available/detected"""
        try:
            # Method 1: Check Torch (Precise Model Name)
            if torch.cuda.is_available():
                vram_gb = torch.cuda.get_device_properties(0).total_memory / 1e9
                return f"DETECTED ({torch.cuda.get_device_name(0)} - {vram_gb:.1f}GB VRAM)"

            # Method 2: Check via nvidia-smi (Generic)
            import shutil
            if shutil.which('nvidia-smi'):
                 return "DETECTED (NVIDIA Generic)"
            
            return "NOT DETECTED"
        except:
            return "UNKNOWN"

    def get_system_status(self) -> Dict[str, Any]:
        """Get comprehensive system status and statistics"""
        # Get System Status - User Requested Clean Output (Only Active Models)
        active_text_model = self.local_llm.model if hasattr(self.local_llm, 'model') else 'Unknown'
        active_vision_model = getattr(self.local_llm, 'vision_model', 'None')
        gpu_status = self.check_gpu_availability()

        return {
            'system_initialized': self.system_initialized,
            'llm_available': self.llm_available,
            'gpu_status': gpu_status,
            'component_health': {
                'medicine_analyzer': True
            },
            'model_details': {
                'active_llm': active_text_model,
                'active_vision': active_vision_model,
                'available_models': self.local_llm.list_available_models()
            },
            'cache_statistics': self.cache_manager.get_stats(),
            'timestamp': datetime.now().isoformat()
        }


def process_request(ai_core: MedicalAICore, input_params: Dict[str, Any]) -> Dict[str, Any]:
    """Unified request processor"""
    try:
        action = input_params.get('action', '')
        
        if action == 'process_voice_command':
            command = input_params.get('command', '')
            user_id = input_params.get('user_id', 'unknown')
            result = ai_core.process_voice_command_intent(command, user_id)
            return {'success': True, 'result': result}
            
        elif action == 'get_medical_advice':
            query = input_params.get('query', '')
            return {'success': True, 'result': {'response': ai_core.get_medical_advice(query), 'query': query}}

        elif action == 'analyze_medicine_text':
             text = input_params.get('text', '')
             medicine_info = ai_core.analyze_medicine_from_text(text)
             return {'success': True, 'result': {
                 'name': medicine_info.name,
                 'uses': medicine_info.uses,
                 'dosage_instructions': medicine_info.dosage_instructions,
                 'side_effects': medicine_info.side_effects,
                 'warnings': medicine_info.warnings,
                 'confidence_score': medicine_info.confidence_score
             }}

        elif action == 'analyze_medicine_image':
             image_path = input_params.get('image_path', '')
             prompt = input_params.get('prompt', 'Identify this medicine.')
             
             # Use Local Multimodal LLM (Qwen3-VL via Wrapper)
             llm_response = ai_core.local_llm.generate_image_response(image_path, prompt)
             
             return {'success': True, 'result': {
                 'raw_response': llm_response.response,
                 'confidence': llm_response.confidence,
                 'model': llm_response.model_used
             }}
             
        elif action == 'analyze_patient_case':
             # REMOVED: Agent System Disabled
             return {'success': False, 'error': 'Agent System Disabled (Streamlined Mode). Use Doctor Chat.'}

        elif action == 'get_system_status':
             return {'success': True, 'result': ai_core.get_system_status()}
             
        else:
             return {'success': False, 'error': f'Unknown action: {action}'}

    except Exception as e:
        logger.error(f"Processing Error: {e}")
        return {'success': False, 'error': str(e)}

def run_daemon_mode(ai_core: MedicalAICore):
    """Persistent Loop for Fast Local AI"""
    logger.info("Daemon Mode Started. Listening on STDIN...")
    print(json.dumps({"type": "startup", "status": "ready"}), flush=True) # Signal to Node.js
    
    while True:
        try:
            line = sys.stdin.readline()
            if not line:
                break # EOF
                
            line = line.strip()
            if not line:
                continue
                
            try:
                data = json.loads(line)
                request_id = data.get('requestId')
                
                # Process
                response = process_request(ai_core, data)
                
                # Attach ID for Node.js correlation
                if request_id:
                    response['requestId'] = request_id
                
                # Send JSON Line
                print(json.dumps(response), flush=True)
                
            except json.JSONDecodeError:
                logger.warning("Invalid JSON received")
                
        except KeyboardInterrupt:
            break
        except Exception as e:
            logger.error(f"Daemon Loop Error: {e}")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', type=str, help='Input JSON file path (Legacy Mode)')
    parser.add_argument('--mode', type=str, default='cli', choices=['cli', 'daemon'], help='Operating Mode')
    args = parser.parse_args()

    # Initialize Core ONCE
    ai_core = MedicalAICore()
    
    if args.mode == 'daemon':
        run_daemon_mode(ai_core)
    else:
        # Legacy File-Based Mode (One-Shot)
        if not args.input:
            print(json.dumps({'error': 'Input file required for CLI mode'}), flush=True)
            return
            
        try:
            with open(args.input, 'r', encoding='utf-8') as f:
                input_params = json.load(f)
            
            result = process_request(ai_core, input_params)
            print(json.dumps(result), flush=True)
            
        except Exception as e:
            print(json.dumps({'error': str(e)}), flush=True)

if __name__ == "__main__":
    main()