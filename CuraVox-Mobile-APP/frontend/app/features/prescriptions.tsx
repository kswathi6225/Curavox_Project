import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Alert, Modal, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { authService } from '../../services/api';
import * as ImagePicker from 'expo-image-picker';

export default function PrescriptionsScreen() {
    const router = useRouter();
    const [prescriptions, setPrescriptions] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [modalVisible, setModalVisible] = useState(false);

    // New Rx State
    const [docName, setDocName] = useState('');
    const [rxDate, setRxDate] = useState(new Date().toISOString().split('T')[0]);
    const [image, setImage] = useState<string | null>(null);

    useEffect(() => {
        loadPrescriptions();
    }, []);

    const loadPrescriptions = async () => {
        // For MVP/Parity, we allow this to fail silently if backend route 404s (if user didn't restart server yet)
        // But ideally it fetches from /api/prescriptions
        try {
            const res = await authService.getPrescriptions();
            if (res.success) setPrescriptions(res.prescriptions);
        } catch (e) {
            console.log("Rx Load Error:", e);
        } finally {
            setLoading(false);
        }
    };

    const pickImage = async () => {
        let result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsEditing: true,
            quality: 1,
        });

        if (!result.canceled) {
            setImage(result.assets[0].uri);
        }
    };

    const handleSave = async () => {
        if (!docName || !image) {
            Alert.alert("Incomplete", "Please provide doctor name and image.");
            return;
        }

        // In a real app we'd upload this. For this demo, we mock the 'success' update to UI immediately
        // or call the actual API if implemented (which it is in server.py).
        // The previous server.py update INCLUDED /api/prescriptions POST.
        try {
            const formData = new FormData();
            formData.append('doctorName', docName);
            formData.append('date', rxDate);
            formData.append('image', {
                uri: image,
                type: 'image/jpeg',
                name: 'upload.jpg',
            } as any);

            const res = await authService.addPrescription(formData);
            if (res.success) {
                setModalVisible(false);
                setImage(null);
                setDocName('');
                loadPrescriptions();
                Alert.alert("Saved", "Prescription archived securely.");
            }
        } catch (e) {
            Alert.alert("Error", "Failed to upload.");
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                    <Ionicons name="arrow-back" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>My Prescriptions</Text>
                <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.addButton}>
                    <Ionicons name="add" size={24} color="#fff" />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.content}>
                {prescriptions.length === 0 ? (
                    <View style={styles.emptyState}>
                        <Ionicons name="document-text-outline" size={60} color="#cbd5e0" />
                        <Text style={styles.emptyText}>No prescriptions archived.</Text>
                        <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.ctaButton}>
                            <Text style={styles.ctaText}>Upload First Rx</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.grid}>
                        {prescriptions.map((rx) => (
                            <View key={rx.id} style={styles.card}>
                                <View style={styles.preview}>
                                    <Ionicons name="image" size={32} color="#a0aec0" />
                                </View>
                                <View style={styles.cardInfo}>
                                    <Text style={styles.docName}>{rx.doctorName}</Text>
                                    <Text style={styles.date}>{rx.date}</Text>
                                </View>
                            </View>
                        ))}
                    </View>
                )}
            </ScrollView>

            <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet">
                <View style={styles.modalContent}>
                    <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>Archive Prescription</Text>
                        <TouchableOpacity onPress={() => setModalVisible(false)}>
                            <Text style={styles.closeText}>Cancel</Text>
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity onPress={pickImage} style={styles.imagePicker}>
                        {image ? (
                            <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                        ) : (
                            <View style={{ alignItems: 'center' }}>
                                <Ionicons name="camera" size={40} color="#667eea" />
                                <Text style={styles.pickText}>Tap to Scan / Upload</Text>
                            </View>
                        )}
                    </TouchableOpacity>

                    <TextInput
                        style={styles.input}
                        placeholder="Doctor Name (e.g. Dr. Smith)"
                        value={docName}
                        onChangeText={setDocName}
                    />
                    <TextInput
                        style={styles.input}
                        placeholder="Date (YYYY-MM-DD)"
                        value={rxDate}
                        onChangeText={setRxDate}
                    />

                    <TouchableOpacity style={styles.saveButton} onPress={handleSave}>
                        <Text style={styles.saveText}>Save to Secure Vault</Text>
                    </TouchableOpacity>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc' },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 20, backgroundColor: '#fff' },
    backButton: { padding: 8 },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#2d3748' },
    addButton: { backgroundColor: '#667eea', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },

    content: { padding: 20 },
    emptyState: { alignItems: 'center', marginTop: 100 },
    emptyText: { fontSize: 18, color: '#a0aec0', marginTop: 16, marginBottom: 24 },
    ctaButton: { backgroundColor: '#667eea', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
    ctaText: { color: '#fff', fontWeight: 'bold' },

    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    card: { width: '47%', backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', marginBottom: 16 },
    preview: { height: 100, backgroundColor: '#edf2f7', alignItems: 'center', justifyContent: 'center' },
    cardInfo: { padding: 12 },
    docName: { fontWeight: 'bold', color: '#2d3748', fontSize: 14 },
    date: { color: '#a0aec0', fontSize: 12 },

    modalContent: { flex: 1, padding: 30, paddingTop: 60 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 30 },
    modalTitle: { fontSize: 24, fontWeight: 'bold' },
    closeText: { fontSize: 16, color: '#667eea' },
    imagePicker: { height: 200, backgroundColor: '#edf2f7', borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 20, overflow: 'hidden' },
    pickText: { marginTop: 10, color: '#667eea', fontWeight: '600' },
    input: { backgroundColor: '#f7fafc', padding: 16, borderRadius: 12, fontSize: 16, marginBottom: 16 },
    saveButton: { backgroundColor: '#667eea', padding: 18, borderRadius: 16, alignItems: 'center' },
    saveText: { color: '#fff', fontSize: 16, fontWeight: 'bold' }
});
