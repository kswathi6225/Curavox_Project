import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const API_BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL || Constants.expoConfig?.extra?.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:8001';

const api = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('authToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response && error.response.status === 401) {
      // Token expired or invalid
      await AsyncStorage.removeItem('authToken');
      // The auth context or router should ideally pick this up, but clearing storage prevents loops
      console.warn("401 Unauthorized - Token Cleared");

      try {
        const { router } = require('expo-router');
        router.replace('/(auth)/login');
      } catch (e) {
        console.warn("Could not redirect to login", e);
      }
    }
    return Promise.reject(error);
  }
);

export const authService = {
  register: async (data: { firstName: string; lastName: string; email: string; password: string }) => {
    const response = await api.post('/auth/register', data);
    return response.data;
  },

  login: async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    return response.data;
  },

  getProfile: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },

  updateProfile: async (data: any) => {
    const response = await api.put('/auth/profile', data);
    return response.data;
  },

  // Reminders
  getReminders: async () => {
    const response = await api.get('/reminders');
    return response.data;
  },
  createReminder: async (data: any) => {
    const response = await api.post('/reminders', data);
    return response.data;
  },
  deleteReminder: async (id: string) => {
    const response = await api.delete(`/reminders/${id}`);
    return response.data;
  },

  // Prescriptions
  getPrescriptions: async () => {
    const response = await api.get('/prescriptions');
    return response.data;
  },
  addPrescription: async (formData: FormData) => {
    const response = await api.post('/prescriptions', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  // Consultations
  getConsultations: async () => {
    const response = await api.get('/consultations');
    return response.data;
  },

  // AI Chat
  chatWithAi: async (message: string) => {
    const response = await api.post('/ai/chat', { message, history: [] });
    return response.data;
  },

  chatWithAudio: async (audioUri: string) => {
    const formData = new FormData();
    // @ts-ignore
    formData.append('audio', {
      uri: audioUri,
      type: 'audio/m4a',
      name: 'recording.m4a'
    });

    const response = await api.post('/ai/chat-audio', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }
};

export const scanService = {
  uploadScan: async (photo: any) => {
    const formData = new FormData();

    // Create file object from photo
    const uri = photo.uri;
    const fileType = uri.split('.').pop();
    const fileName = `medicine-${Date.now()}.${fileType}`;

    // @ts-ignore
    formData.append('image', {
      uri,
      name: fileName,
      type: `image/${fileType}`,
    });

    const response = await api.post('/scan/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
    return response.data;
  },

  uploadManualMedicine: async (formData: FormData) => {
    const response = await api.post('/scan/manual', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  getHistory: async () => {
    const response = await api.get('/scan/history');
    return response.data;
  },

  deleteScan: async (id: string) => {
    try {
      const response = await api.delete(`/scan/${id}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  deleteScans: async (ids: string[]) => {
    try {
      const response = await api.post('/scan/bulk-delete', { ids });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  getScanDetail: async (scanId: string) => {
    const response = await api.get(`/scan/${scanId}`);
    return response.data;
  },
};

export const aiService = {
  checkInteractions: async (medicines: string[]) => {
    const response = await api.post('/ai/interaction-check', { medicines });
    return response.data;
  },

  searchMedicine: async (query: string, save: boolean = false) => {
    const response = await api.get('/medicine/search', {
      params: { query, save }
    });
    return response.data;
  },
};

export default api;
