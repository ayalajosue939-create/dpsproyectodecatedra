# Control de Asistencia - Horas Sociales

Aplicación móvil con backend y base de datos SQLite para gestión de asistencia escolar.

## Estructura
- `App.js`: app móvil en Expo conectada al backend.
- `server/index.js`: backend Express que guarda clases, alumnos, asistencia y eventos importantes.
- `server/data.db`: archivo SQLite generado automáticamente al iniciar el servidor.

## Requisitos
- Node.js
- Expo

## Instalación
Instala dependencias del proyecto y del backend:

```bash
cd c:\Users\Tito\OneDrive\Escritorio\dps\proyectocatedra
npm install
cd server
npm install
```

## Ejecución
1. Inicia el backend:

```bash
cd server
npm start
```

2. En otra terminal inicia la app Expo:

```bash
cd c:\Users\Tito\OneDrive\Escritorio\dps\proyectocatedra
npx expo start -c
```

> Si usas Android emulador, el backend se conecta automáticamente a `http://10.0.2.2:3000`.
> Si usas iOS o web, se conecta a `http://localhost:3000`.

## Funcionalidades incluidas
- Base de datos SQLite en el backend para clases, alumnos, asistencia y eventos.
- API REST con Express.
- Crear clases y alumnos.
- Marcar asistencia diaria y recuperar asistencia por fecha.
- Consultar historial de asistencia.
- Generar reporte PDF y compartirlo.
- Registrar eventos importantes para estudiantes.

## Notas
- El servidor guarda los datos en `server/data.db`.
- Si el backend no está disponible, la app intenta cargar datos guardados localmente en AsyncStorage.
