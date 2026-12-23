const fs = require('fs');
const path = require('path');

const base = require('./app.json');

/**
 * Configuración dinámica mínima:
 * - google-services.json nunca se versiona (.gitignore). Si existe en mobile/ o se
 *   indica con GOOGLE_SERVICES_JSON (p. ej. variable de archivo de EAS), se añade
 *   android.googleServicesFile automaticamente para que FCM funcione en el build.
 * - Sin el archivo el build sigue siendo válido; la app simplemente no podrá
 *   obtener token FCM hasta que exista el proyecto Firebase.
 */
module.exports = () => {
  const expo = { ...base.expo };
  const candidate =
    process.env.GOOGLE_SERVICES_JSON || path.join(__dirname, 'google-services.json');
  if (fs.existsSync(candidate)) {
    expo.android = { ...expo.android, googleServicesFile: candidate };
  }
  return expo;
};
