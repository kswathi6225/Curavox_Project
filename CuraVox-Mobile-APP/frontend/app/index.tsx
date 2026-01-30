import { View, StyleSheet, TouchableOpacity, Text, Dimensions } from 'react-native';
import { ResizeMode, Video, Audio } from 'expo-av';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { Camera } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import { StatusBar } from 'expo-status-bar';

const { width, height } = Dimensions.get('window');

export default function LandingScreen() {
  const video = useRef<Video>(null);
  const router = useRouter();
  const [isVideoFinished, setIsVideoFinished] = useState(false);

  useEffect(() => {
    const requestAllPermissions = async () => {
      // Camera
      try {
        await Camera.requestCameraPermissionsAsync();
      } catch (e) { console.log("Cam Perm Error:", e); }

      // Mic (Audio)
      try {
        await Audio.requestPermissionsAsync();
      } catch (e) { console.log("Mic Perm Error:", e); }

      // Files (Media Library)
      try {
        // On some Android versions/Expo Go, this might throw if manifest is partial.
        // We wrap it to ensure app flow continues.
        await MediaLibrary.requestPermissionsAsync();
      } catch (e) {
        console.log("Media Perm Error:", e);
      }

      console.log("Permissions check complete");
    };

    requestAllPermissions();

    // Play video on mount
    video.current?.playAsync();
    // Announce
    Speech.speak("CuraVox System Initializing");
  }, []);

  const handleFinish = async () => {
    setIsVideoFinished(true);
    // Check auth
    const token = await AsyncStorage.getItem('authToken');
    if (token) {
      router.replace('/(tabs)');
    } else {
      router.replace('/(auth)/login');
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar hidden={true} />
      <Video
        ref={video}
        style={styles.video}
        source={require('../assets/splash.mp4')}
        useNativeControls={false}
        resizeMode={ResizeMode.COVER}
        isLooping={false}
        shouldPlay={true}
        onPlaybackStatusUpdate={status => {
          if (status.isLoaded && status.didJustFinish) {
            handleFinish();
          }
        }}
      />

      {/* Skip Button */}
      <TouchableOpacity style={styles.skipButton} onPress={handleFinish}>
        <Text style={styles.skipText}>Skip</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  // Rotate 90 degrees to play landscape video on portrait screen
  video: {
    width: height,
    height: width,
    transform: [{ rotate: '90deg' }]
  },
  skipButton: { position: 'absolute', bottom: 40, right: 30, backgroundColor: 'rgba(50,50,50,0.8)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, zIndex: 10 },
  skipText: { color: '#fff', fontSize: 12, fontWeight: 'bold' }
});
