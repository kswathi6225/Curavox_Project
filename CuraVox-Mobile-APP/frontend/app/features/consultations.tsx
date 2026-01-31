import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Speech from 'expo-speech';
import { Audio } from 'expo-av';
import { authService } from '../../services/api';

// --- CONFIGURATION ---
// --- CONFIGURATION ---
const METERING_THRESHOLD = -35; // dB (Balanced sensitivity)
const SILENCE_DURATION = 1200;   // ms of silence to trigger "Send" (Snappier)
const MIN_RECORD_DURATION = 1000; // ms minimum to avoid noise triggers

// Mounted Ref (Global fallback not ideal, moving to component)

export default function ConsultationScreen() {
    const router = useRouter();
    const isMounted = useRef(true);
    const [isListening, setIsListening] = useState(false);
    const [isSpeakingToUser, setIsSpeakingToUser] = useState(false);
    const [status, setStatus] = useState("Initializing...");
    const [pulseAnim] = useState(new Animated.Value(1));
    const animationRef = useRef<Animated.CompositeAnimation | null>(null);
    const recordingRef = useRef<Audio.Recording | null>(null);
    const silenceTimer = useRef<any>(null);
    const lastAudioLevel = useRef<number>(-160);
    const isStopping = useRef(false);
    const hasSpoken = useRef(false);
    const startTime = useRef(0);
    const lastVoiceTime = useRef(0);
    const [recording, setRecording] = useState<Audio.Recording | null>(null);


    const speakText = (text: string, onDone?: () => void) => {
        if (!isMounted.current) return; // Prevent Zombie Speech

        // Filter out annoyance errors (Backend Fallbacks)
        if (text.toLowerCase().includes("unable to process voice") || text.includes("send text ai consultation")) {
            // Silently fail or just log
            console.log("Silenced Error Speech:", text);
            if (onDone) onDone();
            return;
        }

        // Strip command tags if any leak through (though we handle them in logic)
        const cleanText = text.replace(/\[COMMAND:.*?\]/g, "").trim();

        if (!cleanText) {
            if (onDone) onDone();
            return;
        }

        const phoneticText = cleanText
            .replace(/Dr\./g, "Doctor")
            .replace(/CuraVox/g, "Kyu-ra-vox");

        Speech.speak(phoneticText, {
            pitch: 1.0,
            rate: 0.9,
            onDone: onDone,
            onStopped: onDone, // Handle interruption
            onError: onDone
        });
    };

    // ---------------- LIFECYCLE ----------------
    useEffect(() => {
        isMounted.current = true;
        setupAudio();
        // Initial Greeting
        const greeting = "Hello! I am Dr. CuraVox. I am listening.";
        setIsSpeakingToUser(true);
        speakText(greeting, () => {
            if (isMounted.current) {
                setIsSpeakingToUser(false);
                startListeningLoop();
            }
        });

        return () => {
            isMounted.current = false;
            stopAll();
        };
    }, []);

    // Pulse Animation Logic
    useEffect(() => {
        const anim = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true })
            ])
        );
        if (isListening || isSpeakingToUser) anim.start();
        else anim.stop();
        return () => anim.stop();
    }, [isListening, isSpeakingToUser]);


    // ---------------- AUDIO MANAGEMENT ----------------
    async function setupAudio() {
        await Audio.requestPermissionsAsync();
        // Mode will be set dynamically in loop
    }

    async function stopAll() {
        Speech.stop();
        try {
            if (recordingRef.current) {
                recordingRef.current.setOnRecordingStatusUpdate(null);
                await recordingRef.current.stopAndUnloadAsync();
            }
            await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
        } catch (e) { }
    }

    // ---------------- RECORDING LOOP ----------------
    async function startListeningLoop() {
        try {
            // Reset State
            isStopping.current = false;
            hasSpoken.current = false;
            startTime.current = Date.now();
            if (silenceTimer.current) clearTimeout(silenceTimer.current);

            // ENABLE RECORNIG MODE
            await Audio.setAudioModeAsync({
                allowsRecordingIOS: true,
                playsInSilentModeIOS: true,
                shouldDuckAndroid: true,
                playThroughEarpieceAndroid: false
            });

            const newRecording = new Audio.Recording();
            await newRecording.prepareToRecordAsync({
                ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
                isMeteringEnabled: true
            });

            newRecording.setOnRecordingStatusUpdate(onAudioStatusUpdate);
            await newRecording.startAsync();

            recordingRef.current = newRecording; // SYNC REF
            setRecording(newRecording);          // SYNC STATE (For UI)
            setIsListening(true);
            setStatus("Listening...");

        } catch (err) {
            console.log("Start Record Error:", err);
            setStatus("Tap to Resume");
        }
    }

    const onAudioStatusUpdate = (status: Audio.RecordingStatus) => {
        if (isStopping.current || !status.isRecording || !status.metering) return;

        const level = status.metering;
        const now = Date.now();
        const duration = now - startTime.current;

        // FORCE SEND after 10 seconds
        if (duration > 10000) {
            console.log("Max duration reached. Forcing stop.");
            stopAndUpload();
            return;
        }

        // 1. Detect Voice
        if (level > METERING_THRESHOLD) {
            lastVoiceTime.current = now;
            if (!hasSpoken.current) {
                console.log("Voice Detected!");
                hasSpoken.current = true;
                setStatus("Hearing you...");
            }
            if (silenceTimer.current) {
                clearTimeout(silenceTimer.current);
                silenceTimer.current = null;
            }
        }

        // 2. Detect Silence
        if (hasSpoken.current) {
            const timeSinceVoice = now - lastVoiceTime.current;
            if (timeSinceVoice > SILENCE_DURATION && !silenceTimer.current) {
                console.log("Silence Detected. Stopping...");
                silenceTimer.current = setTimeout(() => {
                    stopAndUpload();
                }, 100);
            }
        }
    };

    async function stopAndUpload() {
        if (isStopping.current || !recordingRef.current) return; // CHECK REF
        isStopping.current = true; // LOCK STATUS

        console.log("Stopping and Uploading...");
        setIsListening(false);
        setStatus("Processing...");

        try {
            const activeRecording = recordingRef.current;
            activeRecording.setOnRecordingStatusUpdate(null); // HARD KILL
            recordingRef.current = null;
            setRecording(null);

            if (silenceTimer.current) clearTimeout(silenceTimer.current);

            await activeRecording.stopAndUnloadAsync();
            const uri = activeRecording.getURI();

            // SWITCH TO SPEAKER MODE (Crucial for Android TTS audibility)
            await Audio.setAudioModeAsync({ allowsRecordingIOS: false });

            if (uri) {
                const duration = Date.now() - startTime.current;
                if (duration < MIN_RECORD_DURATION) {
                    console.log("Too short.");
                    setTimeout(() => startListeningLoop(), 500);
                    return;
                }
                await processAudioParams(uri);
            }
        } catch (e) {
            console.log("Stop Error:", e);
            setStatus("System Maintenance");
            speakText("Our backend team is currently resolving some technical issues. Returning to home menu.", () => {
                router.back();
            });
        }
    }

    // ---------------- PROCESS & RESPONSE ----------------
    async function processAudioParams(uri: string) {
        try {
            const response = await authService.chatWithAudio(uri);

            if (response.success && response.reply) {
                const reply = response.reply.trim();

                // COMMANDS
                if (reply.includes("[COMMAND:STOP]")) {
                    setStatus("Paused");
                    speakText("Consultation paused.", () => { });
                    return;
                }
                if (reply.includes("[COMMAND:HOME]")) {
                    setStatus("Exiting...");
                    speakText("Goodbye.", () => router.back());
                    return;
                }

                // REPLY
                setStatus("Dr. CuraVox Speaking...");
                setIsSpeakingToUser(true);
                speakText(reply, () => {
                    setIsSpeakingToUser(false);
                    setTimeout(startListeningLoop, 500);
                });

            } else {
                setStatus("Unavailable");
                speakText("I am currently unavailable. Returning to home.", () => router.back());
            }
        } catch (error: any) {
            console.log("API Error:", error);

            // 404 HANDLING
            if (error.response && error.response.status === 404) {
                setStatus("Update Required");
                speakText("My brain has been updated. Please restart the backend server. Returning home.", () => {
                    router.back();
                });
                return;
            }

            // GENERIC ERROR
            setStatus("System Maintenance");
            speakText("Our backend team is currently resolving some technical issues. Returning to home menu.", () => {
                router.back();
            });
        }
    }

    // ---------------- UI ----------------
    return (
        <View style={styles.container}>
            <LinearGradient colors={['#0f172a', '#1e293b']} style={styles.background}>

                {/* Header */}
                <View style={styles.header}>
                    <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                        <Ionicons name="close" size={24} color="#fff" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>AI Consultation</Text>
                    <View style={{ width: 24 }} />
                </View>

                {/* MAIN CONTENT */}
                <View style={styles.voiceContainer}>

                    {/* Doctor Avatar - TAP TO SEND */}
                    <TouchableOpacity onPress={stopAndUpload} activeOpacity={0.7} style={styles.avatarLargeWrapper}>
                        <Animated.View style={[
                            styles.avatarGlowLarge,
                            { transform: [{ scale: pulseAnim }], opacity: isListening ? 1 : 0.5 },
                            isSpeakingToUser && { borderColor: '#4ade80', backgroundColor: 'rgba(74, 222, 128, 0.2)' } // Green when AI speaks
                        ]} />
                        <View style={styles.avatarImageLarge}>
                            <Text style={{ fontSize: 80 }}>👨‍⚕️</Text>
                        </View>
                    </TouchableOpacity>

                    <Text style={styles.docNameLarge}>Dr. CuraVox</Text>

                    {/* Status Text */}
                    <Text style={[styles.docStatusLarge, status === "Connection Error" ? styles.statusError : styles.statusActive]}>
                        {status}
                    </Text>

                    {/* Hints */}
                    <Text style={styles.hintText}>
                        I am listening. Tap avatar to send immediately.
                    </Text>

                    <View style={{ marginTop: 20, flexDirection: 'row', gap: 15 }}>
                        <View style={styles.commandBadge}><Text style={styles.commandText}>"Stop"</Text></View>
                        <View style={styles.commandBadge}><Text style={styles.commandText}>"Go Home"</Text></View>
                    </View>

                </View>

                {/* Manual Restart if stuck */}
                {status === "Paused" || status.includes("Error") || status.includes("Connection") ? (
                    <TouchableOpacity style={styles.retryBtn} onPress={startListeningLoop}>
                        <Text style={{ color: '#fff' }}>Resume Listening</Text>
                    </TouchableOpacity>
                ) : null}

            </LinearGradient>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    background: { flex: 1, padding: 20 },
    header: { marginTop: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
    headerTitle: { color: '#fff', fontSize: 16, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 },

    voiceContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },

    avatarLargeWrapper: { width: 200, height: 200, justifyContent: 'center', alignItems: 'center', marginBottom: 30 },
    avatarGlowLarge: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(99, 102, 241, 0.2)', borderWidth: 1, borderColor: 'rgba(99, 102, 241, 0.3)' },
    avatarImageLarge: { width: 160, height: 160, borderRadius: 80, backgroundColor: '#fff', justifyContent: 'center', alignItems: 'center', zIndex: 1 },

    docNameLarge: { color: '#fff', fontSize: 32, fontWeight: 'bold', marginBottom: 10 },
    docStatusLarge: { fontSize: 18, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 2, textAlign: 'center' },
    statusActive: { color: '#4ade80' },
    statusError: { color: '#ef4444' },

    hintText: { color: '#64748b', textAlign: 'center', marginTop: 10 },
    commandBadge: { backgroundColor: 'rgba(255,255,255,0.05)', padding: 8, borderRadius: 8 },
    commandText: { color: '#94a3b8', fontSize: 12 },

    retryBtn: { position: 'absolute', bottom: 50, alignSelf: 'center', backgroundColor: '#667eea', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 25 }
});
