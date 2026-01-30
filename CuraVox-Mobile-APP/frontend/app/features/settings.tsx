
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, Alert, Animated } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { LinearGradient } from 'expo-linear-gradient';

export default function SettingsScreen() {
    const router = useRouter();

    // State
    const [highContrast, setHighContrast] = useState(false);
    const [largeCursor, setLargeCursor] = useState(false);
    const [voiceFeedback, setVoiceFeedback] = useState(true);
    const [notifications, setNotifications] = useState(true);
    const [fontSize, setFontSize] = useState('normal'); // normal, large, x-large

    // Animations
    const fadeAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        loadSettings();
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
        }).start();
    }, []);

    const loadSettings = async () => {
        try {
            const storedSettings = await AsyncStorage.getItem('userSettings');
            if (storedSettings) {
                const settings = JSON.parse(storedSettings);
                setHighContrast(settings.highContrast ?? false);
                setLargeCursor(settings.largeCursor ?? false);
                setVoiceFeedback(settings.voiceFeedback ?? true);
                setNotifications(settings.notifications ?? true);
                setFontSize(settings.fontSize ?? 'normal');
            }
        } catch (e) {
            console.error('Failed to load settings', e);
        }
    };

    const saveSetting = async (key: string, value: any) => {
        try {
            const currentSettings = await AsyncStorage.getItem('userSettings');
            const settings = currentSettings ? JSON.parse(currentSettings) : {};
            const newSettings = { ...settings, [key]: value };

            await AsyncStorage.setItem('userSettings', JSON.stringify(newSettings));

            // Speak feedback
            if (voiceFeedback && key !== 'voiceFeedback') {
                // Don't speak if we just turned off voice
                const label = key.replace(/([A-Z])/g, ' $1').toLowerCase();
                Speech.speak(`${label} ${value ? 'enabled' : 'disabled'}`);
            } else if (key === 'voiceFeedback' && value === true) {
                Speech.speak('Voice feedback enabled');
            }

        } catch (e) {
            console.error('Failed to save setting', e);
        }
    };

    const toggleHighContrast = (val: boolean) => {
        setHighContrast(val);
        saveSetting('highContrast', val);
    };

    const toggleLargeCursor = (val: boolean) => {
        setLargeCursor(val);
        saveSetting('largeCursor', val);
    };

    const toggleVoiceFeedback = (val: boolean) => {
        setVoiceFeedback(val);
        saveSetting('voiceFeedback', val);
    };

    const toggleNotifications = (val: boolean) => {
        setNotifications(val);
        saveSetting('notifications', val);
    };

    const resetDefaults = async () => {
        Alert.alert(
            "Reset All Settings",
            "Are you sure you want to restore default preferences?",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Reset",
                    style: "destructive",
                    onPress: async () => {
                        await AsyncStorage.removeItem('userSettings');
                        setHighContrast(false);
                        setLargeCursor(false);
                        setVoiceFeedback(true);
                        setNotifications(true);
                        setFontSize('normal');
                        Speech.speak("Settings reset to defaults");
                    }
                }
            ]
        );
    };

    return (
        <View style={styles.container}>
            {/* Header */}
            <LinearGradient colors={['#fff', '#f8fafc']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                        <Ionicons name="arrow-back" size={24} color="#1e293b" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Control Matrix</Text>
                    <TouchableOpacity onPress={resetDefaults} style={styles.resetButton}>
                        <Text style={styles.resetText}>Reset</Text>
                    </TouchableOpacity>
                </View>
                <Text style={styles.headerSubtitle}>Customize your accessibility preferences</Text>
            </LinearGradient>

            <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>

                {/* APPEARANCE SECTION */}
                <Animated.View style={[styles.section, { opacity: fadeAnim }]}>
                    <View style={styles.sectionHeader}>
                        <View style={[styles.iconBox, { backgroundColor: '#e0f2fe' }]}>
                            <Ionicons name="color-palette" size={20} color="#0284c7" />
                        </View>
                        <Text style={styles.sectionTitle}>Appearance</Text>
                    </View>

                    <View style={styles.card}>
                        <View style={styles.settingRow}>
                            <View style={styles.settingInfo}>
                                <Text style={styles.settingLabel}>High Contrast Mode</Text>
                                <Text style={styles.settingDesc}>Increase contrast between text and background</Text>
                            </View>
                            <Switch
                                value={highContrast}
                                onValueChange={toggleHighContrast}
                                trackColor={{ false: '#e2e8f0', true: '#0284c7' }}
                            />
                        </View>

                        <View style={styles.divider} />

                        <View style={styles.settingRow}>
                            <View style={styles.settingInfo}>
                                <Text style={styles.settingLabel}>Large Cursor</Text>
                                <Text style={styles.settingDesc}>Enhance visibility of touch targets</Text>
                            </View>
                            <Switch
                                value={largeCursor}
                                onValueChange={toggleLargeCursor}
                                trackColor={{ false: '#e2e8f0', true: '#0284c7' }}
                            />
                        </View>
                    </View>
                </Animated.View>

                {/* ACCESSIBILITY SECTION (VOX) */}
                <Animated.View style={[styles.section, { opacity: fadeAnim }]}>
                    <View style={styles.sectionHeader}>
                        <View style={[styles.iconBox, { backgroundColor: '#f0fdf4' }]}>
                            <Ionicons name="accessibility" size={20} color="#16a34a" />
                        </View>
                        <Text style={styles.sectionTitle}>Interaction Node (VOX)</Text>
                    </View>

                    <View style={styles.card}>
                        <View style={styles.settingRow}>
                            <View style={styles.settingInfo}>
                                <Text style={styles.settingLabel}>Voice Feedback</Text>
                                <Text style={styles.settingDesc}>
                                    {voiceFeedback ? "Voice feedback is currently enabled" : "Voice feedback is disabled"}
                                </Text>
                            </View>
                            <Switch
                                value={voiceFeedback}
                                onValueChange={toggleVoiceFeedback}
                                trackColor={{ false: '#e2e8f0', true: '#16a34a' }}
                            />
                        </View>
                        <View style={styles.settingNote}>
                            <Ionicons name="information-circle-outline" size={14} color="#64748b" />
                            <Text style={styles.noteText}>Toggle to enable or disable all voice feedback throughout the application</Text>
                        </View>
                    </View>
                </Animated.View>

                {/* NOTIFICATIONS SECTION */}
                <Animated.View style={[styles.section, { opacity: fadeAnim }]}>
                    <View style={styles.sectionHeader}>
                        <View style={[styles.iconBox, { backgroundColor: '#fff7ed' }]}>
                            <Ionicons name="notifications" size={20} color="#ea580c" />
                        </View>
                        <Text style={styles.sectionTitle}>Notifications</Text>
                    </View>

                    <View style={styles.card}>
                        <View style={styles.settingRow}>
                            <View style={styles.settingInfo}>
                                <Text style={styles.settingLabel}>Push Notifications</Text>
                                <Text style={styles.settingDesc}>Receive alerts for reminders and updates</Text>
                            </View>
                            <Switch
                                value={notifications}
                                onValueChange={toggleNotifications}
                                trackColor={{ false: '#e2e8f0', true: '#ea580c' }}
                            />
                        </View>
                    </View>
                </Animated.View>

                {/* ACCESSIBILITY TIPS */}
                <View style={styles.tipCard}>
                    <View style={styles.tipHeader}>
                        <Ionicons name="information-circle" size={24} color="#6366f1" />
                        <Text style={styles.tipTitle}>Accessibility Tips</Text>
                    </View>
                    <View style={styles.tipList}>
                        <Text style={styles.tipItem}>• Press Tab to navigate between interactive elements</Text>
                        <Text style={styles.tipItem}>• Press Enter or Space to activate buttons</Text>
                        <Text style={styles.tipItem}>• Changes are saved automatically</Text>
                    </View>
                </View>

                <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
                    <Ionicons name="arrow-back" size={16} color="#64748b" />
                    <Text style={styles.backLinkText}>Back to Dashboard</Text>
                </TouchableOpacity>

                <View style={{ height: 40 }} />
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8fafc' },
    header: {
        paddingTop: 60,
        paddingHorizontal: 20,
        paddingBottom: 20,
        backgroundColor: '#fff',
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9'
    },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    headerTitle: { fontSize: 24, fontWeight: '800', color: '#1e293b' },
    headerSubtitle: { fontSize: 14, color: '#64748b', marginTop: 4 },
    backButton: { padding: 8, marginLeft: -8 },
    resetButton: { paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#f1f5f9', borderRadius: 8 },
    resetText: { fontSize: 12, fontWeight: '600', color: '#ef4444' },

    content: { padding: 20 },
    section: { marginBottom: 24 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
    iconBox: { width: 32, height: 32, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: '#334155' },

    card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, shadowColor: '#000', shadowOpacity: 0.02, shadowRadius: 8, elevation: 1 },
    settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
    settingInfo: { flex: 1, marginRight: 16 },
    settingLabel: { fontSize: 16, fontWeight: '600', color: '#1e293b', marginBottom: 4 },
    settingDesc: { fontSize: 12, color: '#64748b', lineHeight: 18 },

    divider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 12 },
    settingNote: { marginTop: 12, flexDirection: 'row', gap: 8, backgroundColor: '#f8fafc', padding: 10, borderRadius: 8 },
    noteText: { flex: 1, fontSize: 11, color: '#64748b', lineHeight: 16 },

    tipCard: { backgroundColor: '#eff6ff', borderRadius: 16, padding: 20, marginBottom: 24, borderLeftWidth: 4, borderLeftColor: '#6366f1' },
    tipHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
    tipTitle: { fontSize: 16, fontWeight: '700', color: '#1e293b' },
    tipList: { gap: 8 },
    tipItem: { fontSize: 13, color: '#475569', lineHeight: 20 },

    backLink: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, padding: 16 },
    backLinkText: { color: '#64748b', fontWeight: '600', fontSize: 14 }
});
