const Tesseract = require('tesseract.js');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
const { AdvancedMedicalAI } = require('./aiService');

const medicalAIService = new AdvancedMedicalAI();

/**
 * Process image with OCR
 * @param {string} imagePath - Path to the image file
 * @param {Object} options - Processing options
 * @returns {Promise<Object>} - OCR result
 */
const processImageWithOCR = async (imagePath, options = {}) => {
  return new Promise(async (resolve, reject) => {
    try {
      const startTime = Date.now(); // Record start time early for all attempts

      // 1. TRY GEMINI FLASH LITE FIRST (User Request: Fast Vision)
      // "only for scan and upload medicine i need gemini"
      // 1. TRY GEMINI FLASH LITE FIRST (DISABLED: Strict Qwen Mode Requested)
      /* 
      if (process.env.GEMINI_API_KEY) {
        console.log("🚀 Using Gemini Vision (Cloud) for Analysis...");
      */
      if (false) { // Force Skip
        const geminiService = require('./geminiService');
        try {
          // Gemini does OCR + Analysis in one shot
          const geminiResult = await geminiService.analyzeImage(imagePath);

          console.log("🔍 DEBUG: Gemini Raw Result:", JSON.stringify(geminiResult, null, 2));

          if (geminiResult) {
            resolve({
              text: geminiResult.extractedText || "Gemini Vision Analysis",
              confidence: (geminiResult.confidence || 0.9) * 100,
              language: 'eng',
              processingTime: Date.now() - startTime,
              engine: 'gemini-2.5-flash-lite', // Using the specific model we set
              engineVersion: '2.5.0',
              medicineName: geminiResult.medicineName,
              processedImagePath: imagePath,
              aiAnalysis: {
                identifiedMedicine: geminiResult.medicineName,
                confidence: geminiResult.confidence,
                dosageInfo: geminiResult.strength,
                usageInfo: Array.isArray(geminiResult.uses) ? geminiResult.uses.join(', ') : geminiResult.uses,
                sideEffects: geminiResult.sideEffects,
                warnings: geminiResult.warnings,
                recommendations: [geminiResult.doctor_insight || "Consult a doctor"]
              }
            });
            return; // EXIT FUNCTION, WE ARE DONE
          }
        } catch (geminiError) {
          console.error("Gemini failed, falling back to local Vision:", geminiError);
          // Fall through to Local Gemma
        }
      }

      // 2. FALLBACK: LOCAL GEMMA 3 MULTIMODAL
      console.log("🚀 Falling back to Local Gemma 3 Vision (Ollama)...");

      // 2. PRIMARY LOCAL: QWEN3-VL (Vision Logic from Mobile App)
      console.log("🚀 Using Local Qwen3-VL Vision (Ollama)...");

      const fs = require('fs');
      const axios = require('axios');

      // Prompt matching Mobile App's server.py
      const prompt = `
             CRITICAL INSTRUCTION: If the image is a random environment, a face, blurry, or if absolutely NO medicine label/pill bottle/prescription is visible in the image, you MUST instantly output exactly this JSON and nothing else: {"error": "NO_MEDICINE_DETECTED", "isNoMedicine": true}

             Otherwise, you are an expert medical assistant. Analyze the provided image of a clear medicine label and extract the following information in strict JSON format:
             {
                 "medicineName": "Name of the medicine",
                 "composition": "Active ingredients",
                 "manufacturer": "Company",
                 "dosageInstructions": "How to take it (e.g. 'Take one tablet after food')",
                 "typical_schedule": {
                     "frequency": "e.g. Daily / Twice Daily",
                     "timing": "e.g. Before Bed / After Meals"
                 },
                 "safetyAdvice": {
                     "alcohol": "Advice (e.g. Avoid / Safe)",
                     "pregnancy": "Advice (e.g. Unsafe / Consult Doctor)",
                     "driving": "Advice (e.g. May cause drowsiness)"
                 },
                 "uses": ["List of medical uses/indications"],
                 "sideEffects": ["List of common side effects"],
                 "warnings": ["Important safety warnings"],
                 "dates": {
                     "manufacturingDate": "e.g. 01/2024 or 'Not Visible'",
                     "expiryDate": "e.g. 12/2025 or 'Not Visible'"
                 },
                 "patientFriendlySpeech": "A spoken summary for the patient",
                 "doctor_insight": "A detailed clinical summary of the medicine.",
                 "confidence": 0.9
             }
             `;

      try {
        const imageBuffer = fs.readFileSync(imagePath);
        const base64Image = imageBuffer.toString('base64');

        const ollamaResponse = await axios.post('http://localhost:11434/api/chat', {
          model: 'qwen3-vl:8b', // Using the Vision Model
          messages: [{
            role: 'user',
            content: prompt,
            images: [base64Image]
          }],
          format: 'json',
          stream: false,
          options: {
            temperature: 0.1 // Low temperature for factual extraction
          }
        }, { timeout: 120000 }); // 2 minute timeout for vision

        console.log("🔍 DEBUG: Qwen Response Status:", ollamaResponse.status);

        if (ollamaResponse.data && ollamaResponse.data.message && ollamaResponse.data.message.content) {
          let text = ollamaResponse.data.message.content;
          console.log("🔍 DEBUG: Qwen Raw Text:", text.substring(0, 200) + "...");

          // Robust JSON extraction (Handle potential markdown blocks)
          let responseData = {};
          try {
            // Try direct parse
            responseData = JSON.parse(text);
          } catch (jsonErr) {
            // Try extracting from code blocks or regex
            const jsonMatch = text.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              try {
                responseData = JSON.parse(jsonMatch[0]);
              } catch (e) {
                console.error("Failed to parse extracted JSON block");
              }
            }
          }

          // If the AI explicitly rejected the image as 'No Medicine'
          if (responseData && (responseData.error === "NO_MEDICINE_DETECTED" || responseData.isNoMedicine)) {
            resolve({
              text: "No medicine clearly visible.",
              confidence: 0,
              language: 'eng',
              processingTime: Date.now() - startTime,
              engine: 'qwen3-vl:8b',
              engineVersion: 'Ollama',
              medicineName: "Unknown",
              processedImagePath: imagePath,
              aiAnalysis: {
                error: "No medicine clearly visible.",
                isNoMedicine: true
              }
            });
            return;
          }

          // If we have data, resolve it
          if (responseData && (responseData.medicineName || responseData.medicine_name)) {
            resolve({
              text: text,
              confidence: (responseData.confidence || 0.9) * 100,
              language: 'eng',
              processingTime: Date.now() - startTime,
              engine: 'qwen3-vl:8b',
              engineVersion: 'Ollama',
              medicineName: responseData.medicineName || "Unknown",
              processedImagePath: imagePath,
              aiAnalysis: {
                identifiedMedicine: responseData.medicineName,
                composition: responseData.composition,
                manufacturer: responseData.manufacturer,
                dosageInfo: responseData.dosageInstructions || responseData.strength,
                // Fix inconsistent naming if needed
                uses: responseData.uses || [], // Mobile prompt doesn't explicitly ask 'uses' in the snippet I saw, but result display needs it? 
                // Wait, server.py prompt had "sideEffects" and "warnings". 'uses' might be missing in Mobile Prompt?
                // Let's check the prompt I pasted. It matches server.py lines 356-376. 
                // It does NOT have "uses". It has "doctor_insight". 
                // However, server.py output might have included it implicitly or the previous version had it.
                // I will add "uses" to the prompt to be safe for the UI.

                typical_schedule: responseData.typical_schedule || {},
                safetyAdvice: responseData.safetyAdvice || {},
                sideEffects: responseData.sideEffects || [],
                warnings: responseData.warnings || [],
                dates: responseData.dates || {}, // ADDED DATES
                patientFriendlySpeech: responseData.patientFriendlySpeech,
                doctor_insight: responseData.doctor_insight,
                recommendations: [responseData.doctor_insight || "Consult a doctor."]
              }
            });
            return; // DONE
          }
        }
      } catch (ollamaError) {
        console.error("❌ Qwen3-VL Failed:", ollamaError.message);
        // Fall through to Tesseract? NO, user said "only Qwen".
        // Reject if strict mode is implied, or fallback to Tesseract but WITHOUT mock AI?
        // User: "only let it work over qwen... like how we constrained in mobile app"
        // In Mobile App, if Qwen fails, it errors out.
        // So I should REJECT here.
        reject(new Error("Vision AI Failed (Qwen3-VL). Please ensure Ollama is running."));
        return;
      }

      // If we reach here, it means Qwen failed and we should reject as per user's strict requirement.
      reject(new Error("AI Analysis returned no valid data from Qwen3-VL."));

    } catch (error) {
      reject(error);
    }
  });
};

