
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Image, Animated } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authService } from '../../services/api';
import * as Speech from 'expo-speech';
import { LinearGradient } from 'expo-linear-gradient';

export default function ProfileScreen() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [activeTab, setActiveTab] = useState<'personal' | 'emergency' | 'medical'>('personal');

  // Personal Info State
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('');

  // Medical Data State
  const [medicalConditions, setMedicalConditions] = useState('');
  const [medications, setMedications] = useState('');
  const [allergies, setAllergies] = useState('');
  const [bloodType, setBloodType] = useState('');

  // Emergency Contact State
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const response = await authService.getProfile();
      if (response.success) {
        setUser(response.user);
        // Map fields
        setPhone(response.user.phone || '');
        setAddress(response.user.address || '');
        setDob(response.user.dateOfBirth || '');
        setGender(response.user.gender || '');
        setBloodType(response.user.bloodType || '');

        setMedicalConditions(response.user.medicalConditions?.join(', ') || '');
        setMedications(response.user.medications?.join(', ') || '');
        setAllergies(response.user.allergies?.join(', ') || '');

        setEmergencyName(response.user.emergencyContactName || '');
        setEmergencyPhone(response.user.emergencyContactPhone || '');
      }
    } catch (error) {
      console.error('Failed to load profile:', error);
    }
  };

  const handleSave = async () => {
    try {
      const profileData = {
        phone,
        address,
        dateOfBirth: dob,
        gender,
        bloodType,
        medicalConditions: medicalConditions.split(',').map(s => s.trim()).filter(Boolean),
        medications: medications.split(',').map(s => s.trim()).filter(Boolean),
        allergies: allergies.split(',').map(s => s.trim()).filter(Boolean),
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone
      };

      const response = await authService.updateProfile(profileData);
      if (response.success) {
        setUser(response.user);
        setEditing(false);
        Speech.speak('Profile updated successfully');
        Alert.alert('Success', 'Profile updated successfully');
      }
    } catch {
      Alert.alert('Error', 'Failed to update profile');
    }
  };

  const handleLogout = async () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            await AsyncStorage.removeItem('authToken');
            await AsyncStorage.removeItem('user');
            Speech.speak('Logged out successfully');
            router.replace('/');
          },
        },
      ]
    );
  };

  const renderTabButton = (id: 'personal' | 'emergency' | 'medical', icon: keyof typeof Ionicons.glyphMap, label: string) => (
    <TouchableOpacity
      style={[styles.tabButton, activeTab === id && styles.activeTabButton]}
      onPress={() => setActiveTab(id)}
    >
      <Ionicons name={icon} size={20} color={activeTab === id ? '#fff' : '#64748b'} />
      <Text style={[styles.tabLabel, activeTab === id && styles.activeTabLabel]}>{label}</Text>
    </TouchableOpacity>
  );

  if (!user) {
    return (
      <View style={styles.loadingContainer}>
        <Text>Loading Personal Node...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <LinearGradient colors={['#F8FAFC', '#F1F5F9']} style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>Personal Node</Text>
          <TouchableOpacity
            onPress={() => {
              if (editing) handleSave();
              else setEditing(true);
            }}
            style={[styles.editButton, editing ? styles.saveButton : styles.editButtonDefault]}
          >
            <Ionicons name={editing ? "checkmark" : "pencil"} size={16} color="#fff" />
            <Text style={styles.editButtonText}>{editing ? 'Save Changes' : 'Edit'}</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.headerSubtitle}>My Profile & Medical Identity</Text>

        {/* Tabs */}
        <View style={styles.tabContainer}>
          {renderTabButton('personal', 'person', 'Personal')}
          {renderTabButton('emergency', 'alert-circle', 'Emergency')}
          {renderTabButton('medical', 'medkit', 'Medical')}
        </View>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>

        {/* PERSONAL INFO TAB */}
        {activeTab === 'personal' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="person-circle-outline" size={24} color="#6366f1" />
              <Text style={styles.cardTitle}>Personal Information</Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Full Name</Text>
              <Text style={styles.value}>{user.firstName} {user.lastName}</Text>
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email Address</Text>
              <Text style={styles.value}>{user.email}</Text>
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Phone Number</Text>
              {editing ? (
                <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="+1 234 567 890" keyboardType="phone-pad" />
              ) : (
                <Text style={styles.value}>{phone || 'Not provided'}</Text>
              )}
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Date of Birth</Text>
              {editing ? (
                <TextInput style={styles.input} value={dob} onChangeText={setDob} placeholder="YYYY-MM-DD" />
              ) : (
                <Text style={styles.value}>{dob || 'Not provided'}</Text>
              )}
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Gender</Text>
              {editing ? (
                <TextInput style={styles.input} value={gender} onChangeText={setGender} placeholder="Male / Female" />
              ) : (
                <Text style={styles.value}>{gender || 'Not provided'}</Text>
              )}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Address</Text>
              {editing ? (
                <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="123 Main St, City" multiline />
              ) : (
                <Text style={styles.value}>{address || 'Not provided'}</Text>
              )}
            </View>
          </View>
        )}

        {/* EMERGENCY CONTACT TAB */}
        {activeTab === 'emergency' && (
          <View style={[styles.card, { borderLeftWidth: 4, borderLeftColor: '#ef4444' }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="warning-outline" size={24} color="#ef4444" />
              <Text style={[styles.cardTitle, { color: '#ef4444' }]}>Emergency Contacts</Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Primary Contact Name</Text>
              {editing ? (
                <TextInput style={styles.input} value={emergencyName} onChangeText={setEmergencyName} placeholder="Name" />
              ) : (
                <Text style={styles.value}>{emergencyName || 'Not configured'}</Text>
              )}
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Contact Phone</Text>
              {editing ? (
                <TextInput style={styles.input} value={emergencyPhone} onChangeText={setEmergencyPhone} placeholder="Phone" keyboardType="phone-pad" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={styles.value}>{emergencyPhone || 'Not configured'}</Text>
                  {emergencyPhone && (
                    <TouchableOpacity style={styles.callButton} onPress={() => Speech.speak(`Calling ${emergencyName}`)}>
                      <Ionicons name="call" size={16} color="#fff" />
                      <Text style={styles.callText}>Call</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </View>
        )}

        {/* MEDICAL INFO TAB */}
        {activeTab === 'medical' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="medkit-outline" size={24} color="#10b981" />
              <Text style={[styles.cardTitle, { color: '#10b981' }]}>Medical Info</Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Blood Type</Text>
              {editing ? (
                <TextInput style={styles.input} value={bloodType} onChangeText={setBloodType} placeholder="O+" />
              ) : (
                <Text style={styles.value}>{bloodType || 'Not set'}</Text>
              )}
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Medical Conditions</Text>
              {editing ? (
                <TextInput style={[styles.input, { height: 60 }]} value={medicalConditions} onChangeText={setMedicalConditions} multiline placeholder="List conditions..." />
              ) : (
                <Text style={styles.value}>{medicalConditions || 'None listed'}</Text>
              )}
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Medications</Text>
              {editing ? (
                <TextInput style={[styles.input, { height: 60 }]} value={medications} onChangeText={setMedications} multiline placeholder="List medications..." />
              ) : (
                <Text style={styles.value}>{medications || 'None listed'}</Text>
              )}
            </View>
            <View style={styles.divider} />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Allergies</Text>
              {editing ? (
                <TextInput style={[styles.input, { height: 60 }]} value={allergies} onChangeText={setAllergies} multiline placeholder="List allergies..." />
              ) : (
                <Text style={[styles.value, { color: '#ef4444' }]}>{allergies || 'None listed'}</Text>
              )}
            </View>
          </View>
        )}

        {/* FOOTER SECTIONS */}
        <View style={styles.footerRow}>
          <View style={[styles.footerCard, { backgroundColor: '#eff6ff' }]}>
            <Ionicons name="clipboard-outline" size={24} color="#3b82f6" />
            <Text style={styles.footerTitle}>Profile Summary</Text>
            <Text style={styles.footerText}>
              Manage your personal information securely. Keep emergency contacts up to date.
            </Text>
          </View>

          <View style={[styles.footerCard, { backgroundColor: '#f0fdf4' }]}>
            <Ionicons name="accessibility-outline" size={24} color="#22c55e" />
            <Text style={styles.footerTitle}>Accessibility</Text>
            <Text style={styles.footerText}>
              High contrast text & backgrounds. Large, readable font sizes.
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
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
  headerTitle: { fontSize: 28, fontWeight: '800', color: '#1e293b' },
  editButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20
  },
  editButtonDefault: { backgroundColor: '#6366f1' }, // Primary Blue
  saveButton: { backgroundColor: '#22c55e' }, // Success Green
  editButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  headerSubtitle: { fontSize: 15, color: '#64748b', marginTop: 4, marginBottom: 20 },

  tabContainer: { flexDirection: 'row', gap: 12 },
  tabButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 12, backgroundColor: '#f1f5f9'
  },
  activeTabButton: { backgroundColor: '#6366f1' },
  tabLabel: { fontSize: 13, fontWeight: '600', color: '#64748b' },
  activeTabLabel: { color: '#fff' },

  content: { padding: 20 },

  card: { backgroundColor: '#fff', borderRadius: 24, padding: 24, marginBottom: 20, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 2 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 24 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: '#1e293b' },

  fieldGroup: { gap: 8 },
  label: { fontSize: 12, fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 },
  value: { fontSize: 16, fontWeight: '500', color: '#334155', lineHeight: 24 },
  input: { fontSize: 16, color: '#334155', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 12, backgroundColor: '#f8fafc' },

  divider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 16 },

  callButton: { backgroundColor: '#ef4444', flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, gap: 6 },
  callText: { color: '#fff', fontWeight: '700', fontSize: 12 },

  footerRow: { flexDirection: 'row', gap: 12, marginBottom: 20 },
  footerCard: { flex: 1, padding: 16, borderRadius: 16, gap: 8 },
  footerTitle: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  footerText: { fontSize: 12, color: '#64748b', lineHeight: 18 },

  logoutButton: { backgroundColor: '#fee2e2', padding: 16, borderRadius: 16, alignItems: 'center', marginBottom: 20 },
  logoutText: { color: '#ef4444', fontWeight: '700', fontSize: 15 }
});
