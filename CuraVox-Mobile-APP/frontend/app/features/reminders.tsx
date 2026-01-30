import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Platform, Modal, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { authService } from '../../services/api';
import * as Speech from 'expo-speech';
import DateTimePicker from '@react-native-community/datetimepicker';

// Note: For a real app, you'd use expo-notifications here.
// For this parity phase, we focus on the UI and Backend Logic first.

export default function RemindersScreen() {
    const router = useRouter();
    const [reminders, setReminders] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'upcoming' | 'taken'>('upcoming');
    const [modalVisible, setModalVisible] = useState(false);

    // New Reminder State
    const [newMedName, setNewMedName] = useState('');
    const [newMedDosage, setNewMedDosage] = useState(''); // e.g., "1 Tablet"
    const [newMedTime, setNewMedTime] = useState(new Date());
    const [selectedDays, setSelectedDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    const [showTimePicker, setShowTimePicker] = useState(false);

    useEffect(() => {
        loadReminders();
    }, []);

    const loadReminders = async () => {
        try {
            setLoading(true);
            const res = await authService.getReminders();
            if (res.success) {
                setReminders(res.reminders);
            }
        } catch (e) {
            console.error(e);
            Alert.alert("Error", "Failed to load reminders");
        } finally {
            setLoading(false);
        }
    };

    const handleAddReminder = async () => {
        if (!newMedName) {
            Alert.alert("Missing Info", "Please enter a medicine name");
            return;
        }

        try {
            const timeString = newMedTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
            const res = await authService.createReminder({
                medicineName: newMedName,
                dosage: newMedDosage,
                time: timeString,
                days: selectedDays
            });

            if (res.success) {
                Speech.speak(`Reminder set for ${newMedName}`);
                setModalVisible(false);
                setNewMedName('');
                setNewMedDosage('');
                loadReminders();
            }
        } catch (e) {
            Alert.alert("Error", "Could not save reminder");
        }
    };

    const handleDelete = async (id: string) => {
        Alert.alert("Delete", "Remove this reminder?", [
            { text: "Cancel" },
            {
                text: "Delete", style: 'destructive', onPress: async () => {
                    await authService.deleteReminder(id);
                    loadReminders();
                }
            }
        ]);
    };

    const toggleDay = (day: string) => {
        if (selectedDays.includes(day)) {
            setSelectedDays(selectedDays.filter(d => d !== day));
        } else {
            setSelectedDays([...selectedDays, day]);
        }
    };

    const daysOptions = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    return (
        <View style={styles.container}>
            <LinearGradient colors={['#ffffff', '#f8fafc']} style={styles.container}>

                {/* Header */}
                <View style={styles.header}>
                    <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                        <Ionicons name="arrow-back" size={24} color="#333" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Medication Schedule</Text>
                    <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.addButton}>
                        <Ionicons name="add" size={24} color="#fff" />
                    </TouchableOpacity>
                </View>

                {/* Tabs */}
                <View style={styles.tabContainer}>
                    <TouchableOpacity style={[styles.tab, activeTab === 'upcoming' && styles.activeTab]} onPress={() => setActiveTab('upcoming')}>
                        <Text style={[styles.tabText, activeTab === 'upcoming' && styles.activeTabText]}>Upcoming</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.tab, activeTab === 'taken' && styles.activeTab]} onPress={() => setActiveTab('taken')}>
                        <Text style={[styles.tabText, activeTab === 'taken' && styles.activeTabText]}>History</Text>
                    </TouchableOpacity>
                </View>

                {/* Content */}
                {loading ? (
                    <ActivityIndicator size="large" color="#667eea" style={{ marginTop: 50 }} />
                ) : (
                    <ScrollView contentContainerStyle={styles.listContent}>
                        {reminders.length === 0 ? (
                            <View style={styles.emptyState}>
                                <Ionicons name="alarm-outline" size={60} color="#cbd5e0" />
                                <Text style={styles.emptyText}>No reminders set yet.</Text>
                                <Text style={styles.emptySubText}>Tap the + button to stay on track.</Text>
                            </View>
                        ) : (
                            reminders.map((rem) => (
                                <View key={rem.id} style={styles.card}>
                                    <View style={styles.cardHeader}>
                                        <View style={styles.iconBox}>
                                            <Ionicons name="medkit" size={20} color="#667eea" />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.medName}>{rem.medicineName}</Text>
                                            {rem.dosage && <Text style={styles.medDosage}>{rem.dosage}</Text>}
                                            <Text style={styles.medTime}>Every day at {rem.time}</Text>
                                        </View>
                                        <TouchableOpacity onPress={() => handleDelete(rem.id)} style={styles.deleteBtn}>
                                            <Ionicons name="trash-outline" size={20} color="#e53e3e" />
                                        </TouchableOpacity>
                                    </View>

                                    <View style={styles.daysRow}>
                                        {rem.days && rem.days.map((d: string, i: number) => (
                                            <View key={i} style={styles.dayBadge}>
                                                <Text style={styles.dayText}>{d}</Text>
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            ))
                        )}
                    </ScrollView>
                )}

                {/* Add Reminder Modal */}
                <Modal animationType="slide" transparent={true} visible={modalVisible} onRequestClose={() => setModalVisible(false)}>
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContent}>
                            <View style={styles.modalHeader}>
                                <Text style={styles.modalTitle}>Add Reminder</Text>
                                <TouchableOpacity onPress={() => setModalVisible(false)}>
                                    <Ionicons name="close" size={24} color="#a0aec0" />
                                </TouchableOpacity>
                            </View>

                            <Text style={styles.inputLabel}>Medicine Name</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="e.g. Metformin"
                                value={newMedName}
                                onChangeText={setNewMedName}
                            />

                            <Text style={styles.inputLabel}>Dosage</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="e.g. 500mg, 1 Tablet"
                                value={newMedDosage}
                                onChangeText={setNewMedDosage}
                            />

                            <Text style={styles.inputLabel}>Time</Text>
                            {Platform.OS === 'android' ? (
                                <TouchableOpacity onPress={() => setShowTimePicker(true)} style={styles.timeSelector}>
                                    <Text style={styles.timeText}>{newMedTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                                </TouchableOpacity>
                            ) : (
                                <DateTimePicker
                                    value={newMedTime}
                                    mode="time"
                                    display="spinner"
                                    onChange={(e, date) => date && setNewMedTime(date)}
                                    style={{ alignSelf: 'flex-start', marginBottom: 20 }}
                                />
                            )}
                            {showTimePicker && Platform.OS === 'android' && (
                                <DateTimePicker
                                    value={newMedTime}
                                    mode="time"
                                    display="default"
                                    onChange={(e, date) => {
                                        setShowTimePicker(false);
                                        if (date) setNewMedTime(date);
                                    }}
                                />
                            )}

                            <Text style={styles.inputLabel}>Repeat Days</Text>
                            <View style={styles.daysSelector}>
                                {daysOptions.map(day => (
                                    <TouchableOpacity key={day}
                                        style={[styles.dayOption, selectedDays.includes(day) && styles.activeDayOption]}
                                        onPress={() => toggleDay(day)}
                                    >
                                        <Text style={[styles.dayOptionText, selectedDays.includes(day) && styles.activeDayOptionText]}>{day[0]}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <TouchableOpacity style={styles.saveButton} onPress={handleAddReminder}>
                                <LinearGradient colors={['#667eea', '#764ba2']} style={styles.saveGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                                    <Text style={styles.saveButtonText}>Save Alarm</Text>
                                </LinearGradient>
                            </TouchableOpacity>

                        </View>
                    </View>
                </Modal>

            </LinearGradient>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 20 },
    backButton: { padding: 8 },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#2d3748' },
    addButton: { backgroundColor: '#667eea', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', shadowColor: '#667eea', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 5 },

    tabContainer: { flexDirection: 'row', paddingHorizontal: 20, marginBottom: 20 },
    tab: { marginRight: 20, paddingBottom: 8 },
    activeTab: { borderBottomWidth: 2, borderBottomColor: '#667eea' },
    tabText: { fontSize: 16, color: '#a0aec0', fontWeight: '600' },
    activeTabText: { color: '#667eea' },

    listContent: { paddingHorizontal: 20, paddingBottom: 40 },
    emptyState: { alignItems: 'center', marginTop: 100 },
    emptyText: { fontSize: 18, fontWeight: 'bold', color: '#cbd5e0', marginTop: 16 },
    emptySubText: { fontSize: 14, color: '#a0aec0', marginTop: 8 },

    card: { backgroundColor: '#fff', borderRadius: 20, padding: 20, marginBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 },
    cardHeader: { flexDirection: 'row', alignItems: 'center' },
    iconBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#ebf4ff', alignItems: 'center', justifyContent: 'center', marginRight: 16 },
    medName: { fontSize: 16, fontWeight: 'bold', color: '#2d3748' },
    medDosage: { fontSize: 14, color: '#667eea', fontWeight: '600', marginBottom: 2 }, // New Style
    medTime: { fontSize: 13, color: '#718096', marginTop: 2 },
    deleteBtn: { padding: 8 },
    daysRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, gap: 8 },
    dayBadge: { backgroundColor: '#f7fafc', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: '#edf2f7' },
    dayText: { fontSize: 10, color: '#718096', fontWeight: 'bold', textTransform: 'uppercase' },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 30, minHeight: 500 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 },
    modalTitle: { fontSize: 24, fontWeight: 'bold', color: '#2d3748' },
    inputLabel: { fontSize: 12, fontWeight: 'bold', color: '#a0aec0', textTransform: 'uppercase', marginBottom: 8, marginTop: 16 },
    input: { backgroundColor: '#f7fafc', padding: 16, borderRadius: 12, fontSize: 16, color: '#2d3748' },

    timeSelector: { backgroundColor: '#f7fafc', padding: 16, borderRadius: 12, alignItems: 'center' },
    timeText: { fontSize: 24, fontWeight: 'bold', color: '#2d3748' },

    daysSelector: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
    dayOption: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#f7fafc', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#edf2f7' },
    activeDayOption: { backgroundColor: '#667eea', borderColor: '#667eea' },
    dayOptionText: { fontSize: 12, fontWeight: 'bold', color: '#718096' },
    activeDayOptionText: { color: '#fff' },

    saveButton: { marginTop: 40, borderRadius: 20, overflow: 'hidden', shadowColor: '#667eea', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
    saveGradient: { paddingVertical: 18, alignItems: 'center' },
    saveButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' }

});