/* IGNORE LEGACY TESSERACT HELPERS FOR NOW */
/* But performAIAnalysis fallback needs killing */

/**
 * Preprocess image for High-Res OCR (Upscale + Sharpen)
 */
const preprocessImageHighRes = async (imagePath) => {
  try {
    const ext = path.extname(imagePath);
    const baseName = path.basename(imagePath, ext);
    const tempPath = path.join('uploads', `${baseName}_hires.png`);

    await sharp(imagePath)
      .resize(2400, null, { fit: 'inside' }) // 2X larger than before for small text
      .grayscale()
      .normalize()
      .sharpen({
        sigma: 2,
        m1: 0,
        m2: 3,
        x1: 2,
        y2: 10,
        y3: 20,
      })
      .toFormat('png')
      .toFile(tempPath);

    return tempPath;
  } catch (error) {
    console.error('Error preprocessing image:', error);
    return imagePath;
  }
};

/**
 * Rotate image for multi-angle scanning
 */
const rotateImage = async (imagePath, angle) => {
  if (angle === 0) return imagePath;

  const ext = path.extname(imagePath);
  const baseName = path.basename(imagePath, ext); // Corrected: removed .replace
  const rotatedPath = path.join('uploads', `${baseName}_rot${angle}.png`);

  await sharp(imagePath)
    .rotate(angle)
    .toFile(rotatedPath);

  return rotatedPath;
};

