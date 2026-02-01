"""
Local LLM Integration Module
Integrates with local LLM (Ollama) for medical knowledge processing
"""

import time
import requests
from typing import Dict, List, Optional
from dataclasses import dataclass
import json

@dataclass
class LLMResponse:
    """Data class for LLM response"""
    response: str
    confidence: float
    processing_time: float
    model_used: str
    tokens_used: int

class LocalMedicalLLM:
    """
    Local Large Language Model integration for medical knowledge
    Uses Ollama for privacy-preserving, offline medical information processing
    """
    
    def __init__(self, host: str = "http://localhost:11434"):
        """
        Initialize the local LLM integration
        
        Args:
            host: Host URL for Ollama server (default: http://localhost:11434)
        """
        self.host = host
        self.timeout = 30  # Timeout for LLM requests
        
        # Test connection and select best model
        self.connected = self.check_connection()
        self.model = self._select_best_model() if self.connected else "llama2-medical"
        
    def _select_best_model(self) -> str:
        """Dynamically select the best available model from Ollama"""
        try:
            available_models = self.list_available_models()
            # print(f"Found available models: {available_models}") # DISABLED: Breaks JSON Protocol
            
            # Priority list for DEFAULT TEXT GENERATION (Dr. CuraVox Persona)
            # User Preference: medllama2 for text responses.
            priority_models = [
                "medllama2",       # PRIMARY TEXT: Deep medical knowledge
                "llama3-medical",  
                "mistral",
                "llama3.2"
            ]
            
            # Dedicated Vision Model
            self.vision_model = "qwen3-vl:8b" # PRIMARY VISION
            
            for model in priority_models:
                if model in available_models:
                    # print(f"Selected model: {model}") # DISABLED
                    return model
            
            # If none of the priority models are found, pick the first available one
            if available_models:
                # print(f"No priority model found. Defaulting to: {available_models[0]}") # DISABLED
                return available_models[0]
                
        except Exception as e:
            pass
            
        return "medllama2"  # Fallback
        
    def check_connection(self) -> bool:
        """
        Check if the local LLM server is accessible
        
        Returns:
            bool: True if connection successful, False otherwise
        """
        try:
            response = requests.get(f"{self.host}/api/tags", timeout=5)
            return response.status_code == 200
        except Exception:
            return False
    
    def generate_medical_response(self, prompt: str, context: str = "") -> LLMResponse:
        """
        Generate a medical response using the local LLM
        
        Args:
            prompt: The medical question or prompt
            context: Additional context for the query
            
        Returns:
            LLMResponse: Structured response from the LLM
        """
        start_time = time.time()
        
        full_prompt = f"""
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
          
        Context: {context}
        
        User Query: {prompt}
        """
        
        if not self.connected:
            # Return a fallback response if LLM is not available
            return LLMResponse(
                response="Local medical AI is not available. Please consult with a healthcare professional for medical advice.",
                confidence=0.0,
                processing_time=time.time() - start_time,
                model_used="offline_fallback",
                tokens_used=0
            )
        
        try:
            # Make request to local Ollama server
            response = requests.post(
                f"{self.host}/api/generate",
                json={
                    "model": self.model,
                    "prompt": full_prompt,
                    "stream": False,
                    "options": {
                        "temperature": 0.3,  # Strict control
                        "top_p": 0.9,
                        "max_tokens": 512,
                        "num_gpu": 99,       
                        "num_ctx": 4096      
                    }
                },
                timeout=self.timeout
            )
            
            if response.status_code == 200:
                result = response.json()
                processing_time = time.time() - start_time
                
                # Estimate token count (rough approximation)
                tokens_used = len(result.get("response", "").split())
                
                # Calculate confidence based on response quality metrics
                confidence = self._calculate_confidence(result, processing_time)
                
                return LLMResponse(
                    response=result.get("response", ""),
                    confidence=confidence,
                    processing_time=processing_time,
                    model_used=result.get("model", self.model),
                    tokens_used=tokens_used
                )
            else:
                # Handle error response
                error_msg = f"LLM request failed with status {response.status_code}"
                return LLMResponse(
                    response=f"Error: {error_msg}. Please consult with a healthcare professional.",
                    confidence=0.1,
                    processing_time=time.time() - start_time,
                    model_used=self.model,
                    tokens_used=0
                )
                
        except requests.exceptions.ConnectionError:
            # Handle connection error
            return LLMResponse(
                response="Connection to local medical AI failed. Please ensure Ollama is running and try again.",
                confidence=0.0,
                processing_time=time.time() - start_time,
                model_used="connection_error",
                tokens_used=0
            )
        except Exception as e:
            # Handle other exceptions
            return LLMResponse(
                response=f"An error occurred while processing your request: {str(e)}. Please consult with a healthcare professional.",
                confidence=0.0,
                processing_time=time.time() - start_time,
                model_used="error",
                tokens_used=0
            )
    
    def _calculate_confidence(self, result: Dict, processing_time: float) -> float:
        """
        Calculate confidence score based on response metrics
        
        Args:
            result: Raw response from LLM
            processing_time: Time taken to process the request
            
        Returns:
            float: Confidence score between 0 and 1
        """
        # Base confidence on response length and processing time
        response_length = len(result.get("response", ""))
        
        # Longer, more detailed responses generally indicate higher confidence
        length_factor = min(response_length / 1000, 0.8)  # Cap at 0.8
        
        # Very fast responses might indicate the model didn't think deeply enough
        # Very slow responses might indicate issues
        if processing_time < 1:
            time_factor = 0.5
        elif processing_time > 10:
            time_factor = 0.3
        else:
            # Optimal response time around 3-5 seconds
            time_factor = 0.7 - abs(processing_time - 4) * 0.05
        
        # Combine factors
        confidence = (length_factor * 0.7) + (time_factor * 0.3)
        
        # Ensure confidence is between 0.1 and 0.95
        return max(0.1, min(0.95, confidence))
    
    def check_model_availability(self, model_name: str = None) -> bool:
        """
        Check if a specific model is available on the local server
        
        Args:
            model_name: Name of the model to check (defaults to self.model)
            
        Returns:
            bool: True if model is available, False otherwise
        """
        model_to_check = model_name or self.model
        
        try:
            response = requests.get(f"{self.host}/api/tags", timeout=5)
            if response.status_code == 200:
                models_data = response.json()
                available_models = [model['name'] for model in models_data.get('models', [])]
                return model_to_check in available_models
            return False
        except Exception:
            return False
    
    def list_available_models(self) -> List[str]:
        """
        List all available models on the local server
        
        Returns:
            List[str]: List of available model names
        """
        try:
            response = requests.get(f"{self.host}/api/tags", timeout=5)
            if response.status_code == 200:
                models_data = response.json()
                return [model['name'] for model in models_data.get('models', [])]
            return []
        except Exception:
            return []
    
    def generate_medical_summary(self, medical_text: str) -> LLMResponse:
        """
        Generate a medical summary of provided text
        
        Args:
            medical_text: Text to summarize (symptoms, conditions, etc.)
            
        Returns:
            LLMResponse: Summary of the medical text
        """
        prompt = f"""
        Please provide a clear, concise summary of the following medical information:
        
        {medical_text}
        
        Include key points about symptoms, conditions, treatments, or medications mentioned.
        Focus on the most important medical aspects.
        
        Summary:
        """
        
        return self.generate_medical_response(prompt)
    
    def analyze_drug_interactions(self, drugs: List[str]) -> LLMResponse:
        """
        Analyze potential interactions between multiple drugs
        
        Args:
            drugs: List of drug names to check for interactions
            
        Returns:
            LLMResponse: Analysis of potential drug interactions
        """
        if len(drugs) < 2:
            return LLMResponse(
                response="Need at least two drugs to analyze interactions.",
                confidence=0.0,
                processing_time=0.0,
                model_used="insufficient_data",
                tokens_used=0
            )
        
        prompt = f"""
        Analyze potential interactions between the following medications:
        {', '.join(drugs)}
        
        Describe the nature of the interactions, severity level, and any precautions patients should take.
        If no significant interactions are expected, please state this clearly.
        
        Interaction Analysis:
        """
        
        return self.generate_medical_response(prompt)
    
    def provide_health_advice(self, condition: str, patient_context: str = "") -> LLMResponse:
        """
        Provide health advice for a specific condition
        
        Args:
            condition: Medical condition to provide advice for
            patient_context: Additional context about the patient (age, medical history, etc.)
            
        Returns:
            LLMResponse: Health advice for the condition
        """
        context_part = f"Patient context: {patient_context}" if patient_context else ""
        
        prompt = f"""
        Provide evidence-based health advice for someone with {condition}.
        {context_part}
        
        Include information about management, lifestyle considerations, when to seek medical attention,
        and general care recommendations. Emphasize that this is general information and not a substitute
        for professional medical advice.
        
        Health Advice:
        """
        
        return self.generate_medical_response(prompt)

    def generate_image_response(self, image_path: str, prompt: str) -> LLMResponse:
        """
        Generate a response based on an image using a multimodal local model (Gemma 3)
        """
        import base64
        
        start_time = time.time()
        
        # Ensure we use a vision model
        vision_model = getattr(self, "vision_model", "gemma3:4b")
        if not self.check_model_availability(vision_model):
             # Try to see if current model is vision capable (e.g. if we fell back to gemma3)
             if "gemma3" in self.model or "llava" in self.model:
                 vision_model = self.model
             else:
                 return LLMResponse(
                    response=f"Vision model ({vision_model}) not found locally. Please run 'ollama pull {vision_model}'",
                    confidence=0.0,
                    processing_time=0.0,
                    model_used="none",
                    tokens_used=0
                )

        try:
            with open(image_path, "rb") as img_file:
                base64_image = base64.b64encode(img_file.read()).decode('utf-8')
                
            # Ollama API Format for Multimodal
            payload = {
                "model": vision_model,
                "prompt": prompt,
                "images": [base64_image],
                "stream": False,
                "options": {
                    "temperature": 0.2, # Low temp for accurate OCR
                    "num_ctx": 4096     # Ensure context fits
                }
            }
            
            response = requests.post(
                f"{self.host}/api/generate",
                json=payload,
                timeout=120 # Vision can take longer (Initial Load)
            )

            if response.status_code == 200:
                result = response.json()
                processing_time = time.time() - start_time
                confidence = self._calculate_confidence(result, processing_time)
                
                return LLMResponse(
                    response=result.get("response", ""),
                    confidence=confidence,
                    processing_time=processing_time,
                    model_used=vision_model,
                    tokens_used=len(result.get("response", "").split())
                )
            else:
                 return LLMResponse(
                    response=f"Vision analysis failed: {response.text}",
                    confidence=0.0,
                    processing_time=time.time() - start_time,
                    model_used=vision_model,
                    tokens_used=0
                )
        except Exception as e:
            return LLMResponse(
                response=f"Error processing image: {str(e)}",
                confidence=0.0,
                processing_time=time.time() - start_time,
                model_used="error",
                tokens_used=0
            )

# Example usage
if __name__ == "__main__":
    # Initialize the local LLM
    llm = LocalMedicalLLM()
    
    print("Local Medical LLM Integration Test")
    print(f"Connected: {llm.connected}")
    
    if llm.connected:
        # Test basic functionality
        response = llm.generate_medical_response("What are the symptoms of diabetes?")
        print(f"\nResponse: {response.response}")
        print(f"Confidence: {response.confidence:.2f}")
        print(f"Processing Time: {response.processing_time:.2f}s")
        
        # Test drug interaction analysis
        interaction_response = llm.analyze_drug_interactions(["Warfarin", "Aspirin"])
        print(f"\nDrug Interaction Analysis: {interaction_response.response}")
        
        # Test health advice
        advice_response = llm.provide_health_advice("hypertension", "50-year-old male")
        print(f"\nHealth Advice: {advice_response.response[:200]}...")
    else:
        print("\nLocal LLM not available. Please ensure Ollama is installed and running.")
        print("Install Ollama from: https://ollama.ai")
        print("Then pull a medical model: ollama pull llama2-medical")