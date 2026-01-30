import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Linking, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { authService } from '../../services/api';
import * as Speech from 'expo-speech';

// Icons mapping to match web "Lucide" style as closely as possible with Ionicons
const getIcon = (name: string, color: string) => {
  const map: any = {
    'scan': 'scan-outline',
    'medkit': 'medkit-outline',
    'time': 'time-outline',
    'mic': 'mic-outline',
    'person': 'person-outline',
    'settings': 'settings-outline'
  };
  return <Ionicons name={map[name] || 'ellipse'} size={28} color={color} />;
}

export default function HomeScreen() {
  const router = useRouter();
  const [userName, setUserName] = useState('Unidentified');
  const [dosesLeft, setDosesLeft] = useState(0);
  const [nextReminder, setNextReminder] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
    Speech.speak("Welcome to your health dashboard. Monitoring Active.");
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [profileRes, remindersRes] = await Promise.all([
        authService.getProfile(),
        authService.getReminders()
      ]);

      if (profileRes.success && profileRes.user.firstName) {
        setUserName(profileRes.user.firstName);
      }

      if (remindersRes.success) {
        const activeCount = remindersRes.reminders.filter((r: any) => r.isActive).length;
        setDosesLeft(activeCount);
        if (remindersRes.reminders.length > 0) {
          setNextReminder(remindersRes.reminders[0]);
        }
      }
    } catch (e) {
      console.log("Dashboard Load Error: ", e);
    } finally {
      setLoading(false);
    }
  };

  const services = [
    { title: "AI Diagnostics", desc: "Advanced medicine analysis", icon: "scan", route: "/(tabs)/scanner", color: "#14b8a6" },
    { title: "Medication Vault", desc: "Your clinical history", icon: "medkit", route: "/(tabs)/history", color: "#6366f1" },
    { title: "Precision Schedule", desc: "Treatment time-lining", icon: "time", route: "/features/reminders", color: "#14b8a6" },
    { title: "Clinical Support", desc: "Live AI consultation", icon: "mic", route: "/features/consultations", color: "#6366f1" },
    { title: "Patient Profile", desc: "Records & medical ID", icon: "person", route: "/(tabs)/profile", color: "#14b8a6" },
    { title: "System Overhaul", desc: "Core interface config", icon: "settings", route: "/features/settings", color: "#6366f1" }
  ];

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#6366f1" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        {/* Hero Section */}
        <View style={styles.heroSection}>
          <LinearGradient colors={['rgba(255,255,255,0.9)', 'rgba(255,255,255,0.5)']} style={styles.heroGlass}>

            {/* Monitor Header */}
            <View style={styles.monitorBadge}>
              <View style={styles.badgeLeft}>
                <View style={styles.pulseDot} />
                <Text style={styles.monitorText}>PATIENT: {userName.toUpperCase()}</Text>
              </View>
            </View>

            <Text style={styles.heroTitle}>
              Monitoring <Text style={{ color: '#76a04e' }}>Active</Text>.
            </Text>

            <Text style={styles.heroDesc}>
              Welcome to your health dashboard. You have <Text style={{ fontWeight: '900', color: '#1e293b', textDecorationLine: 'underline' }}>{dosesLeft} doses</Text> remaining for today.
            </Text>

            <View style={styles.heroActions}>
              <TouchableOpacity onPress={() => router.push('/(tabs)/scanner')} style={styles.btnPrimary}>
                <Ionicons name="scan" size={18} color="#fff" />
                <Text style={styles.btnPrimaryText}>BEGIN DIAGNOSTIC</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/features/consultations')} style={styles.btnSecondary}>
                <Ionicons name="medkit" size={18} color="#1e293b" />
                <Text style={styles.btnSecondaryText}>DR. CURAVOX</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>

        {/* Operational Services Grid */}
        <View style={styles.gridSection}>
          <Text style={styles.sectionHeader}>OPERATIONAL SERVICES</Text>
          <View style={styles.grid}>
            {services.map((s, i) => (
              <TouchableOpacity key={i} style={styles.gridCard} onPress={() => router.push(s.route as any)}>
                <View style={[styles.iconBox, { backgroundColor: s.color + '15' }]}>
                  {getIcon(s.icon, s.color)}
                </View>
                <Text style={styles.cardTitle}>{s.title}</Text>
                <Text style={styles.cardDesc}>{s.desc}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Treatment Timeline & Emergency Card (Kept Card for context, can be removed if user insists) */}
        <View style={styles.bottomSection}>
          <View style={styles.timelineCard}>
            <Text style={[styles.sectionHeader, { marginBottom: 16, marginLeft: 0 }]}>TREATMENT TIMELINE</Text>
            {nextReminder ? (
              <View style={styles.timelineItem}>
                <View style={styles.timelineLine}>
                  <View style={styles.timelineDot} />
                </View>
                <View>
                  <Text style={styles.timeText}>{nextReminder.time}</Text>
                  <Text style={styles.medText}>{nextReminder.medicineName}</Text>
                  <Text style={styles.doseText}>SCHEDULED DOSE</Text>
                </View>
              </View>
            ) : (
              <Text style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: 12 }}>All clear for this cycle.</Text>
            )}
          </View>

          {/* Emergency Card is redundant if we have FAB, but provides textual context. Keeping for now. */}
          <View style={styles.emergencyCard}>
            <View style={styles.emergencyHeader}>
              <View style={styles.emergencyIcon}>
                <Ionicons name="warning" size={24} color="#e11d48" />
              </View>
              <Text style={styles.emergencyTitle}>EMERGENCY</Text>
            </View>
            <Text style={styles.emergencyText}>Initiate immediate contact with clinical emergency services.</Text>
          </View>
        </View>
      </ScrollView>

      {/* Floating Emergency Button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => Linking.openURL('tel:108')}
      >
        <LinearGradient
          colors={['#ef4444', '#b91c1c']}
          style={styles.fabGradient}
        >
          <Ionicons name="call" size={32} color="#fff" />
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },

  heroSection: { padding: 20, paddingTop: 30 },
  heroGlass: {
    padding: 24, borderRadius: 30, borderWidth: 1, borderColor: '#fff',
    backgroundColor: '#fff',
    shadowColor: '#64748b', shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 5
  },

  monitorBadge: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, justifyContent: 'space-between' },
  badgeLeft: { flexDirection: 'row', alignItems: 'center' },
  pulseDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#76a04e', marginRight: 8 },
  monitorText: { fontSize: 10, fontWeight: '900', color: '#76a04e', letterSpacing: 2 },

  micBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  micText: { fontSize: 8, fontWeight: '800', color: '#64748b', marginLeft: 4, letterSpacing: 1 },

  heroTitle: { fontSize: 32, fontWeight: '900', color: '#0f172a', letterSpacing: -1, lineHeight: 40 },
  heroDesc: { fontSize: 14, color: '#64748b', marginTop: 12, lineHeight: 22, fontWeight: '500' },
  heroActions: { flexDirection: 'row', gap: 12, marginTop: 24, flexWrap: 'wrap' },

  btnPrimary: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1a365d', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 16, shadowColor: '#1a365d', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  btnPrimaryText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  btnSecondary: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 16, borderWidth: 1, borderColor: '#e2e8f0' },
  btnSecondaryText: { color: '#1e293b', fontSize: 10, fontWeight: '900', letterSpacing: 2 },

  gridSection: { padding: 20 },
  sectionHeader: { fontSize: 10, fontWeight: '900', color: '#94a3b8', letterSpacing: 3, marginBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  gridCard: {
    width: '48%', backgroundColor: '#fff', padding: 20, borderRadius: 24,
    borderWidth: 1, borderColor: '#f1f5f9', alignItems: 'center',
    shadowColor: '#64748b', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2
  },
  iconBox: { width: 56, height: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  cardTitle: { fontSize: 14, fontWeight: '900', color: '#0f172a', textAlign: 'center', marginBottom: 4 },
  cardDesc: { fontSize: 10, color: '#94a3b8', textAlign: 'center', fontWeight: '600', letterSpacing: 0.5 },

  bottomSection: { padding: 20, gap: 20 },
  timelineCard: {
    backgroundColor: '#fff', padding: 24, borderRadius: 30, borderWidth: 1, borderColor: '#f1f5f9',
    shadowColor: '#64748b', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2
  },
  timelineItem: { flexDirection: 'row', gap: 16 },
  timelineLine: { alignItems: 'center' },
  timelineDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff', borderWidth: 3, borderColor: '#76a04e' },
  timeText: { fontSize: 10, fontWeight: '900', color: '#76a04e', letterSpacing: 1 },
  medText: { fontSize: 18, fontWeight: '900', color: '#0f172a' },
  doseText: { fontSize: 10, fontWeight: '700', color: '#94a3b8', letterSpacing: 1, marginTop: 4 },

  emergencyCard: {
    backgroundColor: '#e11d48', padding: 20, borderRadius: 30, opacity: 0.8
  },
  emergencyHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  emergencyIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  emergencyTitle: { fontSize: 16, fontWeight: '900', color: '#fff', letterSpacing: -0.5 },
  emergencyText: { color: '#fecdd3', fontWeight: '500', fontSize: 12 },

  fab: {
    position: 'absolute',
    bottom: 30,
    right: 20,
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8
  },
  fabGradient: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center'
  }

});
