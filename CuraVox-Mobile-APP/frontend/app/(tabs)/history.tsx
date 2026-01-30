import { View, Text, StyleSheet, FlatList, Image, TouchableOpacity, RefreshControl, ActivityIndicator, TextInput, Modal, ScrollView, Alert, Platform } from 'react-native';
import { useState, useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { scanService } from '../../services/api';
import * as Speech from 'expo-speech';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';

export default function VaultScreen() {
  const router = useRouter();
  const [scans, setScans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'expired'>('all');

  // Manual Entry Form State
  const [modalVisible, setModalVisible] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formData, setFormData] = useState({
    imageUri: null as string | null,
    name: '',
    category: '',
    dosage: '',
    frequency: '',
    expiry: '',
    manufacturer: '',
    usage: ''
  });

  // Selection & Details State
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedScan, setSelectedScan] = useState<any>(null);

  useEffect(() => {
    loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      const response = await scanService.getHistory();
      if (response.success) {
        setScans(response.scans);
      }
    } catch (error) {
      console.error('Failed to load vault:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadHistory();
  };

  // --- ACTIONS ---
  const toggleSelection = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    Alert.alert(
      "Delete Items?",
      `Are you sure you want to delete ${selectedIds.length} medicines?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete", style: 'destructive', onPress: async () => {
            try {
              await scanService.deleteScans(selectedIds);
              setScans(prev => prev.filter(s => !selectedIds.includes(s.id)));
              setIsSelectMode(false);
              setSelectedIds([]);
            } catch (e) {
              Alert.alert("Error", "Failed to delete.");
            }
          }
        }
      ]
    );
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
      base64: false,
    });

    if (!result.canceled) {
      setFormData(prev => ({ ...prev, imageUri: result.assets[0].uri }));
    }
  };

  const handleSave = async () => {
    if (!formData.name) {
      Alert.alert('Required', 'Please enter medicine name');
      return;
    }

    setUploading(true);
    try {
      const data = new FormData();
      data.append('medicineName', formData.name);
      if (formData.category) data.append('category', formData.category);
      if (formData.dosage) data.append('strength', formData.dosage); // Map to strength
      if (formData.frequency) data.append('frequency', formData.frequency);
      if (formData.expiry) data.append('expiry', formData.expiry);
      if (formData.manufacturer) data.append('manufacturer', formData.manufacturer);
      if (formData.usage) data.append('usage', formData.usage);

      if (formData.imageUri) {
        const uri = formData.imageUri;
        const fileType = uri.split('.').pop();
        // @ts-ignore
        data.append('image', {
          uri,
          name: `manual_${Date.now()}.${fileType}`,
          type: `image/${fileType}`
        });
      }

      const response = await scanService.uploadManualMedicine(data);
      if (response.success) {
        Alert.alert('Success', 'Medicine Added to Vault');
        setModalVisible(false);
        setFormData({ imageUri: null, name: '', category: '', dosage: '', frequency: '', expiry: '', manufacturer: '', usage: '' });
        loadHistory(); // Refresh list
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to save medicine');
      console.log(error);
    } finally {
      setUploading(false);
    }
  };

  // --- DERIVED DATA ---
  const vaultScans = scans.filter(s => s.analysis?.isManual === true);

  const filteredScans = vaultScans.filter(scan => {
    const name = scan.analysis?.medicineName?.toLowerCase() || '';
    const matchesSearch = name.includes(searchQuery.toLowerCase());

    // Mock Expired Logic
    const isExpired = false;

    if (filter === 'expired') return matchesSearch && isExpired;
    if (filter === 'active') return matchesSearch && !isExpired;
    return matchesSearch;
  });

  const stats = {
    total: vaultScans.length,
    active: vaultScans.length,
    expired: 0
  };

  const renderScanItem = ({ item }: { item: any }) => {
    const analysis = item.analysis;
    const hasError = analysis?.error;
    const isSelected = selectedIds.includes(item.id);

    return (
      <TouchableOpacity
        style={[styles.card, isSelected && { borderColor: '#667eea', borderWidth: 1 }]}
        onPress={() => isSelectMode ? toggleSelection(item.id) : setSelectedScan(item)}
        activeOpacity={0.7}
        onLongPress={() => {
          if (!isSelectMode) {
            setIsSelectMode(true);
            toggleSelection(item.id);
          }
        }}
      >
        {isSelectMode && (
          <View style={{ justifyContent: 'center', paddingRight: 10 }}>
            <Ionicons name={isSelected ? "checkbox" : "square-outline"} size={24} color={isSelected ? "#667eea" : "#cbd5e1"} />
          </View>
        )}

        <Image
          source={item.imageBase64 ? { uri: `data:image/jpeg;base64,${item.imageBase64}` } : require('../../assets/icon.png')}
          style={styles.cardImage}
        />
        <View style={styles.cardContent}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {hasError ? "Scan Failed" : (analysis?.medicineName || 'Unknown Medicine')}
            </Text>
            {/* Status Badge */}
            <View style={[styles.statusBadge, { backgroundColor: hasError ? '#fee2e2' : '#dcfce7' }]}>
              <Text style={[styles.statusText, { color: hasError ? '#ef4444' : '#16a34a' }]}>
                {hasError ? 'Error' : 'Active'}
              </Text>
            </View>
          </View>
          <Text style={styles.cardSubtitle}>{analysis?.strength || ''} {analysis?.category ? `• ${analysis?.category}` : ''}</Text>
          <Text style={styles.cardDesc} numberOfLines={2}>
            {analysis?.uses?.join(', ') || analysis?.description || 'No details available.'}
          </Text>
          <View style={styles.cardFooter}>
            <Ionicons name="time-outline" size={12} color="#94a3b8" />
            <Text style={styles.dateText}>{new Date(item.createdAt).toLocaleDateString()}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Medicine Vault</Text>
          <Text style={styles.headerSubtitle}>Easily manage your medications and track interactions.</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {/* Select/Cancel Toggle */}
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: isSelectMode ? '#ef4444' : '#f1f5f9' }]}
            onPress={() => {
              if (isSelectMode) {
                setIsSelectMode(false);
                setSelectedIds([]);
              } else {
                setIsSelectMode(true);
              }
            }}
          >
            <Ionicons name={isSelectMode ? "close" : "list"} size={20} color={isSelectMode ? "#fff" : "#64748b"} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
            <Ionicons name="add" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* NAV LINKS */}
      <View style={styles.navRow}>
        <TouchableOpacity style={styles.navItemActive}>
          <Text style={styles.navTextActive}>Medications</Text>
          <View style={styles.navIndicator} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.push('/(tabs)/interactions')}>
          <Text style={styles.navText}>Interactions</Text>
        </TouchableOpacity>
      </View>

      {/* STATS DASHBOARD */}
      <View style={styles.statsRow}>
        <View style={[styles.statCard, { backgroundColor: '#eff6ff' }]}>
          <Text style={[styles.statValue, { color: '#3b82f6' }]}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total Medicines</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: '#f0fdf4' }]}>
          <Text style={[styles.statValue, { color: '#22c55e' }]}>{stats.active}</Text>
          <Text style={styles.statLabel}>Active Reminders</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: '#fef2f2' }]}>
          <Text style={[styles.statValue, { color: '#ef4444' }]}>{stats.expired}</Text>
          <Text style={styles.statLabel}>Expired</Text>
        </View>
      </View>

      {/* SEARCH & FILTER */}
      <View style={styles.toolsContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search medicines by name or category..."
            placeholderTextColor="#94a3b8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={styles.filterRow}>
            {(['all', 'active', 'expired'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                style={[styles.filterPill, filter === f && styles.filterPillActive]}
                onPress={() => setFilter(f)}
              >
                <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 12, color: '#64748b', marginRight: 4 }}>Sort:</Text>
            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#334155' }}>Name</Text>
          </View>
        </View>
      </View>

      {/* CONTENT LIST */}
      {loading ? (
        <ActivityIndicator size="large" color="#667eea" style={{ marginTop: 50 }} />
      ) : filteredScans.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="cube-outline" size={64} color="#cbd5e1" />
          <Text style={styles.emptyTitle}>No Medicines Found</Text>
          <Text style={styles.emptyDesc}>Your vault is clear at current filter coordinates.</Text>
          <TouchableOpacity onPress={() => { setFilter('all'); setSearchQuery('') }}>
            <Text style={{ color: '#667eea', marginTop: 10, fontWeight: '600' }}>Reset Search</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredScans}
          renderItem={renderScanItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, isSelectMode && { paddingBottom: 100 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        />
      )}

      {/* SELECT MODE FOOTER */}
      {isSelectMode && (
        <View style={styles.selectionFooter}>
          <TouchableOpacity style={styles.cancelSelBtn} onPress={() => setIsSelectMode(false)}>
            <Text style={styles.cancelSelText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={{ fontWeight: 'bold', color: '#1e293b' }}>{selectedIds.size} Selected</Text>
          <TouchableOpacity
            style={[styles.deleteBtn, selectedIds.size === 0 && { opacity: 0.5 }]}
            onPress={handleDeleteSelected}
            disabled={selectedIds.size === 0}
          >
            <Ionicons name="trash" size={20} color="#fff" />
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* --- DETAILS MODAL --- */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={!!selectedScan}
        onRequestClose={() => setSelectedScan(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Header */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <Text style={styles.modalTitle}>Medicine Details</Text>
              <TouchableOpacity onPress={() => setSelectedScan(null)} style={{ padding: 8 }}>
                <Ionicons name="close" size={24} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
              {selectedScan && (
                <>
                  <Image
                    source={selectedScan.imageBase64 ? { uri: `data:image/jpeg;base64,${selectedScan.imageBase64}` } : require('../../assets/icon.png')}
                    style={{ width: '100%', height: 200, borderRadius: 16, marginBottom: 20, backgroundColor: '#f1f5f9' }}
                    resizeMode="cover"
                  />
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Medicine Name</Text>
                    <Text style={styles.detailValue}>{selectedScan.analysis.medicineName}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 20 }}>
                    <View style={[styles.detailRow, { flex: 1 }]}>
                      <Text style={styles.detailLabel}>Strength</Text>
                      <Text style={styles.detailValue}>{selectedScan.analysis.strength || 'N/A'}</Text>
                    </View>
                    <View style={[styles.detailRow, { flex: 1 }]}>
                      <Text style={styles.detailLabel}>Category</Text>
                      <Text style={styles.detailValue}>{selectedScan.analysis.category || 'N/A'}</Text>
                    </View>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Manufacturer</Text>
                    <Text style={styles.detailValue}>{selectedScan.analysis.manufacturer || 'N/A'}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Dosage & Usage</Text>
                    <Text style={styles.detailValue}>{selectedScan.analysis.dosageInstructions || 'As prescribed'}</Text>
                    <Text style={[styles.detailValue, { marginTop: 4, fontStyle: 'italic' }]}>
                      {selectedScan.analysis.uses?.join(', ')}
                    </Text>
                  </View>
                  {selectedScan.analysis.expiryDate && (
                    <View style={styles.detailRow}>
                      <Text style={[styles.detailLabel, { color: '#ef4444' }]}>Expiry Date</Text>
                      <Text style={[styles.detailValue, { color: '#ef4444' }]}>{new Date(selectedScan.analysis.expiryDate).toLocaleDateString()}</Text>
                    </View>
                  )}
                </>
              )}
            </ScrollView>

            {/* Delete Single Button inside Details */}
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: '#fee2e2', marginTop: 0 }]}
              onPress={() => {
                Alert.alert("Delete Medicine", "Are you sure?", [
                  { text: "Cancel" },
                  {
                    text: "Delete", style: 'destructive', onPress: async () => {
                      await scanService.deleteScan(selectedScan.id);
                      setScans(prev => prev.filter(s => s.id !== selectedScan.id));
                      setSelectedScan(null);
                    }
                  }
                ]);
              }}
            >
              <Text style={[styles.saveBtnText, { color: '#ef4444' }]}>Delete Medicine</Text>
            </TouchableOpacity>

          </View>
        </View>
      </Modal>

      {/* --- ADD MEDICINE MODAL --- */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Medicine Manually</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#64748b" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Enter medication details below</Text>

            <ScrollView style={styles.formContainer}>

              {/* Image Picker */}
              <Text style={styles.label}>Medicine Image</Text>
              <TouchableOpacity style={styles.imagePicker} onPress={pickImage}>
                {formData.imageUri ? (
                  <Image source={{ uri: formData.imageUri }} style={styles.previewImage} />
                ) : (
                  <View style={styles.imagePlaceholder}>
                    <Ionicons name="camera-outline" size={32} color="#94a3b8" />
                    <Text style={styles.imagePlaceholderText}>Add Medicine Image</Text>
                  </View>
                )}
              </TouchableOpacity>

              {/* Fields */}
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Medicine Name</Text>
                <TextInput style={styles.input} placeholder="e.g., Paracetamol" value={formData.name} onChangeText={t => setFormData({ ...formData, name: t })} />
              </View>

              <View style={styles.row}>
                <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Category</Text>
                  <TextInput style={styles.input} placeholder="e.g., Pain Relief" value={formData.category} onChangeText={t => setFormData({ ...formData, category: t })} />
                </View>
                <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                  <Text style={styles.label}>Dosage</Text>
                  <TextInput style={styles.input} placeholder="e.g., 500mg" value={formData.dosage} onChangeText={t => setFormData({ ...formData, dosage: t })} />
                </View>
              </View>

              <View style={styles.row}>
                <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Frequency</Text>
                  <TextInput style={styles.input} placeholder="e.g. 4x a day" value={formData.frequency} onChangeText={t => setFormData({ ...formData, frequency: t })} />
                </View>
                <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                  <Text style={styles.label}>Expiry Date</Text>
                  <TextInput style={styles.input} placeholder="DD-MM-YYYY" value={formData.expiry} onChangeText={t => setFormData({ ...formData, expiry: t })} />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Manufacturer</Text>
                <TextInput style={styles.input} placeholder="e.g., GSK" value={formData.manufacturer} onChangeText={t => setFormData({ ...formData, manufacturer: t })} />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Usage Instructions</Text>
                <TextInput
                  style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
                  placeholder="Enter usage..."
                  multiline
                  value={formData.usage}
                  onChangeText={t => setFormData({ ...formData, usage: t })}
                />
              </View>

              <TouchableOpacity
                style={[styles.saveBtn, uploading && { opacity: 0.7 }]}
                onPress={handleSave}
                disabled={uploading}
              >
                {uploading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Save Medicine</Text>}
              </TouchableOpacity>

              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' }, // Slate-50

  // Header
  header: {
    paddingTop: 60, paddingHorizontal: 20, paddingBottom: 10,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    backgroundColor: '#fff'
  },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#1e293b' },
  headerSubtitle: { fontSize: 12, color: '#64748b', maxWidth: 250, marginTop: 4 },
  addBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#667eea',
    justifyContent: 'center', alignItems: 'center', elevation: 4
  },

  // Nav
  navRow: { flexDirection: 'row', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: '#e2e8f0', backgroundColor: '#fff', marginBottom: 16 },
  navItem: { paddingVertical: 12, marginRight: 24 },
  navItemActive: { paddingVertical: 12, marginRight: 24 },
  navText: { fontSize: 14, color: '#64748b', fontWeight: '600' },
  navTextActive: { fontSize: 14, color: '#667eea', fontWeight: 'bold' },
  navIndicator: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, backgroundColor: '#667eea', borderTopLeftRadius: 2, borderTopRightRadius: 2 },

  // Stats
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 20 },
  statCard: { flex: 1, padding: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontSize: 20, fontWeight: 'bold', marginBottom: 4 }, // Smaller font to fit text
  statLabel: { fontSize: 10, color: '#64748b', fontWeight: '600', textAlign: 'center' },

  // Tools
  toolsContainer: { paddingHorizontal: 20, marginBottom: 10 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 12, paddingHorizontal: 12, height: 48, marginBottom: 12,
    borderWidth: 1, borderColor: '#e2e8f0'
  },
  searchInput: { flex: 1, marginLeft: 10, fontSize: 14, color: '#1e293b' },
  filterRow: { flexDirection: 'row', gap: 10 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: '#e2e8f0' },
  filterPillActive: { backgroundColor: '#667eea' },
  filterText: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  filterTextActive: { color: '#fff' },

  // List
  listContent: { paddingHorizontal: 20, paddingBottom: 100 }, // Extra padding for footer
  card: {
    flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16,
    marginBottom: 16, padding: 12,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2
  },
  cardImage: { width: 80, height: 80, borderRadius: 12, backgroundColor: '#f1f5f9' },
  cardContent: { flex: 1, marginLeft: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#1e293b', flex: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  statusText: { fontSize: 10, fontWeight: 'bold' },
  cardSubtitle: { fontSize: 14, color: '#667eea', fontWeight: '500', marginBottom: 4 },
  cardDesc: { fontSize: 12, color: '#64748b', lineHeight: 18 },
  errorText: { fontSize: 12, color: '#ef4444' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 4 },
  dateText: { fontSize: 12, color: '#94a3b8' },

  // Empty
  emptyState: { alignItems: 'center', marginTop: 80 },
  emptyTitle: { fontSize: 20, fontWeight: 'bold', color: '#334155', marginTop: 16 },
  emptyDesc: { fontSize: 14, color: '#64748b', marginTop: 8 },

  // Selection Footer
  selectionFooter: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e2e8f0',
    padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingBottom: 30
  },
  cancelSelBtn: { padding: 10 },
  cancelSelText: { color: '#64748b', fontWeight: '600' },
  deleteBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#ef4444', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 24
  },
  deleteText: { color: '#fff', fontWeight: 'bold' },


  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { height: '90%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#1e293b', marginBottom: 20 },
  modalSubtitle: { fontSize: 14, color: '#64748b', marginBottom: 20 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 12, fontSize: 16, marginBottom: 16, color: '#1e293b' },
  saveBtn: { backgroundColor: '#667eea', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },

  // Form (Re-adding missing form styles from previous file state if any were missed, but mainly overwriting)
  formContainer: { flex: 1 },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 6 },
  inputGroup: { marginBottom: 2 },
  row: { flexDirection: 'row' },
  imagePicker: { height: 120, borderWidth: 1, borderColor: '#e2e8f0', borderStyle: 'dashed', borderRadius: 12, marginBottom: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' },
  imagePlaceholder: { alignItems: 'center' },
  imagePlaceholderText: { color: '#94a3b8', marginTop: 8 },
  previewImage: { width: '100%', height: '100%', borderRadius: 12, resizeMode: 'cover' },

  // Details
  detailRow: { marginBottom: 16 },
  detailLabel: { fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4, fontWeight: 'bold' },
  detailValue: { fontSize: 16, color: '#1e293b', fontWeight: '500' },

});