/**
 * Detect medicine name from extracted text
 * @param {string} text - Extracted text from OCR
 * @returns {string|null} - Detected medicine name or null
 */
const detectMedicineName = (text) => {
  // Clean the text
  const cleanText = text
    .replace(/[0-9]/g, '') // Remove numbers
    .replace(/[^\w\s]/gi, ' ') // Replace special characters with spaces
    .replace(/\s+/g, ' ') // Replace multiple spaces with single space
    .trim();

  // Split into words
  const words = cleanText.split(/\s+/);

  // Common medicine prefixes/suffixes that might indicate a medicine name
  const medicineIndicators = [
    'tab', 'caps', 'cap', 'syp', 'syr', 'inj', 'sol', 'cre', 'ointment',
    'tablet', 'capsule', 'syrup', 'injection', 'solution', 'cream', 'ointment'
  ];

  // Look for potential medicine names
  for (let i = 0; i < words.length; i++) {
    const word = words[i].toLowerCase();

    // Check if current word or combination with next word matches medicine indicators
    if (medicineIndicators.some(indicator =>
      word.includes(indicator) ||
      (i < words.length - 1 &&
        `${word}${words[i + 1].toLowerCase()}`.includes(indicator)))) {

      // Return the likely medicine name (previous word or words)
      if (i > 0) {
        // Check if previous word is capitalized (indicating a name)
        const prevWord = words[i - 1];
        if (prevWord.length > 2 && /^[A-Z]/.test(prevWord)) {
          return prevWord;
        }
      }

      // Check for brand names that are capitalized
      for (let j = Math.max(0, i - 3); j < Math.min(words.length, i + 3); j++) {
        if (j !== i) {
          const potentialName = words[j];
          // Look for capitalized words that could be medicine names
          if (potentialName.length > 2 && /^[A-Z]/.test(potentialName) &&
            !medicineIndicators.some(ind => potentialName.toLowerCase().includes(ind))) {
            return potentialName;
          }
        }
      }
    }
  }

  // If no specific pattern found, return the first capitalized word that looks like a medicine
  for (const word of words) {
    if (word.length > 3 && /^[A-Z]/.test(word) &&
      !['FOR', 'THE', 'AND', 'WITH', 'USE', 'PER'].includes(word.toUpperCase())) {
      return word;
    }
  }

  return null;
};

/**
 * Perform AI analysis on extracted text
 * @param {string} text - Extracted text from OCR
 * @param {string|null} medicineName - Detected medicine name
 * @returns {Promise<Object>} - AI analysis results
 */
