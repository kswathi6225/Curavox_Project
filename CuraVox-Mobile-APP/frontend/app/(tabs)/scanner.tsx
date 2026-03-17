import { View, Text, StyleSheet, TouchableOpacity, Image, Alert, ActivityIndicator, ScrollView, Modal, Dimensions, Platform } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions, FlashMode } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Speech from 'expo-speech';
import { scanService } from '../../services/api';
import { useAgent } from '../../context/AgentContext';
import { useRouter } from 'expo-router';

const { width, height } = Dimensions.get('window');

type ScanMode = 'medicine' | 'prescription';

export default function ScannerScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [scannedImage, setScannedImage] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<any>(null);

  const { setScreenContext, pendingAction, clearPendingAction } = useAgent();

  // New Camera Controls
  const [scanMode, setScanMode] = useState<ScanMode>('medicine');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [zoom, setZoom] = useState(0);

  // History State
  const [historyVisible, setHistoryVisible] = useState(false);
  const [historyScans, setHistoryScans] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Speech Debounce
  const lastSpokenRef = useRef<string>('');
  const lastSpokenTimeRef = useRef<number>(0);

  const speakOnce = (text: string) => {
    const now = Date.now();
    // 5 seconds debounce for same message
    if (text === lastSpokenRef.current && (now - lastSpokenTimeRef.current) < 5000) {
      return;
    }
    Speech.stop(); // Stop previous
    Speech.speak(text);
    lastSpokenRef.current = text;
    lastSpokenTimeRef.current = now;
  };

  useEffect(() => {
    (async () => {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Camera roll permission is required');
      }
    })();
  }, []);

  const [isAutoScanning, setIsAutoScanning] = useState(false);
  const autoScanInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const canCaptureRef = useRef(true);
  const handleSmartCaptureRef = useRef<((isAuto?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    canCaptureRef.current = !analyzing && !result && !historyVisible && !scannedImage && isFocused;

    // Broadcast Screen Context
    if (isFocused) {
      setScreenContext('ScannerScreen', {
        currentMode: scanMode,
        hasScannedResult: !!result,
        currentMedicineLabel: result?.medicineName || 'None'
      });
    }
  }, [analyzing, result, historyVisible, scannedImage, isFocused, scanMode]);

  useEffect(() => {
    if (permission && permission.granted && !isAutoScanning && !scannedImage && !result && isFocused) {
      startAutoScan();
    }

    // Cleanup when losing focus
    if (!isFocused) {
      stopAutoScan();
      Speech.stop();
    }
  }, [permission?.granted, isFocused]);

  const startAutoScan = () => {
    if (autoScanInterval.current) {
      clearInterval(autoScanInterval.current);
    }
    setIsAutoScanning(true);
    speakOnce("Live scanning started. Hold your medicine steady in front of the camera.");

    // Auto-capture every 4 seconds, but ONLY if not already busy
    autoScanInterval.current = setInterval(() => {
      if (canCaptureRef.current && handleSmartCaptureRef.current && !analyzing) {
        handleSmartCaptureRef.current(true);
      }
    }, 4000);
  };
  const stopAutoScan = () => {
    setIsAutoScanning(false);
    if (autoScanInterval.current) {
      clearInterval(autoScanInterval.current);
      autoScanInterval.current = null;
    }
    speakOnce("Live Scanning Paused.");
  };

  const loadScanHistory = async () => {
    // ... history unchanged
    setLoadingHistory(true);
    setHistoryVisible(true);
    try {
      const res = await scanService.getHistory();
      if (res.success && Array.isArray(res.scans)) {
        const scans = res.scans.filter((s: any) => s && s.analysis && s.analysis.isManual !== true);
        setHistoryScans(scans);
      }
    } catch (e) {
      Alert.alert("Error", "Failed to load history");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleDeleteHistoryItem = async (id: string) => {
    // ... implementation same
    Alert.alert("Delete Scan", "Are you sure you want to delete this scan record?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await scanService.deleteScan(id);
            if (res.success) {
              setHistoryScans(prev => prev.filter(s => s.id !== id));
            }
          } catch (e) {
            Alert.alert("Error", "Failed to delete scan");
          }
        }
      }
    ]);
  };

  const selectHistoryItem = (scan: any) => {
    setResult(scan.analysis);
    setScannedImage(scan.imageUrl || (scan.imageBase64 ? `data:image/jpeg;base64,${scan.imageBase64}` : null));
    setHistoryVisible(false);
    if (scan.analysis?.patientFriendlySpeech) {
      speakOnce(scan.analysis.patientFriendlySpeech);
    } else if (scan.analysis?.doctor_insight) {
      speakOnce(scan.analysis.doctor_insight);
    }
  };



  const toggleFlash = () => {
    setFlash(current => {
      if (current === 'off') return 'on';
      if (current === 'on') return 'auto';
      return 'off';
    });
  };

  useEffect(() => {
    handleSmartCaptureRef.current = handleSmartCapture;
  });

  const handleSmartCapture = async (isPreview = false) => {
    if (!permission || !permission.granted || !cameraRef.current) return;

    if (scanMode === 'prescription') {
      if (!isPreview) Alert.alert("Coming Soon", "Prescription analysis is under development.");
      return;
    }

    if (!isPreview) {
      Speech.stop();
      speakOnce('Capturing...');
    }

    try {
      const qualityOpt = isPreview ? 0.2 : 0.8;
      const photo = await cameraRef.current.takePictureAsync({
        quality: qualityOpt,
        base64: true,
        skipProcessing: true,
      });

      if (!photo) return;

      if (isPreview && photo.base64 && photo.base64.length < 50000) {
        return; // Silent skip for blank/dark frames
      }

      if (!isPreview) {
        setScannedImage(photo.uri);
      }

      const uploadAsset = {
        uri: photo.uri,
        type: 'image/jpeg',
        fileName: `capture_${Date.now()}.jpg`,
        width: photo.width,
        height: photo.height
      };

      await analyzeMedicine(uploadAsset, isPreview, photo.uri);

    } catch (e) {
      console.error("Capture failed", e);
      if (!isPreview) Alert.alert("Error", "Failed to capture.");
    }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
      base64: true,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setScannedImage(asset.uri);
      analyzeMedicine(asset);
    }
  };

  // Agent Action Listener
  useEffect(() => {
    if (isFocused && pendingAction) {
      if (pendingAction.command === 'START_LIVE_SCAN') {
        // Stop the auto loop and force a manual HD capture
        stopAutoScan();
        handleSmartCapture(false);
        clearPendingAction();
      } else if (pendingAction.command === 'OPEN_GALLERY') {
        pickImage();
        clearPendingAction();
      }
    }
  }, [isFocused, pendingAction]);

  const analyzeMedicine = async (photo: any, isPreview = false, originalUri?: string) => {
    if (!isPreview) {
      setAnalyzing(true);
      speakOnce(scanMode === 'prescription' ? 'Processing prescription...' : 'Identifying medicine...');
    } else {
      console.log("Live scan analyzing frame...");
    }

    try {
      const response = await scanService.uploadScan(photo);

      if (response.success) {
        const analysis = response.analysis;

        const medNameLower = (analysis.medicineName || '').toLowerCase();
        const isNotApplicable = medNameLower.includes("not applicable") || medNameLower.includes("error") || medNameLower.includes("none") || medNameLower.includes("local analysis");

        // If backend explicitly says NO_MEDICINE or hallucinated a failure state
        if (analysis.error || analysis.isNoMedicine || isNotApplicable) {
          if (isPreview) {
            console.log("Preview missed medicine, continuing...");
            // Provide feedback to user during live scan failure
            speakOnce("Medicine not found. Please reposition or hold steady.");
          } else {
            // Stay on camera, just speak and alert, then reset to allow another attempt
            speakOnce("Could not identify. Please try again.");
            Alert.alert('Cannot Identify', "Please ensure the label is clear and try again.");
            setScannedImage(null);
            setResult(null);
            setAnalyzing(false);
          }
        } else {
          // Success! Medicine found.
          if (isPreview) {
            console.log("Medicine detected during live scan!");
            // CRITICAL: Stop everything else FIRST so UI is responsive
            stopAutoScan();
            setIsAutoScanning(false);
            if (originalUri) setScannedImage(originalUri);
          }

          const speechText = analysis.patientFriendlySpeech || `Identified ${analysis.medicineName}`;
          Speech.stop();
          Speech.speak(speechText);
          setResult(analysis);
        }
      } else {
        throw new Error("Upload failed");
      }
    } catch (err) {
      console.error("Analysis Error:", err);
      if (!isPreview) {
        const errorMsg = 'Failed to analyze. Please try again.';
        speakOnce(errorMsg);
        Alert.alert('Error', errorMsg);
        setResult({ error: errorMsg });
      }
    } finally {
      if (!isPreview) setAnalyzing(false);
    }
  };

  const goToReminders = () => {
    router.push({
      pathname: '/features/reminders',
      params: { med: result?.medicineName, dose: result?.strength }
    });
  };

  const goToInteractions = () => {
    router.push({
      pathname: '/(tabs)/interactions',
      params: { med: result?.medicineName }
    });
  };
  const resetScan = () => {
    setScannedImage(null);
    setResult(null);
    setAnalyzing(false);
    speakOnce('Scanner Reset');
    setTimeout(() => {
      startAutoScan();
    }, 500);
  };

  const exitScan = () => {
    setScannedImage(null);
    setResult(null);
    stopAutoScan();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  if (!permission) {
    return <View style={styles.container}><ActivityIndicator color="#6366f1" /></View>;
  }

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <View style={styles.permissionContainer}>
          <Ionicons name="camera" size={64} color="#6366f1" />
          <Text style={styles.permissionTitle}>Camera Permission Required</Text>
          <Text style={styles.permissionText}>CuraVox needs camera access to scan medicine labels.</Text>
          <TouchableOpacity style={styles.button} onPress={requestPermission}>
            <Text style={styles.buttonText}>Grant Permission</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={scannedImage || analyzing ? ['#fff', '#f8fafc'] : ['#000', '#1e293b']} style={styles.background} />

      {scannedImage || analyzing ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 150 }} showsVerticalScrollIndicator={false}>
          {/* Header Image */}
          <View style={[styles.imageCard, scanMode === 'prescription' && styles.imageCardDoc]}>
            <Image source={{ uri: scannedImage || 'https://via.placeholder.com/300' }} style={styles.scannedImage} resizeMode="contain" />
            <LinearGradient colors={['transparent', 'rgba(0,0,0,0.8)']} style={styles.imageOverlay}>
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <TouchableOpacity onPress={resetScan} style={styles.retakeBtn}>
                  <Ionicons name="camera-reverse" size={16} color="#fff" />
                  <Text style={styles.retakeText}>RETAKE</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={exitScan} style={[styles.retakeBtn, { backgroundColor: 'rgba(239, 68, 68, 0.2)', borderColor: 'rgba(239, 68, 68, 0.4)' }]}>
                  <Ionicons name="close-circle" size={16} color="#fff" />
                  <Text style={styles.retakeText}>EXIT</Text>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </View>

          {analyzing ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#6366f1" />
              <Text style={styles.loadingTitle}>{scanMode === 'prescription' ? 'READING PRESCRIPTION...' : 'ANALYZING MEDICINE...'}</Text>
              <Text style={styles.loadingSubtitle}>Our AI is extracting clinical details...</Text>
            </View>
          ) : result ? (
            <View style={{ backgroundColor: '#fff', borderRadius: 32, marginTop: -32, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.1, elevation: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9' }}>
              {result.error ? (
                <View style={styles.errorCard}>
                  <Ionicons name="alert-circle" size={48} color="#ef4444" />
                  <Text style={styles.errorText}>{result.error}</Text>
                  <TouchableOpacity onPress={resetScan} style={[styles.button, { marginTop: 20 }]}>
                    <Text style={styles.buttonText}>Try Another Scan</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {/* Status Bar */}
                  <View style={styles.successBar}>
                    <View style={styles.successDot} />
                    <Text style={styles.successText}>IDENTIFIED SUCCESSFULLY</Text>
                    <View style={styles.confidenceBadge}>
                      <Text style={styles.confidenceLabel}>AI CONFIDENCE</Text>
                      <Text style={styles.confidenceValue}>{result.confidence ? Math.round(result.confidence * 100) : 99}%</Text>
                    </View>
                  </View>

                  {/* Quick Actions */}
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.actionBtn} onPress={goToReminders}>
                      <LinearGradient colors={['#6366f1', '#4f46e5']} style={styles.actionGradient}>
                        <Ionicons name="alarm" size={20} color="#fff" />
                        <Text style={styles.actionText}>Set Reminder</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={goToInteractions}>
                      <LinearGradient colors={['#10b981', '#059669']} style={styles.actionGradient}>
                        <Ionicons name="git-compare" size={20} color="#fff" />
                        <Text style={styles.actionText}>Check Interactions</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  </View>

                  {/* Hero Section */}
                  <View style={styles.heroContainer}>
                    <View style={styles.pillIcon}><Text style={styles.pillText}>💊</Text></View>
                    <Text style={styles.heroTitle}>{result.medicineName || "Unknown"}</Text>

                    <View style={styles.tagContainer}>
                      <View style={styles.tagBlue}>
                        <Text style={styles.tagBlueText}>{result.strength || "Standard Dose"}</Text>
                      </View>
                      {result.composition && (
                        <View style={styles.tagPurple}>
                          <Text style={styles.tagPurpleText}>🧪 {result.composition}</Text>
                        </View>
                      )}
                    </View>

                    {result.manufacturer && (
                      <Text style={styles.manufacturer}>From {result.manufacturer}</Text>
                    )}
                  </View>

                  {/* Expiry & Mfg Box */}
                  {(() => {
                    const mfg = result.dates?.manufacturingDate;
                    const exp = result.dates?.expiryDate;
                    if ((!mfg || mfg === "Not Visible") && (!exp || exp === "Not Visible")) return null;
                    return (
                      <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 24, paddingBottom: 16 }}>
                        {mfg && mfg !== "Not Visible" && (
                          <View style={{ flex: 1, backgroundColor: '#f0f9ff', padding: 8, borderRadius: 12, borderWidth: 1, borderColor: '#bae6fd', alignItems: 'center' }}>
                            <Text style={{ fontSize: 10, color: '#0369a1', fontWeight: 'bold', textTransform: 'uppercase' }}>MFD Date</Text>
                            <Text style={{ fontSize: 12, color: '#0c4a6e', fontWeight: 'bold' }}>{mfg}</Text>
                          </View>
                        )}
                        {exp && exp !== "Not Visible" && (
                          <View style={{ flex: 1, backgroundColor: '#f0fdf4', padding: 8, borderRadius: 12, borderWidth: 1, borderColor: '#bbf7d0', alignItems: 'center' }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Text style={{ fontSize: 10, color: '#15803d', fontWeight: 'bold', textTransform: 'uppercase' }}>EXP Date</Text>
                              <Ionicons name="alert-circle" size={10} color="#15803d" />
                            </View>
                            <Text style={{ fontSize: 12, color: '#14532d', fontWeight: 'bold' }}>{exp}</Text>
                          </View>
                        )}
                      </View>
                    );
                  })()}

                  {/* 2. USAGE GUIDE (Horizontal) */}
                  {result.typical_schedule && (
                    <View style={{ flexDirection: 'row', backgroundColor: '#f0f9ff', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e0f2fe' }}>
                      <View style={{ flex: 1, alignItems: 'center', flexDirection: 'row', gap: 12 }}>
                        <View style={{ backgroundColor: '#fff', padding: 8, borderRadius: 20 }}><Text style={{ fontSize: 20 }}>⏰</Text></View>
                        <View>
                          <Text style={{ fontSize: 10, color: '#0369a1', fontWeight: 'bold', textTransform: 'uppercase' }}>Frequency</Text>
                          <Text style={{ fontSize: 16, color: '#0c4a6e', fontWeight: 'bold' }}>{result.typical_schedule?.frequency || "As directed"}</Text>
                        </View>
                      </View>
                      <View style={{ width: 1, backgroundColor: '#bae6fd' }} />
                      <View style={{ flex: 1, alignItems: 'center', flexDirection: 'row', gap: 12, paddingLeft: 12 }}>
                        <View style={{ backgroundColor: '#fff', padding: 8, borderRadius: 20 }}><Text style={{ fontSize: 20 }}>🍽️</Text></View>
                        <View>
                          <Text style={{ fontSize: 10, color: '#0369a1', fontWeight: 'bold', textTransform: 'uppercase' }}>Timing</Text>
                          <Text style={{ fontSize: 16, color: '#0c4a6e', fontWeight: 'bold' }}>{result.typical_schedule?.timing || "Doctor's Advice"}</Text>
                        </View>
                      </View>
                    </View>
                  )}

                  {/* 3. CLINICAL INSIGHT */}
                  <View style={styles.insightCard}>
                    <Text style={styles.quoteIcon}>❝</Text>
                    <Text style={styles.insightLabel}>CLINICAL INSIGHT</Text>
                    <Text style={styles.insightText}>
                      {result.doctor_insight || result.patientFriendlySpeech || "Analysis complete."}
                    </Text>
                  </View>

                  {/* 4. SAFETY GRID */}
                  {result.safetyAdvice && (
                    <View style={styles.safetyGrid}>
                      <View style={styles.safetyItem}>
                        <Text style={styles.safetyEmoji}>🍷</Text>
                        <Text style={styles.safetyLabel}>Alcohol</Text>
                        <Text style={styles.safetyValue}>{result.safetyAdvice.alcohol || "Consult"}</Text>
                      </View>
                      <View style={[styles.safetyItem, { borderRightWidth: 0 }]}>
                        <Text style={styles.safetyEmoji}>🤰</Text>
                        <Text style={styles.safetyLabel}>Pregnancy</Text>
                        <Text style={styles.safetyValue}>{result.safetyAdvice.pregnancy || "Consult"}</Text>
                      </View>
                      <View style={[styles.safetyItem, { borderLeftWidth: 1, borderLeftColor: '#f1f5f9' }]}>
                        <Text style={styles.safetyEmoji}>🚗</Text>
                        <Text style={styles.safetyLabel}>Driving</Text>
                        <Text style={styles.safetyValue}>{result.safetyAdvice.driving || "Caution"}</Text>
                      </View>
                    </View>
                  )}

                  {/* 5. DETAILS GRID (Indications & Side Effects) */}
                  <View style={{ flexDirection: 'column' }}>
                    {/* Indications */}
                    <View style={{ padding: 20 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                        <View style={{ backgroundColor: '#dcfce7', padding: 4, borderRadius: 6 }}><Ionicons name="medkit" size={16} color="#16a34a" /></View>
                        <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#111827' }}>Indications</Text>
                      </View>
                      {(result.uses || []).map((u: string, i: number) => (
                        <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 }}>
                          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#22c55e', marginTop: 6, marginRight: 8 }} />
                          <Text style={{ fontSize: 14, color: '#374151', lineHeight: 20 }}>{u}</Text>
                        </View>
                      ))}
                    </View>

                    {/* Side Effects */}
                    {result.sideEffects && (result.sideEffects || []).length > 0 && (
                      <View style={{ padding: 20, paddingTop: 0 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                          <View style={{ backgroundColor: '#ffedd5', padding: 4, borderRadius: 6 }}><Ionicons name="alert" size={16} color="#ea580c" /></View>
                          <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#111827' }}>Side Effects</Text>
                        </View>
                        {result.sideEffects.map((s: string, i: number) => (
                          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 }}>
                            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#f97316', marginTop: 6, marginRight: 8 }} />
                            <Text style={{ fontSize: 14, color: '#374151', lineHeight: 20 }}>{s}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>

                  {/* 6. WARNINGS (Precautions) */}
                  <View style={{ backgroundColor: '#fef2f2', padding: 20, borderTopWidth: 1, borderTopColor: '#fee2e2' }}>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Text style={{ fontSize: 24 }}>🛡️</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: '#7f1d1d', fontWeight: 'bold', marginBottom: 4 }}>Precautions</Text>
                        {(result.warnings || ["Always consult your doctor."]).map((w: string, i: number) => (
                          <Text key={i} style={{ color: '#991b1b', fontSize: 13, marginBottom: 4, lineHeight: 18 }}>• {w}</Text>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* Disclaimer */}
                  <View style={{ padding: 24, backgroundColor: '#fff' }}>
                    <Text style={{ fontSize: 12, color: '#94a3b8', fontStyle: 'italic', textAlign: 'center' }}>
                      "Identify medicines from labels. Always check actual package."
                    </Text>
                  </View>
                </>
              )}
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <>
          {/* Top Header Controls */}
          <View style={styles.topControls}>
            <TouchableOpacity onPress={toggleFlash} style={styles.iconButton}>
              <Ionicons name={flash === 'on' ? 'flash' : flash === 'auto' ? 'flash-outline' : 'flash-off'} size={24} color="#fff" />
            </TouchableOpacity>

            <View style={styles.modeSwitch}>
              <TouchableOpacity
                onPress={() => setScanMode('medicine')}
                style={[styles.modeBtn, scanMode === 'medicine' && styles.modeBtnActive]}
              >
                <Text style={[styles.modeText, scanMode === 'medicine' && styles.modeTextActive]}>Medicine</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Alert.alert("Coming Soon", "Prescription mode is currently under development.")}
                style={[styles.modeBtn, scanMode === 'prescription' && styles.modeBtnActive, { opacity: 0.6 }]}
              >
                <Text style={[styles.modeText, scanMode === 'prescription' && styles.modeTextActive]}>Prescription</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Camera View */}
          <CameraView
            style={styles.camera}
            facing="back"
            ref={cameraRef}
            flash={flash}
            zoom={zoom}
          >
            {isAutoScanning ? (
              <View style={[styles.cameraOverlay, { backgroundColor: 'rgba(99, 102, 241, 0.2)' }]}>
                <View style={styles.radarCircle}>
                  <Ionicons name="scan-outline" size={150} color="rgba(255,255,255,0.8)" />
                </View>
                <Text style={styles.guideText}>LIVE SCAN ACTIVE</Text>
                <Text style={{ color: '#fff', fontSize: 12, marginTop: 8 }}>Hold medicine steady...</Text>
              </View>
            ) : (
              <View style={styles.cameraOverlay} />
            )}
          </CameraView>

          {/* Controls */}
          <View style={styles.controls}>
            <TouchableOpacity style={styles.controlBtn} onPress={pickImage} disabled={isAutoScanning}>
              <Ionicons name="images" size={28} color={isAutoScanning ? "#475569" : "#fff"} />
              <Text style={[styles.controlLabel, isAutoScanning && { color: '#475569' }]}>GALLERY</Text>
            </TouchableOpacity>

            {isAutoScanning ? (
              <TouchableOpacity
                style={[styles.captureBtn, { borderColor: '#ef4444' }]}
                onPress={stopAutoScan}
              >
                <View style={[styles.captureInner, { backgroundColor: '#ef4444' }]} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.captureBtn, { width: 100, height: 100, borderRadius: 50, borderColor: '#6366f1' }]}
                onPress={startAutoScan}
              >
                <View style={[styles.captureInner, { backgroundColor: '#6366f1', justifyContent: 'center', alignItems: 'center' }]}>
                  <Ionicons name="scan" size={40} color="#fff" />
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.controlBtn} onPress={loadScanHistory} disabled={isAutoScanning}>
              <Ionicons name="time" size={28} color={isAutoScanning ? "#475569" : "#fff"} />
              <Text style={[styles.controlLabel, isAutoScanning && { color: '#475569' }]}>HISTORY</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* History Modal */}
      <Modal animationType="slide" transparent={true} visible={historyVisible} onRequestClose={() => setHistoryVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Scan History</Text>
              <TouchableOpacity onPress={() => setHistoryVisible(false)}>
                <Ionicons name="close" size={24} color="#64748b" />
              </TouchableOpacity>
            </View>
            {loadingHistory ? (
              <ActivityIndicator size="large" color="#6366f1" style={{ marginTop: 20 }} />
            ) : historyScans.length === 0 ? (
              <Text style={{ textAlign: 'center', color: '#94a3b8', marginTop: 20 }}>No scan history found.</Text>
            ) : (
              <ScrollView>
                {historyScans.map((scan) => (
                  <View key={scan.id} style={styles.historyItem}>
                    <TouchableOpacity style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} onPress={() => selectHistoryItem(scan)}>
                      {scan.imageBase64 ? (
                        <Image source={{ uri: `data:image/jpeg;base64,${scan.imageBase64}` }} style={styles.historyThumb} />
                      ) : (
                        <View style={[styles.historyThumb, { justifyContent: 'center', alignItems: 'center' }]}>
                          <Ionicons name="image-outline" size={24} color="#bdc3c7" />
                        </View>
                      )}
                      <View style={{ marginLeft: 12 }}>
                        <Text style={styles.historyName}>{scan.analysis?.medicineName || "Unknown"}</Text>
                        <Text style={styles.historyDate}>{new Date(scan.createdAt).toLocaleDateString()}</Text>
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteHistoryItem(scan.id)}>
                      <Ionicons name="trash-outline" size={20} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  background: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },

  // Top Controls
  topControls: { position: 'absolute', top: 50, left: 0, right: 0, zIndex: 10, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, alignItems: 'center' },
  iconButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  modeSwitch: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 20, padding: 4 },
  modeBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  modeBtnActive: { backgroundColor: '#6366f1' },
  modeText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  modeTextActive: { color: '#fff', fontWeight: 'bold' },

  // Permission
  permissionContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30, backgroundColor: '#fff' },
  permissionTitle: { fontSize: 24, fontWeight: '900', color: '#1e293b', marginTop: 20, textAlign: 'center' },
  permissionText: { fontSize: 16, color: '#64748b', textAlign: 'center', marginTop: 10, marginBottom: 30 },
  button: { backgroundColor: '#6366f1', paddingVertical: 16, paddingHorizontal: 32, borderRadius: 16 },
  buttonText: { color: '#fff', fontWeight: 'bold' },

  // Camera - Adjusted for Full Screen
  camera: { flex: 1 },
  cameraOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' },
  radarCircle: { width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(99, 102, 241, 0.3)', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)', marginBottom: 20 },

  scanFrame: { width: 280, height: 280, position: 'relative', justifyContent: 'center', alignItems: 'center' },
  docFrame: { width: width * 0.85, height: height * 0.65, position: 'relative', justifyContent: 'center', alignItems: 'center' },

  guideText: { color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: 'bold', marginTop: 0, textTransform: 'uppercase', letterSpacing: 1, textAlign: 'center' },

  // Controls
  controls: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 40, paddingBottom: 50, backgroundColor: 'transparent' },
  controlBtn: { alignItems: 'center', gap: 6 },
  controlLabel: { fontSize: 10, fontWeight: '900', color: '#cbd5e1', letterSpacing: 1 },
  captureBtn: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#fff', padding: 4, justifyContent: 'center', alignItems: 'center' },
  captureInner: { flex: 1, width: '100%', borderRadius: 40, backgroundColor: '#fff' },

  // Results UI
  imageCard: { height: 300, backgroundColor: '#000', borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden', elevation: 10 },
  imageCardDoc: { height: 400 }, // Taller for documents
  scannedImage: { width: '100%', height: '100%' },
  imageOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 24, paddingTop: 48, alignItems: 'center' },
  retakeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.2)', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  retakeText: { color: '#fff', fontWeight: '900', fontSize: 10, letterSpacing: 1 },

  loadingContainer: { padding: 40, alignItems: 'center' },
  loadingTitle: { marginTop: 20, fontSize: 14, fontWeight: '900', color: '#6366f1', letterSpacing: 2 },
  loadingSubtitle: { marginTop: 8, color: '#64748b', fontSize: 14 },

  // Hero & Details
  heroContainer: { padding: 24, alignItems: 'center', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  pillIcon: { width: 64, height: 64, backgroundColor: '#eff6ff', borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  pillText: { fontSize: 32 },
  heroTitle: { fontSize: 32, fontWeight: '900', color: '#0f172a', textAlign: 'center', lineHeight: 36, letterSpacing: -1 },
  tagContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12, marginBottom: 16 },
  tagBlue: { backgroundColor: '#eff6ff', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 100, borderWidth: 1, borderColor: '#dbeafe' },
  tagBlueText: { color: '#1d4ed8', fontSize: 12, fontWeight: '700' },
  tagPurple: { backgroundColor: '#faf5ff', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 100, borderWidth: 1, borderColor: '#f3e8ff' },
  tagPurpleText: { color: '#7e22ce', fontSize: 12, fontWeight: '700' },
  manufacturer: { fontSize: 10, fontWeight: '800', color: '#94a3b8', letterSpacing: 2, textTransform: 'uppercase' },

  // Expiry Box
  expiryBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginTop: 20, borderWidth: 2 },
  expiryValid: { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' },
  expiryExpired: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  expiryText: { fontSize: 14, fontWeight: '700' },

  // Usage Guide
  usageSection: { flexDirection: 'row', backgroundColor: '#f0f9ff', borderBottomWidth: 1, borderBottomColor: '#e0f2fe', padding: 24 },
  usageItem: { flex: 1, alignItems: 'center' },
  usageIconBase: { width: 48, height: 48, backgroundColor: '#fff', borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginBottom: 8, shadowColor: '#0ea5e9', shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
  usageLabel: { fontSize: 10, fontWeight: '800', color: '#0369a1', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 },
  usageValue: { fontSize: 16, fontWeight: '800', color: '#0c4a6e' },
  usageDivider: { width: 1, backgroundColor: '#bae6fd', marginHorizontal: 16 },

  // Clinical Insight
  insightCard: { padding: 24, backgroundColor: 'rgba(99, 102, 241, 0.05)', borderBottomWidth: 1, borderBottomColor: '#e0e7ff', position: 'relative' },
  quoteIcon: { position: 'absolute', top: 20, left: 20, fontSize: 60, color: '#6366f1', opacity: 0.1 },
  insightLabel: { fontSize: 10, fontWeight: '900', color: '#6366f1', letterSpacing: 2, marginBottom: 8, paddingLeft: 12 },
  insightText: { fontSize: 16, color: '#312e81', lineHeight: 24, fontWeight: '500', paddingLeft: 12 },

  // Safety Grid
  safetyGrid: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#f1f5f9', backgroundColor: '#fff' },
  safetyItem: { flex: 1, padding: 16, alignItems: 'center', borderRightWidth: 1, borderRightColor: '#f1f5f9' },
  safetyEmoji: { fontSize: 24, marginBottom: 4 },
  safetyLabel: { fontSize: 10, fontWeight: '800', color: '#64748b', textTransform: 'uppercase', marginBottom: 4 },
  safetyValue: { fontSize: 11, color: '#334155', textAlign: 'center', fontWeight: '600' },

  // List Sections
  listSection: { padding: 24, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  iconBoxGreen: { width: 32, height: 32, backgroundColor: '#dcfce7', borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  iconBoxOrange: { width: 32, height: 32, backgroundColor: '#ffedd5', borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  listTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  bulletItem: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#6366f1' },
  bulletText: { fontSize: 14, color: '#334155', fontWeight: '500' },

  // Warnings / Error
  warningBox: { backgroundColor: '#fef2f2', padding: 24, borderTopWidth: 1, borderTopColor: '#fee2e2' },
  sectionTitle: { fontSize: 11, fontWeight: '900', color: '#64748b', letterSpacing: 2, marginBottom: 10 },
  warningText: { color: '#ef4444', fontSize: 13, marginBottom: 4, paddingLeft: 10, fontWeight: '500' },
  errorCard: { backgroundColor: '#fef2f2', padding: 24, borderRadius: 24, alignItems: 'center', borderWidth: 1, borderColor: '#fee2e2' },
  errorText: { color: '#ef4444', fontWeight: 'bold', marginTop: 10, textAlign: 'center' },

  // Modal & History
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { height: '70%', backgroundColor: '#fff', borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  historyItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  historyThumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#f1f5f9' },
  historyName: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  historyDate: { fontSize: 12, color: '#94a3b8' },

  // Success & Actions
  successBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0fdf4', paddingVertical: 12, paddingHorizontal: 20, gap: 10, borderBottomWidth: 1, borderBottomColor: '#bbf7d0' },
  successDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22c55e' },
  successText: { fontSize: 10, fontWeight: '900', color: '#15803d', letterSpacing: 1 },
  confidenceBadge: { marginLeft: 'auto', backgroundColor: '#fff', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: '#bbf7d0', alignItems: 'center' },
  confidenceLabel: { fontSize: 8, color: '#15803d', fontWeight: 'bold' },
  confidenceValue: { fontSize: 12, color: '#14532d', fontWeight: '900' },

  actionRow: { flexDirection: 'row', padding: 20, gap: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  actionBtn: { flex: 1, borderRadius: 16, overflow: 'hidden', elevation: 2, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  actionGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, gap: 8 },
  actionText: { color: '#fff', fontWeight: 'bold', fontSize: 14 }
});
