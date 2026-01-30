import { View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { aiService } from '../../services/api';
import { LinearGradient } from 'expo-linear-gradient';

export default function InteractionsScreen() {
    const [medicines, setMedicines] = useState<string[]>(['', '']);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any>(null);

    const addMedicine = () => {
        if (medicines.length < 5) {
            setMedicines([...medicines, '']);
        } else {
            Alert.alert('Limit Reached', 'You can check up to 5 medicines at once.');
        }
    };

    const removeMedicine = (index: number) => {
        if (medicines.length > 2) {
            const newMedicines = [...medicines];
            newMedicines.splice(index, 1);
            setMedicines(newMedicines);
        }
    };

    const updateMedicine = (text: string, index: number) => {
        const newMedicines = [...medicines];
        newMedicines[index] = text;
        setMedicines(newMedicines);
    };

    const checkInteractions = async () => {
        const filteredMedicines = medicines.filter(m => m.trim() !== '');
        if (filteredMedicines.length < 2) {
            Alert.alert('Error', 'Please enter at least two medicines to check.');
            return;
        }

        setLoading(true);
        setResult(null);
        Speech.speak('Checking for drug interactions. Please wait.');

        try {
            const response = await aiService.checkInteractions(filteredMedicines);
            if (response.success) {
                setResult(response);
                const speechText = response.hasInteraction
                    ? `Warning: ${response.severity} severity interaction found. ${response.recommendation}`
                    : 'No significant interactions found between these medicines.';
                Speech.speak(speechText);
            } else {
                throw new Error(response.error || 'Failed to check interactions');
            }
        } catch (error: any) {
            Alert.alert('Error', error.message || 'Failed to connect to AI service');
        } finally {
            setLoading(false);
        }
    };

    return (
        <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
            <View style={styles.introSection}>
                <Ionicons name="shield-checkmark" size={48} color="#667eea" style={{ alignSelf: 'center', marginBottom: 16 }} />
                <Text style={styles.title}>Interaction Checker</Text>
                <Text style={styles.subtitle}>Ensure your medications are safe to take together by screening for potential conflicts.</Text>
            </View>

            <View style={styles.formCard}>
                <View style={styles.cardHeader}>
                    <Text style={styles.sectionTitle}>Medication List</Text>
                    <Text style={styles.sectionSubtitle}>Add brands or generics</Text>
                </View>

                {medicines.map((medicine, index) => (
                    <View key={index} style={styles.inputRow}>
                        <View style={styles.inputContainer}>
                            <Ionicons name="medkit-outline" size={20} color="#a0aec0" style={styles.inputIcon} />
                            <TextInput
                                style={styles.input}
                                placeholder={`Medicine name ${index + 1}`}
                                value={medicine}
                                onChangeText={(text) => updateMedicine(text, index)}
                                placeholderTextColor="#cbd5e0"
                            />
                        </View>
                        {medicines.length > 2 && (
                            <TouchableOpacity onPress={() => removeMedicine(index)} style={styles.removeButton}>
                                <Ionicons name="close-circle" size={24} color="#e53e3e" />
                            </TouchableOpacity>
                        )}
                    </View>
                ))}

                <TouchableOpacity style={styles.addButton} onPress={addMedicine}>
                    <Ionicons name="add" size={20} color="#667eea" />
                    <Text style={styles.addButtonText}>Add Another Medication</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.checkButtonWrapper}
                    onPress={checkInteractions}
                    disabled={loading}
                >
                    <LinearGradient
                        colors={loading ? ['#cbd5e0', '#cbd5e0'] : ['#667eea', '#764ba2']}
                        style={styles.checkButton}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                    >
                        {loading ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <>
                                <Text style={styles.checkButtonText}>Analyze Interactions</Text>
                                <Ionicons name="arrow-forward" size={20} color="#fff" />
                            </>
                        )}
                    </LinearGradient>
                </TouchableOpacity>
            </View>

            {result && (
                <View style={[
                    styles.resultCard,
                    result.hasInteraction ? styles.warningBorder : styles.successBorder
                ]}>
                    <View style={[
                        styles.resultHeader,
                        result.hasInteraction ? styles.warningBg : styles.successBg
                    ]}>
                        <Ionicons
                            name={result.hasInteraction ? "warning" : "checkmark-circle"}
                            size={28}
                            color="#fff"
                        />
                        <Text style={styles.resultTitle}>
                            {result.hasInteraction ? "Potential Risk Detected" : "Low Risk Profile"}
                        </Text>
                    </View>

                    <View style={styles.resultContent}>
                        <Text style={[
                            styles.severityBadge,
                            { color: result.hasInteraction ? "#e53e3e" : "#38a169" }
                        ]}>
                            {result.hasInteraction ? `${result.severity} SEVERITY` : "SAFE COMBINATION"}
                        </Text>

                        <Text style={styles.resultDescription}>{result.description}</Text>

                        {result.recommendation && (
                            <View style={styles.recommendationBox}>
                                <Text style={styles.recTitle}>Clinical Recommendation</Text>
                                <Text style={styles.recText}>{result.recommendation}</Text>
                            </View>
                        )}

                        {result.details && result.details.length > 0 && (
                            <View style={styles.detailsBox}>
                                {result.details.map((detail: string, idx: number) => (
                                    <View key={idx} style={styles.detailRow}>
                                        <Ionicons name="ellipse" size={8} color="#718096" style={{ marginTop: 6 }} />
                                        <Text style={styles.detailText}>{detail}</Text>
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                </View>
            )}

            <View style={styles.disclaimerBox}>
                <Ionicons name="information-circle-outline" size={20} color="#718096" />
                <Text style={styles.disclaimerText}>
                    AI-generated advice only. Always consult a certified pharmacist or physician before changing your medication regimen.
                </Text>
            </View>
            <View style={{ height: 40 }} />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f8fafc',
    },
    introSection: {
        padding: 32,
        alignItems: 'center',
    },
    title: {
        fontSize: 24,
        fontWeight: '800',
        color: '#2d3748',
        marginBottom: 8,
    },
    subtitle: {
        fontSize: 14,
        color: '#718096',
        textAlign: 'center',
        lineHeight: 22,
    },
    formCard: {
        backgroundColor: '#fff',
        marginHorizontal: 16,
        padding: 24,
        borderRadius: 24,
        elevation: 4,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
    },
    cardHeader: {
        marginBottom: 20,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: '#2d3748',
    },
    sectionSubtitle: {
        fontSize: 13,
        color: '#a0aec0',
        marginTop: 2,
    },
    inputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 16,
    },
    inputContainer: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f7fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        paddingHorizontal: 16,
        height: 56,
    },
    inputIcon: {
        marginRight: 12,
    },
    input: {
        flex: 1,
        fontSize: 16,
        color: '#2d3748',
    },
    removeButton: {
        marginLeft: 12,
        padding: 4,
    },
    addButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        marginBottom: 24,
        gap: 8,
    },
    addButtonText: {
        color: '#667eea',
        fontWeight: '600',
        fontSize: 15,
    },
    checkButtonWrapper: {
        borderRadius: 16,
        overflow: 'hidden',
    },
    checkButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 18,
        gap: 12,
    },
    checkButtonText: {
        color: '#fff',
        fontSize: 17,
        fontWeight: '700',
        letterSpacing: 0.5,
    },
    resultCard: {
        marginTop: 32,
        marginHorizontal: 16,
        backgroundColor: '#fff',
        borderRadius: 20,
        overflow: 'hidden',
        borderWidth: 1,
        marginBottom: 16,
        elevation: 6,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.1,
        shadowRadius: 16,
    },
    warningBorder: {
        borderColor: '#fed7d7',
    },
    successBorder: {
        borderColor: '#c6f6d5',
    },
    resultHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        gap: 12,
    },
    warningBg: {
        backgroundColor: '#e53e3e',
    },
    successBg: {
        backgroundColor: '#38a169',
    },
    resultTitle: {
        color: '#fff',
        fontSize: 18,
        fontWeight: '700',
    },
    resultContent: {
        padding: 24,
    },
    severityBadge: {
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 1,
        marginBottom: 12,
        textTransform: 'uppercase',
    },
    resultDescription: {
        fontSize: 16,
        color: '#2d3748',
        lineHeight: 26,
        marginBottom: 24,
    },
    recommendationBox: {
        backgroundColor: '#f7fafc',
        padding: 16,
        borderRadius: 12,
        borderLeftWidth: 4,
        borderLeftColor: '#667eea',
        marginBottom: 16,
    },
    recTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#4a5568',
        marginBottom: 6,
    },
    recText: {
        fontSize: 15,
        color: '#2d3748',
        lineHeight: 22,
    },
    detailsBox: {
        marginTop: 8,
    },
    detailRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 8,
    },
    detailText: {
        flex: 1,
        fontSize: 14,
        color: '#718096',
        lineHeight: 20,
    },
    disclaimerBox: {
        flexDirection: 'row',
        padding: 24,
        gap: 12,
        alignItems: 'center',
    },
    disclaimerText: {
        flex: 1,
        fontSize: 12,
        color: '#a0aec0',
        lineHeight: 18,
    },
});