const performAIAnalysis = async (text, medicineName) => {
  try {
    // Always use the advanced AI service to get detailed information
    // We pass the full OCR text so the AI can find the name itself (using fuzzy match) if the simple regex failed
    const analysis = await medicalAIService.performMedicineAnalysis('ocr_system', medicineName, text);

    return {
      identifiedMedicine: analysis.medicineName, // This will now be the corrected name (e.g. "Metformin")
      confidence: analysis.confidence,
      dosageInfo: analysis.dosage,
      usageInfo: analysis.uses.join(', '),
      sideEffects: analysis.sideEffects,
      warnings: analysis.warnings,
      recommendations: [
        'Consult doctor for any concerns'
      ]
    };
  } catch (error) {
    console.error('Error in AI analysis:', error);
    // STRICT FAILURE
    return {
      identifiedMedicine: 'Analysis Failed',
      confidence: 0,
      dosageInfo: "AI Error",
      usageInfo: "Could not analyze.",
      sideEffects: [],
      warnings: [],
      recommendations: ["System Error. Please check AI Engine."]
    };
  }
};

/**
 * Extract dosage information from text
 * @param {string} text - Extracted text from OCR
 * @returns {string} - Dosage information
 */
const extractDosageInfo = (text) => {
  // Look for common dosage patterns
  const dosagePatterns = [
    /\b\d+\s*(mg|mcg|g|ml|iu)\b/gi,
    /\b(?:take|dose|dosage|strength)\s*[:\-]?\s*([^.\n]+)/gi,
    /(\d+)\s*(?:times?|per day|daily|bid|tid|qid)/gi
  ];

  for (const pattern of dosagePatterns) {
    const match = text.match(pattern);
    if (match) {
      return match[0];
    }
  }

  return 'Dosage information not clearly specified in the text';
};

/**
 * Extract usage information from text
 * @param {string} text - Extracted text from OCR
 * @returns {string} - Usage information
 */
const extractUsageInfo = (text) => {
  // Look for common usage patterns
  const usagePatterns = [
    /\b(?:for|indication|used for)\s*[:\-]?\s*([^.\n]+)/gi,
    /\b(?:treatment|therapy|prevent)\s+(?:of|for)?\s*([^.\n]+)/gi,
    /\b(?:before|after|with)\s+(?:food|meal|mealtime)/gi
  ];

  for (const pattern of usagePatterns) {
    const match = text.match(pattern);
    if (match) {
      return match[0];
    }
  }

  return 'Usage information not clearly specified in the text';
};

/**
 * Extract side effects from text
 * @param {string} text - Extracted text from OCR
 * @returns {Array} - Side effects
 */
const extractSideEffects = (text) => {
  // Look for common side effect patterns
  const sideEffectPatterns = [
    /\b(side effects?|adverse reactions?|unwanted effects?)\s*[:\-]?\s*([^.\n]+)/gi,
    /\b(common|serious|major|minor)\s+(?:side effects?|reactions?)\s*[:\-]?\s*([^.\n]+)/gi
  ];

  const sideEffects = [];
  for (const pattern of sideEffectPatterns) {
    const matches = text.match(pattern);
    if (matches) {
      sideEffects.push(...matches);
    }
  }

  return sideEffects.length > 0 ? sideEffects : ['Side effects information not clearly specified'];
};

/**
 * Extract warnings from text
 * @param {string} text - Extracted text from OCR
 * @returns {Array} - Warnings
 */
const extractWarnings = (text) => {
  // Look for common warning patterns
  const warningPatterns = [
    /\b(warning|caution|contraindication|not suitable|avoid)\s*[:\-]?\s*([^.\n]+)/gi,
    /\b(do not|never|avoid|caution|consult doctor)\s+([^.\n]+)/gi
  ];

  const warnings = [];
  for (const pattern of warningPatterns) {
    const matches = text.match(pattern);
    if (matches) {
      warnings.push(...matches);
    }
  }

  return warnings.length > 0 ? warnings : ['Warning information not clearly specified'];
};

/**
 * Generate recommendations based on medicine name
 * @param {string|null} medicineName - Detected medicine name
 * @returns {Array} - Recommendations
 */
const generateRecommendations = (medicineName) => {
  const recommendations = [
    'Always follow the prescribed dosage',
    'Store in a cool, dry place away from direct sunlight',
    'Keep out of reach of children',
    'Consult your doctor if you experience unusual side effects'
  ];

  if (medicineName) {
    recommendations.push(`Verify this is the correct medicine: ${medicineName}`);
    recommendations.push(`Check expiration date before use`);
  }

  return recommendations;
};

module.exports = {
  processImageWithOCR
};