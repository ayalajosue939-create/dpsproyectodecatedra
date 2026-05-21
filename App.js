import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  Button,
  FlatList,
  TouchableOpacity,
  Alert,
  ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const CACHE_KEY = '@attendance_app_cache_v2';

function getBackendUrl() {
  if (Platform.OS === 'android') return 'http://10.0.2.2:3000';
  const debuggerHost =
    Constants.manifest?.debuggerHost ||
    Constants.manifest2?.debuggerHost ||
    Constants.manifest?.debuggerHost ||
    '';
  const host = debuggerHost.split(':')[0] || 'localhost';
  return `http://${host}:3000`;
}

function apiUrl(path) {
  return `${getBackendUrl()}${path}`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export default function App() {
  const [classes, setClasses] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState(null);
  const [className, setClassName] = useState('');
  const [studentName, setStudentName] = useState('');
  const [attendanceRecords, setAttendanceRecords] = useState({});
  const [historyDate, setHistoryDate] = useState('');
  const [viewedHistory, setViewedHistory] = useState(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadAppData();
  }, []);

  useEffect(() => {
    if (selectedClassId) loadAttendanceForDate(new Date().toISOString().slice(0, 10));
  }, [selectedClassId]);

  async function fallbackToCache() {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return;
      const cache = JSON.parse(raw);
      setClasses(cache.classes || []);
      setEvents(cache.events || []);
    } catch (error) {
      console.error('Error leyendo cache', error);
    }
  }

  async function saveCache(newState) {
    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(newState));
    } catch (error) {
      console.error('Error guardando cache', error);
    }
  }

  async function request(path, options = {}) {
    const response = await fetch(apiUrl(path), {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error || response.statusText || 'Error de red');
    }
    return response.json();
  }

  async function loadAppData() {
    setLoading(true);
    try {
      await Promise.all([fetchClasses(), fetchEvents()]);
    } catch (error) {
      console.warn('No se pudo conectar al backend:', error.message);
      await fallbackToCache();
    } finally {
      setLoading(false);
    }
  }

  async function fetchClasses() {
    const response = await request('/classes');
    setClasses(response.classes);
    await saveCache({ classes: response.classes, events });
  }

  async function fetchEvents() {
    const response = await request('/events');
    setEvents(response.events);
    await saveCache({ classes, events: response.events });
  }

  async function fetchClassAttendance(classId, date) {
    const response = await request(`/classes/${classId}/attendance?date=${date}`);
    return response.records || {};
  }

  async function loadAttendanceForDate(date) {
    if (!selectedClassId) return;
    try {
      const records = await fetchClassAttendance(selectedClassId, date);
      setAttendanceRecords(records);
    } catch (error) {
      console.warn('Error cargando asistencia', error.message);
    }
  }

  async function createClass() {
    if (!className.trim()) return Alert.alert('Ingrese nombre de la clase');
    try {
      const result = await request('/classes', {
        method: 'POST',
        body: JSON.stringify({ name: className.trim() }),
      });
      setClasses((current) => {
        const next = [result, ...current];
        saveCache({ classes: next, events });
        return next;
      });
      setClassName('');
      setSelectedClassId(result.id);
    } catch (error) {
      Alert.alert('Error al crear clase', error.message);
    }
  }

  async function addStudent() {
    if (!studentName.trim() || !selectedClassId) return;
    try {
      const result = await request(`/classes/${selectedClassId}/students`, {
        method: 'POST',
        body: JSON.stringify({ name: studentName.trim() }),
      });
      setClasses((current) => {
        const next = current.map((cls) =>
          cls.id === selectedClassId ? { ...cls, students: [result, ...(cls.students || [])] } : cls
        );
        saveCache({ classes: next, events });
        return next;
      });
      setStudentName('');
    } catch (error) {
      Alert.alert('Error al agregar alumno', error.message);
    }
  }

  async function togglePresent(studentId) {
    if (!selectedClassId) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      const result = await request(`/classes/${selectedClassId}/attendance`, {
        method: 'POST',
        body: JSON.stringify({ studentId, date: today, present: !attendanceRecords[studentId] }),
      });
      setAttendanceRecords(result.records || {});
    } catch (error) {
      Alert.alert('Error al guardar asistencia', error.message);
    }
  }

  async function showHistoryForDate() {
    if (!selectedClassId) return Alert.alert('Seleccione una clase');
    const date = historyDate.trim();
    if (!date) return Alert.alert('Ingrese fecha en formato YYYY-MM-DD');
    try {
      const records = await fetchClassAttendance(selectedClassId, date);
      if (Object.keys(records).length === 0) return Alert.alert('No hay registros para esa fecha');
      setViewedHistory({ date, records });
    } catch (error) {
      Alert.alert('Error al buscar historial', error.message);
    }
  }

  async function createEvent() {
    if (!eventTitle.trim() || !eventDate.trim()) return Alert.alert('Ingrese título y fecha del evento');
    try {
      const result = await request('/events', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          title: eventTitle.trim(),
          description: eventDescription.trim(),
          date: eventDate,
        }),
      });
      setEvents((current) => {
        const next = [result, ...current];
        saveCache({ classes, events: next });
        return next;
      });
      setEventTitle('');
      setEventDescription('');
      setEventDate(new Date().toISOString().slice(0, 10));
    } catch (error) {
      Alert.alert('Error al guardar evento', error.message);
    }
  }

  async function exportPDF() {
    const selectedClass = classes.find((cls) => cls.id === selectedClassId);
    if (!selectedClass) return Alert.alert('Seleccione una clase');
    const today = new Date().toISOString().slice(0, 10);
    const rows = (selectedClass.students || [])
      .map(
        (s) => `<tr><td>${s.name}</td><td>${attendanceRecords[s.id] ? 'Presente' : 'Ausente'}</td></tr>`
      )
      .join('');
    const html = `
      <html>
        <body>
          <h2>Reporte de Asistencia - ${selectedClass.name}</h2>
          <p>Fecha: ${today}</p>
          <table border="1" style="border-collapse:collapse;width:100%">
            <tr><th>Alumno</th><th>Estado</th></tr>
            ${rows}
          </table>
        </body>
      </html>
    `;
    try {
      const { uri } = await Print.printToFileAsync({ html });
      try {
        const available = await Sharing.isAvailableAsync();
        if (available) {
          await Sharing.shareAsync(uri);
        } else {
          Alert.alert('Reporte generado', `PDF: ${uri}`);
        }
      } catch {
        Alert.alert('Reporte generado', `PDF: ${uri}`);
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Error al generar PDF');
    }
  }

  const selectedClass = classes.find((cls) => cls.id === selectedClassId);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.header}>Control de Asistencia - Horas Sociales</Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Crear clase</Text>
        <TextInput placeholder="Nombre de la clase" value={className} onChangeText={setClassName} style={styles.input} />
        <Button title="Crear" onPress={createClass} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Clases</Text>
        <FlatList
          data={classes}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.classItem, selectedClassId === item.id && styles.classItemSelected]}
              onPress={() => setSelectedClassId(item.id)}
            >
              <Text style={styles.classTitle}>{item.name}</Text>
              <Text style={styles.classMeta}>{(item.students || []).length} alumnos</Text>
            </TouchableOpacity>
          )}
          keyExtractor={(item) => item.id}
          horizontal
        />
      </View>

      {selectedClass && (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Agregar alumno a {selectedClass.name}</Text>
            <TextInput placeholder="Nombre del alumno" value={studentName} onChangeText={setStudentName} style={styles.input} />
            <Button title="Agregar alumno" onPress={addStudent} />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Marcar asistencia ({new Date().toLocaleDateString()})</Text>
            {(selectedClass.students || []).map((student) => (
              <View key={student.id} style={styles.studentRow}>
                <Text style={styles.studentName}>{student.name}</Text>
                <Button
                  title={attendanceRecords[student.id] ? 'Presente' : 'Ausente'}
                  onPress={() => togglePresent(student.id)}
                />
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Button title="Generar PDF de hoy" onPress={exportPDF} />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Historial de asistencia</Text>
            {(selectedClass.attendance || []).map((item) => (
              <View key={item.date} style={styles.historyItem}>
                <Text style={styles.historyDate}>{item.date}</Text>
                <Text>{item.count} registros</Text>
              </View>
            ))}
            <TextInput
              placeholder="YYYY-MM-DD"
              value={historyDate}
              onChangeText={setHistoryDate}
              style={[styles.input, { marginTop: 8 }]}
            />
            <Button title="Buscar por fecha" onPress={showHistoryForDate} />
            {viewedHistory && (
              <View style={{ marginTop: 8 }}>
                <Text style={{ fontWeight: '700' }}>Resultados para {viewedHistory.date}</Text>
                {(selectedClass.students || []).map((s) => (
                  <View key={s.id} style={styles.studentRow}>
                    <Text style={styles.studentName}>{s.name}</Text>
                    <Text>{viewedHistory.records[s.id] ? 'Presente' : 'Ausente'}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Eventos importantes</Text>
        <TextInput placeholder="Título del evento" value={eventTitle} onChangeText={setEventTitle} style={styles.input} />
        <TextInput
          placeholder="Descripción breve"
          value={eventDescription}
          onChangeText={setEventDescription}
          style={styles.input}
        />
        <TextInput placeholder="Fecha (YYYY-MM-DD)" value={eventDate} onChangeText={setEventDate} style={styles.input} />
        <Button title="Guardar evento" onPress={createEvent} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Listado de eventos</Text>
        {events.length === 0 ? (
          <Text>No hay eventos registrados.</Text>
        ) : (
          events.map((event) => (
            <View key={event.id} style={styles.eventItem}>
              <Text style={styles.eventTitle}>{event.title}</Text>
              <Text style={styles.eventMeta}>{event.date}</Text>
              <Text>{event.description}</Text>
            </View>
          ))
        )}
      </View>

      <StatusBar style="auto" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: 
  { 
    flex: 1,
     backgroundColor: '#f7f7f8' 
    },
  content:
   {
     padding: 16,
      paddingBottom: 60 
    },
    header: {
       fontSize: 20, 
       fontWeight: '700',
        marginBottom: 12 
      },
  section: 
  { marginBottom: 16, 
    backgroundColor: '#fff',
     padding: 12, 
     borderRadius: 8
     },
  sectionTitle: 
  { 
    fontWeight: '600',
     marginBottom: 8 
    },
  input:
   { 
    borderWidth: 1,
     borderColor: '#ddd',
      padding: 8, 
      marginBottom: 8,
       borderRadius: 4
       },
  classItem: 
  { 
    padding: 10,
     marginRight: 8,
      backgroundColor: '#eee', 
      borderRadius: 6, 
      minWidth: 140
     },
  classItemSelected:
   { backgroundColor: '#cfeef0'
    },
  classTitle:
   {
    fontWeight: '700' 
  },
  classMeta:
   { 
    fontSize: 12,
     color: '#555' 
    },
  studentRow:
   { 
    flexDirection: 'row',
     justifyContent: 'space-between',
      alignItems: 'center', 
      paddingVertical: 8 
    },
  studentName: 
  {
     flex: 1 
    },
  historyItem:
   { 
    paddingVertical: 6, 
    borderBottomWidth: 1,
     borderBottomColor: '#eee' 
    },
  historyDate:
   {
     fontWeight: '600' 
    },
  eventItem:
   {
     paddingVertical: 8, 
     borderBottomWidth: 1, 
     borderBottomColor: '#eee' 
    },
  eventTitle: 
  {
     fontWeight: '700' 
    },
  eventMeta:
   {
     fontSize: 12, 
     color: '#666', 
     marginBottom: 4
     },
});
