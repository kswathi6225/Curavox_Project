import { View, Text, StyleSheet, TouchableOpacity, Image, Alert, ActivityIndicator, ScrollView, Modal } from 'react-native';
import { useState, useEffect } from 'react';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { scanService } from '../../services/api';

export default function ScannerScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraRef, setCameraRef] = useState<any>(null);
  const [scannedImage, setScannedImage] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<any>(null);

  // History State
  const [historyVisible, setHistoryVisible] = useState(false);
  const [historyScans, setHistoryScans] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadScanHistory = async () => {
    setLoadingHistory(true);
    setHistoryVisible(true);
    try {
      const res = await scanService.getHistory();
      if (res.success) {
        // Filter out manual entries, show only actual scans
        const scans = res.scans.filter((s: any) => s.analysis?.isManual !== true);
        setHistoryScans(scans);
      }
    } catch (e) {
      Alert.alert("Error", "Failed to load history");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleDeleteHistoryItem = async (id: string) => {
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
  };

  useEffect(() => {
    (async () => {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Camera roll permission is required');
      }
    })();
  }, []);

  if (!permission) {
    return <View style={styles.container}><Text>Loading...</Text></View>;
  }

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <View style={styles.permissionContainer}>
          <Ionicons name="camera" size={64} color="#667eea" />
          <Text style={styles.permissionTitle}>Camera Permission Required</Text>
          <Text style={styles.permissionText}>
            CuraVox needs camera access to scan medicine labels
          </Text>
          <TouchableOpacity style={styles.button} onPress={requestPermission}>
            <Text style={styles.buttonText}>Grant Permission</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const takePicture = async () => {
    if (cameraRef) {
      Speech.speak('Taking picture');
      const photo = await cameraRef.takePictureAsync({
        quality: 0.8,
        base64: true,
      });
      setScannedImage(photo.uri);
      analyzeMedicine(photo);
    }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled && result.assets[0]) {
      setScannedImage(result.assets[0].uri);
      analyzeMedicine(result.assets[0]);
    }
  };

  const analyzeMedicine = async (photo: any) => {
    setAnalyzing(true);
    Speech.speak('Analyzing medicine. Please wait.');

    try {
      const response = await scanService.uploadScan(photo);

      if (response.success) {
        const analysis = response.analysis;

        if (analysis.error) {
          Speech.speak(analysis.error);
          Alert.alert('Cannot Identify', analysis.error);
          setResult({ error: analysis.error });
        } else {
          const speechText = analysis.patientFriendlySpeech ||
            `Medicine identified: ${analysis.medicineName}. ${analysis.uses?.[0] || ''}`;
          Speech.speak(speechText);
          setResult(analysis);
        }
      }
    } catch {
      const errorMsg = 'Failed to analyze medicine. Please try again.';
      Speech.speak(errorMsg);
      Alert.alert('Error', errorMsg);
      setResult({ error: errorMsg });
    } finally {
      setAnalyzing(false);
    }
  };

  const resetScan = () => {
    setScannedImage(null);
    setResult(null);
    Speech.speak('Ready to scan');
  };

  if (scannedImage) {
    return (
      <ScrollView style={styles.container}>
        <View style={styles.resultContainer}>
          <Image source={{ uri: scannedImage }} style={styles.scannedImage} />

          {analyzing ? (
            <View style={styles.analyzingContainer}>
              <ActivityIndicator size="large" color="#667eea" />
              <Text style={styles.analyzingText}>Analyzing medicine...</Text>
            </View>
          ) : result ? (
            result.error ? (
              <View style={styles.errorContainer}>
                <Ionicons name="alert-circle" size={48} color="#ff6b6b" />
                <Text style={styles.errorText}>{result.error}</Text>
              </View>
            ) : (
              <View style={styles.infoContainer}>
                <Text style={styles.medicineName}>{result.medicineName}</Text>
                {result.composition && (
                  <Text style={styles.composition}>{result.composition}</Text>
                )}
                {result.manufacturer && (
                  <Text style={styles.manufacturer}>
                    Manufacturer: {result.manufacturer}
                  </Text>
                )}
                {result.strength && (
                  <Text style={styles.strength}>Strength: {result.strength}</Text>
                )}

                {result.uses && result.uses.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Uses:</Text>
                    {result.uses.map((use: string, idx: number) => (
                      <Text key={idx} style={styles.listItem}>• {use}</Text>
                    ))}
                  </View>
                )}

                {result.sideEffects && result.sideEffects.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Side Effects:</Text>
                    {result.sideEffects.map((effect: string, idx: number) => (
                      <Text key={idx} style={styles.listItem}>• {effect}</Text>
                    ))}
                  </View>
                )}

                {result.warnings && result.warnings.length > 0 && (
                  <View style={[styles.section, styles.warningSection]}>
                    <Ionicons name="warning" size={24} color="#ff6b6b" />
                    <Text style={styles.sectionTitle}>Warnings:</Text>
                    {result.warnings.map((warning: string, idx: number) => (
                      <Text key={idx} style={styles.warningItem}>• {warning}</Text>
                    ))}
                  </View>
                )}

                {result.dosageInstructions && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Dosage Instructions:</Text>
                    <Text style={styles.instructions}>{result.dosageInstructions}</Text>
                  </View>
                )}

                <View style={styles.confidenceContainer}>
                  <Text style={styles.confidenceText}>
                    Confidence: {Math.round((result.confidence || 0) * 100)}%
                  </Text>
                </View>
              </View>
            )
          ) : null}

          <TouchableOpacity style={styles.resetButton} onPress={resetScan}>
            <Ionicons name="refresh" size={24} color="#fff" />
            <Text style={styles.resetButtonText}>Scan Another</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }



  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Medicine Scanner</Text>
        <Text style={styles.headerSubtitle}>Point camera at medicine label</Text>
      </View>

      <CameraView
        style={styles.camera}
        facing="back"
        ref={(ref) => setCameraRef(ref)}
      >
        <View style={styles.cameraOverlay}>
          <View style={styles.scanFrame} />
        </View>
      </CameraView>

      <View style={styles.controls}>
        <TouchableOpacity style={styles.controlButton} onPress={pickImage}>
          <Ionicons name="images" size={32} color="#667eea" />
          <Text style={styles.controlText}>Gallery</Text>
        </TouchableOpacity>

        {/* Capture */}
        <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
          <View style={styles.captureButtonInner} />
        </TouchableOpacity>

        {/* History Button */}
        <TouchableOpacity style={styles.controlButton} onPress={loadScanHistory}>
          <Ionicons name="time" size={32} color="#667eea" />
          <Text style={styles.controlText}>History</Text>
        </TouchableOpacity>
      </View>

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
              <ActivityIndicator size="large" color="#667eea" style={{ marginTop: 20 }} />
            ) : historyScans.length === 0 ? (
              <Text style={{ textAlign: 'center', color: '#94a3b8', marginTop: 20 }}>No scan history found.</Text>
            ) : (
              <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
                {historyScans.map((scan) => (
                  <View key={scan.id} style={styles.historyItemContainer}>
                    <TouchableOpacity style={styles.historyItemContent} onPress={() => selectHistoryItem(scan)}>
                      <Image
                        source={scan.imageBase64 ? { uri: `data:image/jpeg;base64,${scan.imageBase64}` } : require('../../assets/icon.png')}
                        style={styles.historyImage}
                      />
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={styles.historyName}>{scan.analysis?.medicineName || "Unknown"}</Text>
                        <Text style={styles.historyDate}>{new Date(scan.createdAt).toLocaleDateString()}</Text>
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.deleteHistoryBtn} onPress={() => handleDeleteHistoryItem(scan.id)}>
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
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  permissionTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 24,
    marginBottom: 12,
  },
  permissionText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 32,
  },
  button: {
    backgroundColor: '#667eea',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 24,
    paddingBottom: 16,
    backgroundColor: '#fff',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanFrame: {
    width: 300,
    height: 300,
    borderWidth: 3,
    borderColor: '#fff',
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    backgroundColor: '#fff',
  },
  controlButton: {
    alignItems: 'center',
    gap: 8,
  },
  controlText: {
    color: '#667eea',
    fontSize: 12,
    fontWeight: '600',
  },
  captureButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#667eea',
  },
  captureButtonInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#667eea',
  },
  resultContainer: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: 60,
  },
  scannedImage: {
    width: '100%',
    height: 300,
    resizeMode: 'contain',
    backgroundColor: '#f5f5f5',
  },
  analyzingContainer: {
    padding: 48,
    alignItems: 'center',
  },
  analyzingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#667eea',
  },
  errorContainer: {
    padding: 32,
    alignItems: 'center',
  },
  errorText: {
    marginTop: 16,
    fontSize: 16,
    color: '#ff6b6b',
    textAlign: 'center',
  },
  infoContainer: {
    padding: 24,
  },
  medicineName: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  composition: {
    fontSize: 16,
    color: '#667eea',
    marginBottom: 12,
  },
  manufacturer: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  strength: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
  },
  section: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  listItem: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
    paddingLeft: 8,
  },
  warningSection: {
    backgroundColor: '#fff5f5',
    padding: 12,
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: '#ff6b6b',
  },
  warningItem: {
    fontSize: 14,
    color: '#ff6b6b',
    marginBottom: 4,
    paddingLeft: 8,
    fontWeight: '600',
  },
  instructions: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  confidenceContainer: {
    marginTop: 16,
    padding: 12,
    backgroundColor: '#f0f0ff',
    borderRadius: 8,
    alignItems: 'center',
  },
  confidenceText: {
    fontSize: 14,
    color: '#667eea',
    fontWeight: '600',
  },
  resetButton: {
    flexDirection: 'row',
    backgroundColor: '#667eea',
    padding: 16,
    margin: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  resetButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },

  // History Modal Styles
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, height: '60%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#1e293b' },
  historyItemContainer: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  historyItemContent: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 12 },
  historyImage: { width: 50, height: 50, borderRadius: 8, backgroundColor: '#f1f5f9' },
  historyName: { fontSize: 16, fontWeight: 'bold', color: '#1e293b' },
  historyDate: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  deleteHistoryBtn: { padding: 12, justifyContent: 'center', alignItems: 'center' }
});
